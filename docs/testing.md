# Kiểm thử

Bốn tầng: test đơn vị (backend, frontend, server Gemini giả), test end-to-end trên trình duyệt thật, CI chạy cả hai ở mỗi lần push, và các eval đo chất lượng chấm điểm của AI thật. Cuối trang là cách chụp lại ảnh màn hình cho README.

## Test đơn vị

| Phần | Lệnh | Ghi chú |
|---|---|---|
| Backend | `docker compose exec backend sh -c "pip install -q -r requirements-dev.txt && python -m pytest"` | pytest, SQLite trong bộ nhớ, không cần Postgres hay Gemini |
| Frontend | `docker compose exec frontend npm test` | Vitest và Testing Library |
| Gemini giả | xem [e2e/README.md](../e2e/README.md) | test của server giả, gọi qua client Gemini thật của app |

Test SQL của RAG cần Postgres thật nên mặc định bị bỏ qua. Đặt `TEST_DATABASE_URL=postgresql+psycopg://USER:PASS@127.0.0.1:PORT/DB` rồi chạy `pytest`; mỗi test dùng schema tạm và rollback nên không đụng dữ liệu.

## Kiểm thử end-to-end

Playwright chạy luồng chính trên trình duyệt Chromium thật, với Gemini được thay bằng một server giả (`e2e/fake_gemini/`), nên không cần API key và không tốn quota:

- **Phỏng vấn:** tải CV trên màn Profile → tạo buổi 4 câu → trả lời bằng chữ → trả lời bằng giọng nói (micro giả phát `e2e/fixtures/answer.wav`) → xem báo cáo, nghe lại câu trả lời → thêm thẻ → ôn thẻ → Dashboard.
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

Chi tiết thêm trong [e2e/README.md](../e2e/README.md). Các spec cũng chạy được với Gemini thật trên stack phát triển (`E2E_REAL_GEMINI=1`, `E2E_BASE_URL`, `E2E_API_URL`); lần chạy như vậy và kết quả của nó ghi ở [docs/e2e/2026-12-05-real-gemini-run.md](e2e/2026-12-05-real-gemini-run.md).

## CI

GitHub Actions (`.github/workflows/ci.yml`) chạy ở mỗi lần push và mỗi pull request vào `main`: test backend, test server Gemini giả, test và build frontend, rồi các spec end-to-end. Kết quả xem ở tab **Actions** của repo. Khi spec end-to-end hỏng, báo cáo Playwright (ảnh chụp, video, trace) và log của stack được đính kèm ở mục **Artifacts** của lần chạy đó. Workflow không dùng secret nào.

## Đánh giá chất lượng chấm điểm (eval)

Các eval gọi Gemini thật nên tốn quota; chạy trên stack phát triển khi có `GEMINI_API_KEY`.

| Eval | Lệnh | Kiểm tra gì | Kết quả |
|---|---|---|---|
| Writing | `docker compose exec backend python -m evals.run_writing_eval` | Chấm 10 bài mẫu (band 5.0-8.0, `backend/evals/samples.py`), in band AI so với band tham chiếu và sai số trung bình | [docs/evals/writing-scoring.md](evals/writing-scoring.md) |
| Interview | `docker compose exec backend python -m evals.run_interview_eval` | Chấm 10 câu trả lời mẫu (tốt, trung bình, kém, lạc đề, nói sai; `backend/evals/interview_samples.py`): điểm, lời phê, câu xoáy và việc AI có lặp lại điều sai, rồi in nguyên văn đầu ra để đọc | [docs/evals/interview-scoring.md](evals/interview-scoring.md) |
| RAG | `docker compose exec backend python -m evals.run_rag_eval` | Hai kịch bản (JD Java Backend, JD Frontend React): câu hỏi lấy ra phải hợp với JD. Cần ngân hàng câu hỏi đã nạp; trả mã khác 0 nếu một kịch bản hỏng | in ra màn hình |

Gói miễn phí của `gemini-2.5-flash` (20 request mỗi ngày khi làm eval) chỉ đủ cho tối đa hai lượt eval Interview mỗi ngày. Lịch sử phiên bản prompt và hạn chế của từng eval nằm trong các trang kết quả.

## Chụp lại ảnh màn hình

Ảnh trong README (`docs/images/`) do `e2e/tools/screenshots.js` chụp trên stack end-to-end với dữ liệu bịa sẵn: hồ sơ từ `e2e/fixtures/cv.pdf`, câu trả lời lấy từ đáp án mẫu trong ngân hàng câu hỏi. Để lời nhận xét trên ảnh là đầu ra thật của AI chứ không phải chữ giữ chỗ của Gemini giả, stack được bật kèm `e2e/tools/real-gemini.compose.yml`, file này trỏ backend tới Gemini thật bằng `GEMINI_API_KEY` trong `.env`.

```bash
bash e2e/stack.sh down                       # nếu stack thử đang chạy
export MSYS_NO_PATHCONV=1                    # chỉ với Git Bash
compose="docker compose -p devcoach-e2e -f docker-compose.e2e.yml -f e2e/tools/real-gemini.compose.yml"
$compose up -d --build
$compose exec -T backend alembic upgrade head
$compose exec -T backend python /scripts/seed_questions.py     # embedding thật, 80 request embedding
cd e2e && SPEAKING_WAV=/đường/dẫn/standup.wav node tools/screenshots.js
node tools/screenshots.js interview-report dashboard            # chỉ chụp lại vài ảnh
bash stack.sh down
```

- `SPEAKING_WAV` là một bản ghi tiếng Anh dài 30 giây đến 2 phút, nói về một buổi standup. Không đặt thì script dùng `e2e/fixtures/answer.wav` lặp lại, và AI sẽ chấm nó là lạc đề. Bản ghi cho ảnh hiện tại được tạo bằng bộ đọc văn bản có sẵn của Windows (`System.Speech`).
- Một lượt chụp đủ bảy ảnh tốn khoảng 10 đến 15 request `gemini-2.5-flash`. Lời nhận xét và điểm thay đổi mỗi lần chụp.
- Sau khi chụp, mở từng ảnh để kiểm tra: không có khung đang tải, không có thông báo lỗi, không có dữ liệu cá nhân.
