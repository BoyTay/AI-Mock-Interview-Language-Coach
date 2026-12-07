# Cài đặt và cấu hình

Hướng dẫn chạy DevCoach AI trên máy của bạn bằng Docker, kèm bảng mọi biến môi trường. Phần sao lưu, bản ghi âm, lỗi AI và log nằm ở [operations.md](operations.md); kiểm thử nằm ở [testing.md](testing.md).

## Yêu cầu

- Docker Desktop (Docker Compose v2) và Git.
- Một Gemini API key cho các tính năng AI (chấm Writing, Speaking, Interview, chọn câu hỏi). Không có key thì giao diện vẫn mở được, nhưng mọi lần chấm trả `503 AI_NOT_CONFIGURED`.

## Chạy lần đầu

```bash
git clone https://github.com/BoyTay/AI-Mock-Interview-Language-Coach.git
cd AI-Mock-Interview-Language-Coach
cp .env.example .env          # điền POSTGRES_PASSWORD và GEMINI_API_KEY
docker compose up -d --build
docker compose exec backend alembic upgrade head                 # tạo bảng
docker compose exec backend python /scripts/seed_questions.py    # nạp 80 câu hỏi kèm embedding
```

> **Dùng Git Bash trên Windows?** Thêm `MSYS_NO_PATHCONV=1` vào đầu các lệnh có đường dẫn `/scripts/...` hoặc `/backups/...` (ví dụ `MSYS_NO_PATHCONV=1 docker compose exec backend python /scripts/seed_questions.py`). Nếu không, Git Bash đổi chúng thành đường dẫn Windows và lệnh báo "No such file". PowerShell chạy đúng như viết.

Lệnh nạp câu hỏi gọi Gemini embedding cho từng câu, nên cần `GEMINI_API_KEY` hợp lệ. Chạy lại an toàn: câu đã có thì bỏ qua.

Sau khi chạy:

| Dịch vụ | Địa chỉ |
|---|---|
| Frontend | http://localhost:5173 |
| Backend | http://localhost:8000, tài liệu API ở `/docs`, kiểm tra sống ở `/health` |
| PostgreSQL | `127.0.0.1:${DB_HOST_PORT}` (mặc định 5432), chỉ mở cho máy này |

Compose còn chạy hai service nền: `cleanup` (xoá bản ghi âm quá hạn mỗi ngày) và `backup` (sao lưu CSDL vào `./backups`). Xem [operations.md](operations.md).

Trước buổi phỏng vấn đầu tiên, nên tải CV (PDF) ở màn **CV & JD Profile** (`/profile`): câu hỏi được chọn theo vai trò, JD và CV.

## Biến môi trường

