# DevCoach AI: AI Mock Interview & Language Coach

[![CI](https://github.com/BoyTay/AI-Mock-Interview-Language-Coach/actions/workflows/ci.yml/badge.svg)](https://github.com/BoyTay/AI-Mock-Interview-Language-Coach/actions/workflows/ci.yml)

Huấn luyện viên AI cho sinh viên và lập trình viên Software Engineering, luyện hai thứ cùng lúc. **Phỏng vấn kỹ thuật**: trả lời bằng chữ hoặc giọng nói, AI hỏi xoáy khi câu trả lời còn thiếu và chấm từng câu so với đáp án mẫu. **Tiếng Anh**: viết IELTS Writing Task 2 hoặc Tech Daily Standup, nói Daily Standup, nhận band điểm, câu sửa lỗi và từ vựng nâng cấp. Mọi lỗi sai có thể lưu thành flashcard và ôn lại theo thuật toán lặp lại ngắt quãng SM-2.

## Ảnh màn hình

<table>
  <tr>
    <td width="50%"><img src="docs/images/dashboard.png" alt="Dashboard" width="100%"></td>
    <td width="50%"><img src="docs/images/interview-room.png" alt="Phòng phỏng vấn" width="100%"></td>
  </tr>
  <tr>
    <td><b>Dashboard</b>: số phiên, điểm kỹ thuật, band tiếng Anh, radar kỹ năng, tiến bộ theo tuần</td>
    <td><b>Phòng phỏng vấn</b>: câu hỏi chọn theo CV và JD, AI hỏi xoáy, trả lời bằng chữ, code hoặc giọng nói</td>
  </tr>
  <tr>
    <td><img src="docs/images/interview-report.png" alt="Báo cáo phỏng vấn" width="100%"></td>
    <td><img src="docs/images/writing-review.png" alt="Nhận xét Writing" width="100%"></td>
  </tr>
  <tr>
    <td><b>Báo cáo phỏng vấn</b>: điểm tổng, điểm mạnh, lỗ hổng kiến thức, từng câu so với đáp án mẫu</td>
    <td><b>Writing</b>: band IELTS theo 4 tiêu chí, sửa lỗi ngay trong bài, gợi ý từ vựng C1/C2</td>
  </tr>
  <tr>
    <td><img src="docs/images/speaking-review.png" alt="Nhận xét Speaking" width="100%"></td>
    <td><img src="docs/images/flashcards.png" alt="Mistake Flashcards" width="100%"></td>
  </tr>
  <tr>
    <td><b>Speaking</b>: band 4 tiêu chí, tốc độ nói, từ đệm, transcript đánh dấu từ phát âm sai</td>
    <td><b>Mistake Flashcards</b>: thẻ lật và 4 mức đánh giá SM-2</td>
  </tr>
</table>

Màn hồ sơ (tải CV): [docs/images/profile.png](docs/images/profile.png). Nội dung trên ảnh là dữ liệu bịa sẵn, nhận xét do Gemini thật viết ([cách chụp lại](docs/testing.md#chụp-lại-ảnh-màn-hình)).

## Tính năng

**Tech Interview**
- Chọn vai trò, dán JD, số câu (1-10, mặc định 6) và độ khó; câu hỏi lấy từ ngân hàng 80 câu theo vai trò, JD và CV.
- Trả lời bằng chữ, khối code hoặc giọng nói (tối đa 3 phút); AI có thể đọc câu hỏi thành tiếng.
- Mỗi câu chính có tối đa 2 câu hỏi xoáy khi câu trả lời còn thiếu.
- Báo cáo: điểm tổng, điểm mạnh, lỗ hổng kiến thức, đánh giá STAR cho câu hành vi, từng câu đặt cạnh đáp án mẫu, nghe lại câu trả lời bằng giọng nói.

**English Coach**
- Writing: IELTS Task 2 và Tech Daily Standup, đồng hồ, đếm từ, tự lưu nháp; band theo 4 tiêu chí IELTS, sửa lỗi ngay trong bài, gợi ý từ vựng C1/C2.
- Speaking: thu âm Daily Standup 30 giây đến 2 phút; band Fluency, Pronunciation, Vocabulary, Grammar, tốc độ nói, từ đệm, transcript đánh dấu từ phát âm sai.

**Mistake Flashcards**
- Lưu lỗi ngữ pháp, từ vựng và khái niệm kỹ thuật từ mọi màn thành thẻ; ôn bằng SM-2 với 4 mức Again, Hard, Good, Easy, có phím tắt.

**Dashboard và hồ sơ**
- Dashboard: số phiên, điểm kỹ thuật trung bình, band tiếng Anh ước tính, thẻ đến hạn, radar kỹ năng, tiến bộ theo tuần, các phiên gần đây, streak ngày luyện tập.
- Hồ sơ: tải CV dạng PDF (văn bản được bóc tách để chọn câu hỏi), vai trò mục tiêu, mục tiêu tiếng Anh.

## Cách hoạt động

```mermaid
flowchart LR
    browser["Trình duyệt<br/>React + Vite"] -->|REST /api/v1| backend["Backend<br/>FastAPI"]
    backend --> db[("PostgreSQL 16<br/>+ pgvector")]
    backend -->|gemini_gateway| gemini["Gemini API<br/>chấm điểm, nghe audio, embedding"]
    backend --> audio[("Volume<br/>audio_uploads")]
    cleanup["Service cleanup<br/>mỗi 24 giờ"] --> audio
    cleanup --> db
    backup["Service backup<br/>pg_dump"] --> db
    backup --> folder[("./backups")]
```

Mọi lời gọi Gemini đi qua một gateway chung: timeout, tự thử lại, ghi nhớ khi hết quota ngày, giới hạn số lần chấm mỗi người dùng và log JSON không chứa nội dung bài làm ([operations.md](docs/operations.md)).

**Chọn câu hỏi (RAG).** Lúc nạp (`scripts/seed_questions.py`), mỗi câu trong `scripts/data/questions.json` được nhúng thành vector 768 chiều. Khi bắt đầu phỏng vấn (`rag_service.py`), backend nhúng vai trò, 2.000 ký tự đầu của JD và 1.500 ký tự đầu của CV thành một vector truy vấn, cộng điểm tương đồng cosine với 0,3 lần hạng khớp từ khoá của Postgres (`ts_rank_cd`), rồi rải đều theo chủ đề:

```mermaid
flowchart TD
    subgraph seed["Nạp câu hỏi, một lần"]
        direction LR
        q["80 câu hỏi<br/>kèm đáp án mẫu"] --> e1["gemini-embedding-001<br/>768 chiều"] --> bank[("question_bank<br/>HNSW, cosine")]
    end
    subgraph start["Bắt đầu phỏng vấn"]
        input["Vai trò + JD + CV<br/>→ vector truy vấn"] --> score
        kw["Vai trò + JD<br/>→ từ khoá"] --> score
        score["cosine + 0,3 × ts_rank_cd<br/>lọc độ khó nếu có"] --> pick["30 câu cao điểm nhất<br/>→ tối đa 3 câu mỗi chủ đề"]
        pick --> ai["Các câu của buổi, mặc định 6<br/>tối đa 2 câu xoáy mỗi câu"]
    end
    seed --> score
```

**Chấm điểm.** Mỗi câu trả lời được Gemini chấm hai điểm thang 100: độ chính xác kỹ thuật và độ rõ ràng khi trình bày, so với đáp án mẫu của câu đó. Điểm một câu là `0.7 × technical_accuracy_score + 0.3 × communication_clarity_score`, làm tròn nửa lên; điểm buổi là trung bình các câu. Writing và Speaking chấm band IELTS 0-9 theo bước 0,5. Chất lượng chấm được đo bằng các eval với bài mẫu ([docs/evals/](docs/evals/)). Lý do của các quyết định này ở mục 8 của [KeHoach.md](KeHoach.md).

## Công nghệ

| Tầng | Công nghệ |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, Recharts, Lucide React |
| Backend | Python, FastAPI, SQLAlchemy, Alembic, PyMuPDF và pdfplumber (đọc CV), ffprobe (đo bản ghi), google-genai |
| CSDL | PostgreSQL 16 với pgvector (HNSW) và tìm kiếm toàn văn |
| AI | Gemini: `gemini-2.5-flash` để chấm và nghe audio, `gemini-embedding-001` cho embedding |
| Kiểm thử | pytest, Vitest + Testing Library, Playwright + axe-core, GitHub Actions |
| Triển khai | Docker Compose |

Giao diện theo design system dark mode (Inter, JetBrains Mono, nền `slate-950`, nhấn `indigo-600`); bản thiết kế gốc ở [design/](design/), mở trong canvas Design của Claude.

## Chạy nhanh

Cần Docker Desktop và một [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/BoyTay/AI-Mock-Interview-Language-Coach.git
cd AI-Mock-Interview-Language-Coach
cp .env.example .env          # điền POSTGRES_PASSWORD và GEMINI_API_KEY
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python /scripts/seed_questions.py
```

Mở http://localhost:5173, tải CV ở màn **CV & JD Profile** rồi bắt đầu phỏng vấn. Swagger của backend ở http://localhost:8000/docs.

Dùng Git Bash trên Windows thì thêm `MSYS_NO_PATHCONV=1` trước lệnh cuối. Bảng biến môi trường, cách lấy key và các lệnh khác ở [docs/setup.md](docs/setup.md).

## Hạn chế đã biết

- Chỉ có một người dùng dựng sẵn, chưa có đăng nhập.
- Ngân hàng có 80 câu (Java, Python, SQL, OOP, React, System Design, Behavioral), viết cho vị trí Java và Python Backend Intern; vai trò khác nhận các câu gần nhất.
- JD nhập theo từng buổi phỏng vấn, chưa lưu trong hồ sơ.
- Gói miễn phí của Gemini cho rất ít request mỗi ngày, nên một ngày luyện nhiều có thể hết quota.
- Chất lượng chấm chỉ được đo trên một bộ nhỏ bài mẫu có band tự ước lượng ([docs/evals/](docs/evals/)), không phải giám khảo thật; điểm phát âm của Speaking chưa được đo với giọng người thật.
- Bản ghi `audio/mp4` của Safari chưa được thử trên thiết bị thật.
- Bộ đếm giới hạn số lần chấm nằm trong bộ nhớ, khởi động lại backend thì đếm lại từ 0.
- Bản ghi âm không được sao lưu, chỉ CSDL được sao lưu.
- Test end-to-end chỉ chạy trên Chromium.

## Hướng phát triển

- Thêm vai trò Frontend và System Design (mục 8.1 của [KeHoach.md](KeHoach.md)).
- Đăng nhập và nhiều người dùng.
- Đo chất lượng chấm Speaking với bản ghi thật.
- Lưu JD trong hồ sơ.
- Gói phát hành v1.0 (issue #41).

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [docs/setup.md](docs/setup.md) | Cài đặt, biến môi trường, lấy Gemini key, lệnh khi phát triển |
| [docs/operations.md](docs/operations.md) | Bản ghi âm, lỗi khi gọi AI, log, sao lưu và khôi phục CSDL |
| [docs/testing.md](docs/testing.md) | Test đơn vị, end-to-end, CI, eval, chụp lại ảnh màn hình |
| [docs/api.md](docs/api.md) | Các endpoint theo khu vực, giới hạn và mã lỗi |
| [e2e/README.md](e2e/README.md) | Stack kiểm thử end-to-end và Gemini giả |
| [docs/evals/](docs/evals/) | Kết quả đo chất lượng chấm Writing và Interview |
| [KeHoach.md](KeHoach.md) | Kế hoạch dự án và các quyết định cho v1.0 |
| [design/](design/) | Bản thiết kế giao diện, mỗi màn một file `.dc.html` (`Main`, `Interview`, `SessionSetup`, `Writing`, `Speaking`, `Flashcards`, `Profile`), dữ liệu mẫu; chỉ hiển thị đúng trong canvas Design của Claude |
