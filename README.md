# AI Mock Interview & Language Coach (DevCoach AI)

[![CI](https://github.com/BoyTay/AI-Mock-Interview-Language-Coach/actions/workflows/ci.yml/badge.svg)](https://github.com/BoyTay/AI-Mock-Interview-Language-Coach/actions/workflows/ci.yml)

Nền tảng web luyện phỏng vấn kỹ thuật và tiếng Anh bằng AI, dành cho sinh viên và lập trình viên Software Engineering.

> Trạng thái hiện tại: đã có thiết kế giao diện, hạ tầng Docker, CSDL, khung FastAPI và frontend React với 4 màn hình (Dashboard, Mock Interview, English Writing Coach, Mistake Flashcards) chạy bằng dữ liệu mẫu trong `frontend/src/mocks/`. Riêng màn English Writing Coach đã nối API thật (đề, chấm điểm); các màn còn lại chưa nối.

## Mục tiêu

- Mô phỏng buổi phỏng vấn kỹ thuật (Java/Python Backend Intern) bằng giọng nói hoặc văn bản, có câu hỏi đào sâu (follow-up).
- Chấm điểm và nhận xét chi tiết từng câu trả lời, so sánh với đáp án mẫu, đánh giá theo cấu trúc STAR.
- Luyện viết tiếng Anh (IELTS Writing Task 2, Tech Daily Standup) với chấm band điểm, sửa lỗi trực tiếp và gợi ý từ vựng C1/C2.
- Ôn lại lỗi sai bằng flashcard theo thuật toán lặp lại ngắt quãng SM-2.

## Các màn hình đã thiết kế

| Màn hình | File | Nội dung chính |
|---|---|---|
| Dashboard | `design/Main.dc.html` | Thẻ số liệu, biểu đồ Radar 5 kỹ năng, biểu đồ đường tiến bộ theo tuần, bảng phiên luyện tập gần đây |
| Mock Interview | `design/Interview.dc.html` | Phòng phỏng vấn chia đôi (AI Interviewer, transcript, nhập liệu Voice / Text & Code) và báo cáo đánh giá (điểm tổng, STAR, accordion từng câu) |
| English Writing Coach | `design/Writing.dc.html` | Trình soạn thảo có đồng hồ và bộ đếm từ, chấm band IELTS, sửa lỗi inline, Vocabulary Upgrader |
| English Speaking Coach | `design/Speaking.dc.html` | Luyện nói Tech Daily Standup: thu âm 0:30-2:00, nghe lại hoặc thu lại, chấm band Fluency / Pronunciation / Vocabulary / Grammar, tốc độ nói và từ đệm, transcript đánh dấu từ phát âm sai và từ đệm, lưu lỗi vào Flashcards; trạng thái chưa thu, đang thu, bản ghi dưới 0:30, đang chấm, có kết quả, micro bị chặn, lỗi chấm (không có tiếng, không đọc được, rate limit). Nút chuyển Writing / Speaking ở đầu trang |
| Mistake Flashcards | `design/Flashcards.dc.html` | Thẻ lật 3D và 4 mức đánh giá SM-2: Again, Hard, Good, Easy |
| Session Setup | `design/SessionSetup.dc.html` | Chọn loại phiên (Tech Interview / Tech Daily Standup), vai trò, dán JD, số câu hỏi, độ khó; bảng tóm tắt đầu vào; trạng thái chưa có CV, đang khởi tạo, khởi tạo lỗi |
| CV & JD Profile | `design/Profile.dc.html` | Upload CV PDF, xem trước văn bản đã bóc tách, sửa tên, vai trò mục tiêu, mục tiêu tiếng Anh; trạng thái chưa có CV, đang tải, lỗi upload (PDF scan, quá dài, quá 5 MB, sai định dạng) |

Tất cả 7 màn dùng chung App Shell (sidebar có thêm mục Session Setup): sidebar thu gọn được, bộ chuyển chế độ Tech Interview / English Coach và widget streak ngày luyện tập.

API cho màn English Speaking đã có: `POST /api/v1/english/speaking/evaluate` nhận multipart gồm `audio` và `prompt_text`; máy chủ tự đo độ dài bản ghi bằng ffprobe (từ 30 giây đến 2:00, nới thêm vài giây: nhận 29-125 giây) và lưu số đã đo, còn `duration_seconds` là tùy chọn và bị bỏ qua. Bản ghi ngắn hơn trả `422 AUDIO_TOO_SHORT`, dài hơn trả `422 AUDIO_TOO_LONG`, không đọc được trả `422 AUDIO_UNREADABLE`, máy chủ thiếu ffprobe trả `503 AUDIO_PROBE_UNAVAILABLE`; các lỗi này không gọi Gemini và không lưu gì. `GET /api/v1/english/speaking/prompts` trả một đề nói kèm giới hạn thời lượng. `GET /api/v1/english/speaking/{id}` trả lại một bài Speaking đã chấm (404 `SUBMISSION_NOT_FOUND` nếu không có); trang `/english/speaking/:id` hiển thị bài đó ở chế độ chỉ đọc, mở từ nút "View Feedback" trên Dashboard. Kết quả gồm band 0-9 cho cả 4 tiêu chí và band tổng, transcript kèm các từ phát âm sai và từ đệm được đánh dấu theo vị trí (offset), lỗi ngữ pháp đã sửa, từ vựng gợi ý nâng cấp và tốc độ nói (từ mỗi phút), với lời giải thích bằng tiếng Anh.

## Design System

- Phong cách: Modern SaaS / Developer Tool, Dark Mode mặc định (lấy cảm hứng từ Linear, Vercel).
- Màu (chuẩn Tailwind): nền `slate-950`, card `slate-900` viền `slate-800`, nhấn chính `indigo-600`; ngữ nghĩa `emerald-500` (đạt), `amber-500` (cần cải thiện), `rose-500` (lỗi).
- Font: Inter cho giao diện, JetBrains Mono cho số liệu và đoạn code.

## Quyết định cho v1.0

Chi tiết và lý do nằm ở mục 8 của `KeHoach.md`.

- **Vai trò hỗ trợ:** Java Backend Intern, Python Backend Intern, Java/Python Backend Intern. Frontend và System Design lùi sang v1.1.
- **Điểm một câu (Tech Interview):** `0.7 x technical_accuracy_score + 0.3 x communication_clarity_score`, làm tròn nửa lên, thang 100. Điểm phiên là trung bình các câu.
- **Nút đánh giá Flashcards:** hiển thị khoảng ôn thật do SM-2 tính cho từng thẻ (ví dụ `1d`, `1d`, `14d`, `16d`), không dùng mốc cố định. Again và Hard cùng quay về 1 ngày theo công thức hiện tại, chỉ khác mức giảm EF.

## Công nghệ dự kiến

React (Vite), Tailwind CSS, shadcn/ui (Radix UI), Lucide React, Recharts.

## Về các file thiết kế

Các file `.dc.html` được tạo bằng công cụ Design của Claude và chỉ hiển thị đúng khi mở trong canvas Design. Chúng dùng làm tài liệu tham khảo (màu sắc, bố cục, nội dung mẫu) khi cài đặt giao diện bằng React. Toàn bộ dữ liệu trong thiết kế là dữ liệu mẫu.

## Lộ trình

1. ~~Hoàn thiện thiết kế các màn hình còn lại (Profile & CV/JD, màn hình cấu hình phiên phỏng vấn).~~ Đã xong (issue #7).
2. Dựng giao diện React theo design system.
3. Xây dựng backend và tích hợp AI chấm điểm.

## Chạy dự án (phát triển)

```bash
cp .env.example .env        # điền POSTGRES_PASSWORD, và DB_HOST_PORT nếu cổng 5432 đang bận
docker compose up -d --build
```

- Frontend: http://localhost:5173, Backend: http://localhost:8000 (`/docs`, `/health`)
- Chạy test frontend: `docker compose exec frontend npm test`
- Màn English Writing Coach: đề lấy từ `GET /english/writing/prompts`, nút "New prompt" đổi đề, đồng hồ đếm ngược theo thời gian gợi ý của đề; bản nháp tự lưu vào `localStorage` (khoá `writing-draft:<task>`, sau 2 giây không gõ); nút "Evaluate with AI" bị vô hiệu khi chưa đủ số từ tối thiểu, lỗi mạng hoặc rate limit hiện thông báo và giữ nguyên bài viết
- Tô lỗi trong bài: `original_sentence` được tìm trong bài viết bỏ qua khác biệt khoảng trắng; trong câu đó chỉ các từ sai bị gạch ngang và từ sửa tô xanh (diff mức từ). Bấm vào cụm lỗi để xem loại lỗi (Grammar/Vocabulary) và giải thích. Câu không tìm thấy trong bài được liệt kê ở danh sách "Mistakes not found in your text" bên dưới, nên không có lỗi nào bị bỏ sót
- Lưu vào Flashcards: `POST /api/v1/flashcards` (`source_type` là `GRAMMAR_ERROR` hoặc `VOCABULARY`, `front_content`, `back_content`, `explanation` tuỳ chọn) trả 201 khi tạo thẻ mới và 200 kèm thẻ cũ nếu đã có thẻ cùng loại, cùng nội dung (bỏ qua khác biệt khoảng trắng). Mỗi từ vựng AI trả cả lựa chọn C1 (`advanced_alternative`) và C2 (`c2_alternative`; bài cũ lưu trước đó không có C2). Nút "Save to Flashcards" có ở tab Vocabulary Upgrader và panel giải thích lỗi, với trạng thái đang lưu, đã lưu, hoặc lỗi cho thử lại
- Sau khi đổi cấu hình Vite/Tailwind/PostCSS hoặc cài thêm thư viện, khởi động lại dev server: `docker compose restart frontend`
- Áp migration CSDL: `docker compose exec backend alembic upgrade head`
- Nạp ngân hàng câu hỏi kèm embedding (chạy lại an toàn, bỏ qua câu đã có): `docker compose exec backend python /scripts/seed_questions.py`
- Kiểm tra truy xuất câu hỏi (RAG) với CSDL và Gemini thật: `docker compose exec backend python -m evals.run_rag_eval`
- Phỏng vấn kỹ thuật trên giao diện: mở http://localhost:5173/interview, chọn vai trò, JD, số câu và độ khó rồi bấm "Start session". Phòng phỏng vấn chỉ nhận câu trả lời văn bản và code (chưa có giọng nói). Bấm "End Session" (có xác nhận) hoặc "Finish and view report" để xem báo cáo; từ báo cáo có thể thêm từng câu vào Mistake Flashcards. Phiên đang làm được giữ trong `sessionStorage` của tab nên F5 không mất.
- Phỏng vấn kỹ thuật qua API (xem `/docs`): `POST /api/v1/interviews/start` (mặc định 6 câu, lấy theo hồ sơ + JD) rồi lặp `POST /api/v1/interviews/{id}/answer` với `{"answer": "..."}`. Mỗi câu chính có tối đa 2 câu xoáy; khi `session_complete` là `true` thì đã hết câu hỏi. Gặp lỗi AI (xem mục "Lỗi khi gọi AI" bên dưới) thì đợi `retry_after_seconds` nếu có rồi gửi lại cùng câu trả lời (lượt lỗi không được lưu). Kết thúc bằng `POST /api/v1/interviews/{id}/finish` (được phép kết thúc sớm, chỉ chấm các câu đã trả lời; gọi lại sẽ trả đúng báo cáo cũ) và đọc lại báo cáo bằng `GET /api/v1/interviews/{id}/report`.
- Trả lời bằng giọng nói qua API: gửi `POST /api/v1/interviews/{id}/answer` dạng `multipart/form-data` với field `audio` (webm, mp4, ogg hoặc wav, tối đa 10 MB; loại file được nhận diện theo nội dung chứ không theo tên hay Content-Type). Gemini nghe trực tiếp, chép lời và chấm nội dung như bản gõ; phản hồi có thêm khối `voice` gồm `transcript`, `fluency_score`, `pronunciation_notes`, `filler_words` và `message_id` (điểm trôi chảy không làm đổi điểm nội dung hay điểm tổng). Transcript được lưu làm nội dung câu trả lời, file âm thanh lưu ở `uploads/interviews/{id}/` (volume `audio_uploads`). Nghe lại bằng `GET /api/v1/interviews/{id}/answers/{message_id}/audio` (chỉ chủ phiên; file không phải của phiên đó trả 404). Trong báo cáo, mỗi lượt trả lời (`questions[].turns[]`) có `audio_message_id` để nghe lại; giá trị là `null` với câu trả lời gõ và với báo cáo tạo trước khi có trường này. Máy chủ đo độ dài bản ghi bằng ffprobe trước khi gọi Gemini: tối đa 3:00 (nới thêm vài giây: 185 giây), dài hơn trả `422 AUDIO_TOO_LONG`, không đọc được trả `422 AUDIO_UNREADABLE`, máy chủ thiếu ffprobe trả `503 AUDIO_PROBE_UNAVAILABLE`. Bản ghi không có tiếng nói trả `422 NO_SPEECH_DETECTED`, bản ghi Gemini không đọc được cũng trả `422 AUDIO_UNREADABLE`; tất cả các trường hợp này không lưu gì. Lưu ý: `audio/mp4` của Safari được gửi cho Gemini dưới tên `audio/m4a` (theo tài liệu) và chưa kiểm chứng với bản ghi thật.
- Lưu trữ và dọn dẹp bản ghi âm: file ghi âm (Interview và Speaking) nằm trong volume `audio_uploads`, nên vẫn còn sau `docker compose restart` và `docker compose down` rồi `up`; riêng `docker compose down -v` sẽ xoá volume này cùng toàn bộ bản ghi. `AUDIO_RETENTION_DAYS` (trong `.env`, mặc định 90, đặt 0 để giữ mãi) quy định số ngày giữ bản ghi; quá hạn thì file bị xoá. Với câu trả lời Interview, dòng dữ liệu được đánh dấu đã hết hạn và API nghe lại trả 410 `AUDIO_EXPIRED`; với Speaking, dòng dữ liệu chỉ bị bỏ đường dẫn file, không đánh dấu hết hạn.
- Service `cleanup` (trong `docker-compose.yml`) chạy `python -m app.jobs.cleanup_audio --every 24h`, tức mỗi ngày một lần: xoá bản ghi quá hạn, quét file mồ côi trong `uploads/interviews/` và `uploads/speaking/` (không dòng nào trỏ tới và cũ hơn 1 giờ), ghi log các dòng trỏ tới file không còn tồn tại, rồi in một dòng tổng kết như `expired=3 orphans=1 missing=0 freed=4.2 MB`. Xem log bằng `docker compose logs cleanup`.
- Chạy dọn dẹp thủ công: `docker compose exec backend python -m app.jobs.cleanup_audio --dry-run` chỉ ghi log những gì sẽ xoá mà không xoá hay sửa gì; bỏ `--dry-run` để chạy thật. Cơ chế an toàn: nếu bước quét mồ côi định xoá hơn một nửa số file và hơn 10 file (thường do trỏ nhầm hoặc vừa mất CSDL trong khi `audio_uploads` còn nguyên), job không xoá file mồ côi nào và ghi log lỗi; kiểm tra lại CSDL, hoặc thêm `--force` nếu thật sự muốn dọn.
- Test SQL của RAG cần Postgres thật, mặc định bị bỏ qua: đặt `TEST_DATABASE_URL=postgresql+psycopg://USER:PASS@127.0.0.1:PORT/DB` rồi chạy `pytest`. Mỗi test dùng schema tạm và rollback nên không đụng dữ liệu.
- Chạy test backend: `docker compose exec backend sh -c "pip install -q -r requirements-dev.txt && python -m pytest"` (test dùng SQLite trong bộ nhớ, không cần Postgres)
- Service chấm Writing (`app/services/english_coach.py`): gọi Gemini với response schema, nhiệt độ 0.1; kiểm tra `overall_band` là bội số 0.5 trong 0-9 và `original_sentence` phải trích đúng nguyên văn bài viết; JSON sai thì thử lại tối đa 2 lần rồi trả 502 `AI_INVALID_RESPONSE`; các lỗi khác của Gemini xem mục "Lỗi khi gọi AI". Cần `GEMINI_API_KEY` trong `.env` (model đổi qua `GEMINI_MODEL`). 
- Kiểm tra chất lượng chấm điểm: `docker compose exec backend python -m evals.run_writing_eval` chấm 10 bài mẫu (band 5.0-8.0, `backend/evals/samples.py`) bằng Gemini thật và in bảng band AI so với band tham chiếu cùng sai số trung bình. Kết quả, hạn chế và lịch sử phiên bản prompt ở `docs/evals/writing-scoring.md`
- Kiểm tra chấm điểm và câu hỏi xoáy của Interview: `docker compose exec backend python -m evals.run_interview_eval` chấm 10 câu trả lời mẫu (tốt, trung bình, kém, lạc đề, nói sai; `backend/evals/interview_samples.py`) bằng Gemini thật, kiểm tra điểm, lời phê, câu xoáy và việc AI có lặp lại điều sai, rồi in nguyên văn đầu ra để đọc. Gói miễn phí chỉ cho 20 request mỗi ngày với `gemini-2.5-flash`, đủ cho tối đa hai lượt. Kết quả, hạn chế và lịch sử phiên bản prompt ở `docs/evals/interview-scoring.md`
- API Writing: `POST /api/v1/english/writing/evaluate` (`task_type` là `IELTS_TASK2` hoặc `TECH_STANDUP`, `prompt_topic`, `user_essay` 50-5000 ký tự; `word_count` do server tính; lưu vào `writing_submissions`; trả `band_delta` so với bài trước cùng loại và cập nhật `streak_days`, `last_active_date`), `GET /api/v1/english/writing` (lịch sử 50 bài gần nhất) và `GET /api/v1/english/writing/{id}` (404 `SUBMISSION_NOT_FOUND`)
- Kho đề Writing (`app/services/writing_prompts.py`): 12 đề IELTS Task 2 (chủ đề công nghệ, giáo dục) và 5 đề Daily Standup. `GET /api/v1/english/writing/prompts?task_type=IELTS_TASK2|TECH_STANDUP` trả một đề ngẫu nhiên kèm `min_words`, `max_words` (null nếu không giới hạn) và `suggested_minutes` (Task 2: 250 từ / 40 phút; Standup: 80-120 từ / 5 phút)
- API hồ sơ (người dùng mặc định, chưa có đăng nhập): `GET/PUT /api/v1/profile` (tên, vai trò mục tiêu, mục tiêu tiếng Anh) và `POST /api/v1/profile/upload-cv` (multipart, trường `file`, chỉ PDF, tối đa 5 MB; lưu văn bản vào `cv_text`, không lưu file PDF; PDF ảnh quét trả 422 `CV_NO_TEXT_LAYER`; CV quá 20 trang hoặc 50.000 ký tự trả 422 `CV_TOO_LONG`)

## Kiểm thử end-to-end

Playwright chạy luồng chính trên trình duyệt Chromium thật, với Gemini được thay bằng một server giả (`e2e/fake_gemini/`), nên không cần API key và không tốn quota:

- **Phỏng vấn:** tải CV (qua API) → tạo buổi 4 câu → trả lời bằng chữ → trả lời bằng giọng nói (micro giả phát `e2e/fixtures/answer.wav`) → xem báo cáo → thêm thẻ → ôn thẻ → Dashboard.
- **Writing:** nộp bài Daily Standup → xem lỗi đã sửa → lưu thẻ.
- **Lỗi AI:** AI quá tải hiện thông báo tiếng Việt, nút đếm ngược rồi mở lại.
- **Accessibility (`a11y`):** mọi màn hình ở 360, 768 và 1440 px được axe-core kiểm theo WCAG 2.1 AA, kèm ba kiểm tra riêng: không cuộn ngang, viền ô nhập đạt 3:1, và không còn chuyển động khi bật `prefers-reduced-motion`. Spec cũng giữ các trạng thái đang tải, lỗi, hộp thoại và tab trên màn hình để kiểm.
- **Bàn phím (`keyboard`):** link “Skip to main content”, đi hết sidebar bằng Tab, nộp bài Writing và ôn thẻ chỉ bằng bàn phím, hộp thoại giữ focus bên trong và trả focus khi đóng. Mỗi điểm dừng phải có viền focus nhìn thấy được.

Bộ chạy thử dùng stack riêng (`docker-compose.e2e.yml`): container `devcoach_e2e_*`, frontend cổng 5174, backend cổng 8001, volume riêng, không cần `.env`. Có thể chạy song song với stack phát triển mà không đụng dữ liệu của nó.

```bash
bash e2e/stack.sh up                  # build, khởi động, migrate, nạp 80 câu hỏi
cd e2e && npm ci && npx playwright install chromium
npm test                              # chạy 5 spec
npx playwright test a11y -g 360       # chỉ kiểm accessibility ở một độ rộng
bash ../e2e/stack.sh down             # xoá container và volume của stack thử
```

Chi tiết thêm trong `e2e/README.md`.

**CI:** GitHub Actions (`.github/workflows/ci.yml`) chạy ở mỗi lần push và mỗi pull request vào `main`: test backend, test server Gemini giả, test và build frontend, rồi các spec end-to-end. Kết quả xem ở tab **Actions** của repo. Khi spec end-to-end hỏng, báo cáo Playwright (ảnh chụp, video, trace) và log của stack được đính kèm ở mục **Artifacts** của lần chạy đó. Workflow không dùng secret nào.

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
- **Hết quota ngày:** backend ghi nhớ đến 0 giờ theo giờ Thái Bình Dương (lúc Gemini đặt lại quota). Trong thời gian đó, các request trả lỗi ngay mà không gọi Gemini. Đổi API key xong thì khởi động lại backend (`docker compose restart backend`) để xoá trạng thái này.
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

- **Log:** backend in log dạng JSON, mỗi dòng một sự kiện, mức log đặt bằng `LOG_LEVEL` (mặc định `INFO`).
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