Tất cả nằm trong `.env` (chép từ `.env.example`). Không commit file `.env`.

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `POSTGRES_USER` | `devcoach` | Tên người dùng Postgres |
| `POSTGRES_PASSWORD` | `change-me` | Mật khẩu Postgres. Bắt buộc: thiếu thì `docker compose` dừng ngay |
| `POSTGRES_DB` | `devcoach_db` | Tên CSDL |
| `DB_HOST_PORT` | `5432` | Cổng Postgres trên máy thật; đổi nếu 5432 đang bận |
| `GEMINI_API_KEY` | (trống) | Key của Gemini API, xem [mục dưới](#lấy-gemini-api-key) |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Model chấm Writing, Speaking, Interview và viết báo cáo |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Model embedding cho câu hỏi và truy vấn; phải hỗ trợ đầu ra 768 chiều |
| `GEMINI_BASE_URL` | (trống) | Để trống. Chỉ stack kiểm thử end-to-end đặt biến này để trỏ tới Gemini giả |
| `GEMINI_TIMEOUT_SECONDS` | `45` | Thời gian chờ tối đa của một lần gọi Gemini chỉ có chữ |
| `GEMINI_AUDIO_TIMEOUT_SECONDS` | `100` | Thời gian chờ tối đa của một lần gọi Gemini kèm bản ghi âm |
| `AI_RATE_LIMIT_PER_MINUTE` | `5` | Số lần chấm AI tối đa mỗi phút cho một người dùng; `0` tắt giới hạn |
| `AI_RATE_LIMIT_PER_DAY` | `50` | Số lần chấm AI tối đa mỗi 24 giờ cho một người dùng; `0` tắt giới hạn |
| `LOG_LEVEL` | `INFO` | Mức log JSON của backend: `DEBUG`, `INFO`, `WARNING` hoặc `ERROR` |
| `CORS_ORIGINS` | `http://localhost:5173` | Các origin trình duyệt được gọi API, cách nhau bằng dấu phẩy |
| `AUDIO_RETENTION_DAYS` | `90` | Số ngày giữ bản ghi âm trước khi xoá; `0` giữ mãi |
| `BACKUP_KEEP` | `7` | Số bản sao lưu CSDL được giữ trong `./backups` |
| `BACKUP_INTERVAL_HOURS` | `24` | Số giờ tối đa giữa hai lần sao lưu (số nguyên, ví dụ `24`) |

`DATABASE_URL` của backend do `docker-compose.yml` ghép từ ba biến `POSTGRES_*`, nên không cần đặt.

Backend và `cleanup` đọc `.env` lúc container được tạo. Sau khi sửa `.env`, chạy `docker compose up -d` để Compose tạo lại các container có cấu hình đổi; `docker compose restart` **không** nạp lại `.env`.

## Lấy Gemini API key

1. Mở [Google AI Studio](https://aistudio.google.com/apikey) và đăng nhập bằng tài khoản Google.
2. Bấm **Create API key**, chọn hoặc tạo một project Google Cloud.
3. Chép key vào `.env`: `GEMINI_API_KEY=...`.
4. Chạy `docker compose up -d` để backend nhận key mới.

Gói miễn phí giới hạn số request mỗi phút và mỗi ngày cho từng model; khi làm eval (tháng 12/2026) mức của `gemini-2.5-flash` là 20 request mỗi ngày. Mức hiện tại xem ở [trang rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) của Google. Một buổi phỏng vấn 6 câu dùng khoảng 7 đến 19 request (mỗi câu trả lời một request, tối đa 2 câu xoáy mỗi câu, cộng báo cáo), nên gói miễn phí chỉ đủ một hai buổi mỗi ngày. Khi hết quota ngày, app báo `AI_QUOTA_EXHAUSTED` và chờ tới lúc Gemini đặt lại quota (0 giờ theo giờ Thái Bình Dương); xem [operations.md](operations.md#lỗi-khi-gọi-ai).

## Việc thường gặp khi phát triển

- **Áp migration CSDL** sau khi kéo code mới: `docker compose exec backend alembic upgrade head`.
- **Nạp thêm câu hỏi** sau khi sửa `scripts/data/`: `docker compose exec backend python /scripts/seed_questions.py` (chỉ thêm câu mới; Git Bash cần `MSYS_NO_PATHCONV=1`).
- **Sửa code:** `./backend` và `./frontend` được mount vào container, nên backend và Vite tự nạp lại khi lưu file.
- **Đổi cấu hình Vite, Tailwind, PostCSS hoặc cài thêm thư viện frontend:** `docker compose restart frontend`.
- **Cài thêm thư viện Python:** `docker compose up -d --build backend cleanup`.
- **Xem log:** `docker compose logs -f backend` (log JSON, xem [operations.md](operations.md#log)).
- **Chạy test:** backend `docker compose exec backend sh -c "pip install -q -r requirements-dev.txt && python -m pytest"`, frontend `docker compose exec frontend npm test`. Chi tiết, end-to-end và eval ở [testing.md](testing.md).
- **Dừng:** `docker compose down` giữ dữ liệu; `docker compose down -v` **xoá** CSDL và mọi bản ghi âm (bản sao lưu trong `./backups` vẫn còn).
