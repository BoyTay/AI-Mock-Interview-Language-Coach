# Vận hành

Những gì xảy ra sau khi app đã chạy: bản ghi âm được giữ và dọn ra sao, app xử lý lỗi của Gemini thế nào, log ở đâu, và cách sao lưu, khôi phục CSDL. Cài đặt và biến môi trường xem [setup.md](setup.md).

## Bản ghi âm

- **Nơi lưu:** file ghi âm (câu trả lời Interview và bài Speaking) nằm trong volume `audio_uploads`, ở `uploads/interviews/{id}/` và `uploads/speaking/`. Volume vẫn còn sau `docker compose restart` và `docker compose down` rồi `up`; riêng `docker compose down -v` xoá volume này cùng toàn bộ bản ghi.
- **Thời hạn:** `AUDIO_RETENTION_DAYS` (mặc định 90, đặt 0 để giữ mãi) quy định số ngày giữ bản ghi; quá hạn thì file bị xoá. Với câu trả lời Interview, dòng dữ liệu được đánh dấu đã hết hạn và API nghe lại trả `410 AUDIO_EXPIRED`; với Speaking, dòng dữ liệu chỉ bị bỏ đường dẫn file, không đánh dấu hết hạn. Điểm, nhận xét và transcript vẫn còn trong CSDL.
- **Service `cleanup`** (trong `docker-compose.yml`) chạy `python -m app.jobs.cleanup_audio --every 24h`, tức mỗi ngày một lần: xoá bản ghi quá hạn, quét file mồ côi trong `uploads/interviews/` và `uploads/speaking/` (không dòng nào trỏ tới và cũ hơn 1 giờ), ghi log các dòng trỏ tới file không còn tồn tại, rồi in một dòng tổng kết như `expired=3 orphans=1 missing=0 freed=4.2 MB`. Xem log bằng `docker compose logs cleanup`.
- **Chạy thủ công:** `docker compose exec backend python -m app.jobs.cleanup_audio --dry-run` chỉ ghi log những gì sẽ xoá mà không xoá hay sửa gì; bỏ `--dry-run` để chạy thật.
- **Cơ chế an toàn:** nếu bước quét mồ côi định xoá hơn một nửa số file và hơn 10 file (thường do trỏ nhầm hoặc vừa mất CSDL trong khi `audio_uploads` còn nguyên), job không xoá file mồ côi nào và ghi log lỗi. Kiểm tra lại CSDL, hoặc thêm `--force` nếu thật sự muốn dọn.
- Bản ghi âm **không** được sao lưu (xem [Sao lưu và khôi phục CSDL](#sao-lưu-và-khôi-phục-csdl)).

## Lỗi khi gọi AI

Mọi lời gọi Gemini (chấm Writing, Speaking, Interview, viết báo cáo, embedding) đi qua `app/services/gemini_gateway.py`.

- **Timeout mỗi lần gọi:** `GEMINI_TIMEOUT_SECONDS` (mặc định 45) cho gọi chỉ có chữ, `GEMINI_AUDIO_TIMEOUT_SECONDS` (mặc định 100) cho gọi kèm bản ghi âm.
- **Hạn chót của cả request**, tính từ lúc request tới server, ngắn hơn timeout của frontend vài giây:

  | Request | Hạn chót |
  |---|---|
  | chấm Writing | 55 giây |
  | chấm Speaking | 110 giây |
  | bắt đầu phỏng vấn | 50 giây |
  | trả lời bằng chữ | 80 giây |
  | trả lời bằng giọng nói | 110 giây |
  | kết thúc phỏng vấn | 80 giây |

- **Tự thử lại** (tối đa 2 lần, chờ 1 giây rồi 2 giây) khi:
  - Gemini lỗi 5xx.
  - Không kết nối được.
  - Gemini báo hết lượt theo phút với thời gian chờ không quá 10 giây.

  Không thử lại khi `generate_content` bị quá giờ, vì Gemini có lẽ đã xử lý và đã tính lượt. Cũng không thử lại khi hết quota ngày.
- **Hết quota ngày:** backend ghi nhớ đến 0 giờ theo giờ Thái Bình Dương (lúc Gemini đặt lại quota). Trong thời gian đó, các request trả lỗi ngay mà không gọi Gemini. Đổi API key trong `.env` xong thì chạy `docker compose up -d`: container backend được tạo lại với key mới, và trạng thái này cũng mất theo.
- **Giới hạn theo người dùng:**
  - Mỗi người dùng được tối đa `AI_RATE_LIMIT_PER_MINUTE` lần chấm mỗi phút (mặc định 5) và `AI_RATE_LIMIT_PER_DAY` lần mỗi 24 giờ (mặc định 50), tính theo cửa sổ trượt. Đặt 0 để tắt.
  - Các lần chấm gồm Writing, Speaking, trả lời Interview và kết thúc Interview khi báo cáo chưa có.
  - Mỗi request tính một lượt, ngay trước lần gọi Gemini đầu tiên. Vì vậy request bị 422 do đầu vào sai thì không mất lượt, và các lần tự thử lại cũng không tính thêm.
  - Nếu Gemini từ chối ngay (quá tải, hết quota, key sai) mà chưa có lần gọi nào thành công, lượt được trả lại.
  - Bắt đầu phỏng vấn chỉ gọi embedding nên không tính lượt.
  - Bộ đếm nằm trong bộ nhớ, nên khởi động lại backend thì đếm lại từ 0.
- **Mã lỗi:** body có dạng `{"error": {"code", "message", "retry_after_seconds"?}}`. Khi có thời gian chờ thì có thêm header `Retry-After`; header này được mở qua CORS để trình duyệt đọc được.

  | HTTP | `code` | Ý nghĩa |
  |---|---|---|
  | 429 | `AI_BUSY` | Gemini hết lượt theo phút |
  | 429 | `AI_QUOTA_EXHAUSTED` | Hết quota ngày |
  | 429 | `RATE_LIMITED` | Vượt giới hạn mỗi phút của app (body có thêm `limit`) |
  | 429 | `DAILY_LIMIT_REACHED` | Vượt giới hạn 24 giờ của app (body có thêm `limit`) |
  | 503 | `AI_UNAVAILABLE` | Gemini quá tải hoặc lỗi (không kèm thời gian chờ) |
  | 504 | `AI_TIMEOUT` | Quá giờ |
  | 503 | `AI_NOT_CONFIGURED` | Thiếu API key, key sai hoặc không có quyền |
  | 502 | `AI_REQUEST_REJECTED` | Gemini từ chối request, ví dụ sai tên model |
  | 502 | `AI_INVALID_RESPONSE` | Trả lời không đọc được sau 2 lần hỏi lại |

## Log

Backend in log dạng JSON, mỗi dòng một sự kiện; mức log đặt bằng `LOG_LEVEL` (mặc định `INFO`). Xem log của từng service bằng `docker compose logs <service>` (`backend`, `cleanup`, `backup`).

- Mỗi lần gọi Gemini ghi một dòng `"event": "gemini_call"`, gồm loại tác vụ (`operation`), lần thử, thời gian chạy, kết quả và mã lỗi.
- Log không bao giờ chứa bài làm, câu trả lời, transcript, prompt hay API key.
- Xem log: `docker compose logs backend | grep gemini_call`.

## Sao lưu và khôi phục CSDL

Service `backup` (trong `docker-compose.yml`) tự sao lưu Postgres bằng `pg_dump`. Bản ghi âm trong volume `audio_uploads` không được sao lưu: điểm, nhận xét và transcript đều nằm trong CSDL, nên khi mất volume chỉ mất phần nghe lại.

> **Dùng Git Bash trên Windows?** Thêm `MSYS_NO_PATHCONV=1` vào đầu mọi lệnh `docker compose ...` trong phần này. Nếu không, Git Bash đổi `/scripts/...` và `/backups/...` thành đường dẫn Windows và lệnh báo "No such file". PowerShell chạy đúng như viết.

- **Lịch chạy:**
  - Khi khởi động, và sau đó cứ mỗi giờ, service kiểm tra bản sao lưu mới nhất. Nó chỉ sao lưu khi chưa có bản nào hoặc bản mới nhất đã cũ hơn `BACKUP_INTERVAL_HOURS` (mặc định 24). Vì vậy khởi động lại service không tạo thêm bản mới.
  - `BACKUP_INTERVAL_HOURS` phải là số giờ nguyên (ví dụ `24`, không phải `24h`). Giá trị sai được báo trong log và thay bằng 24.
  - Nếu một lần sao lưu thất bại (ví dụ Postgres chưa khởi động xong khi vừa bật Docker Desktop), service thử lại sau 5 phút thay vì đợi một giờ.
  - Máy tắt qua đêm cũng không lỡ lần nào: lần bật Docker tiếp theo sẽ sao lưu bù.
  - Xem log bằng `docker compose logs backup`.
- **File sao lưu:** `./backups/devcoach_YYYYMMDD_HHMMSS.dump`, định dạng custom của `pg_dump` (đã nén).
  - Giờ trong tên file là **giờ UTC**.
  - Chỉ giữ `BACKUP_KEEP` bản mới nhất (mặc định 7), bản cũ hơn bị xoá.
  - File đang ghi dở có đuôi `.partial` và không bao giờ được tính là một bản sao lưu.
- **Vị trí:**
  - `./backups` là thư mục trên máy thật, không phải volume, nên vẫn còn sau `docker compose down -v`.
  - Muốn an toàn khi hỏng máy thì chép thư mục này sang nơi khác.
  - Thư mục này đã nằm trong `.gitignore`.
- **Mật khẩu:** script đọc thông tin kết nối từ biến môi trường `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` trong container. Mật khẩu không xuất hiện trên dòng lệnh hay trong log.
- **Sao lưu thủ công:** `docker compose exec backup bash /scripts/backup_db.sh`.
  - Lệnh in ra đường dẫn file vừa tạo.
  - Chạy cùng lúc với lần sao lưu tự động vẫn an toàn, vì hai lần chạy được xếp lượt.

### Khôi phục

Khôi phục sẽ **xoá toàn bộ CSDL hiện tại**, tạo lại CSDL trống rồi nạp bản sao lưu vào. Kết quả giống hệt lúc sao lưu, kể cả phiên bản migration (`alembic_version`). Nên sao lưu thủ công trước, để có thể hoàn tác.

```bash
docker compose stop backend cleanup
docker compose exec backup bash /scripts/restore_db.sh /backups/devcoach_YYYYMMDD_HHMMSS.dump --yes
docker compose start backend cleanup
```

- Thiếu `--yes`, hoặc file không phải bản sao lưu đọc được, thì script từ chối và không đụng vào CSDL.
- Script tự ngắt các kết nối còn mở. Dù vậy, vẫn nên dừng `backend` và `cleanup` để không có thao tác nào ghi vào giữa chừng.
- Xem danh sách bản sao lưu: `ls backups/`.

### Kiểm thử

```bash
docker compose run --rm --entrypoint bash backup /scripts/test_backup.sh
```

- Bộ test chạy trên CSDL nháp `devcoach_backup_test` và một thư mục tạm, nên không đụng CSDL thật hay `./backups`.
- Nó kiểm tra:
  - Sao lưu đọc được và giữ đúng số bản.
  - Tự từ chối `BACKUP_KEEP` sai.
  - Dump lỗi không để lại file.
  - Hai lần sao lưu cùng lúc vẫn ra hai bản hợp lệ.
  - Khôi phục đưa dữ liệu về đúng như cũ, kể cả khi đang có kết nối khác.
  - Lịch chạy chỉ sao lưu khi đến hạn, báo lỗi `BACKUP_INTERVAL_HOURS` sai và thử lại sau 5 phút khi thất bại.
  - Log không chứa mật khẩu.
- Mỗi kiểm tra in `PASS` hoặc `FAIL`.
