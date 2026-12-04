# Xử lý lỗi, giới hạn tần suất và timeout khi gọi Gemini (issue #37)

## Ý định

App gọi Gemini để chấm Writing, Speaking, từng câu trả lời Interview và viết báo cáo Interview, và để tạo embedding khi bắt đầu phiên. Gói miễn phí chỉ có khoảng 20 lượt `generate_content` mỗi ngày với `gemini-2.5-flash`. Gemini còn hay quá tải (5xx) hoặc trả lời chậm.

Hôm nay mỗi lỗi đó đến thẳng người dùng, thường với một câu sai hoặc vô dụng:
- Không có timeout: Gemini treo thì request treo đến khi trình duyệt tự bỏ (60–120 giây).
- Lỗi tạm thời không được thử lại.
- `Retry-After` luôn là 30 giây, kể cả khi đã hết quota ngày.
- Trình duyệt không đọc được `Retry-After`, vì CORS chưa mở header này.
- Lỗi 429 của embedding khi bắt đầu phỏng vấn thành `500 INTERNAL_ERROR`.

Mục tiêu là người dùng luôn biết chuyện gì xảy ra và nên làm gì tiếp theo, bằng tiếng Việt. App không đốt quota vô ích. Bài làm của người dùng không bao giờ mất vì AI lỗi.

## Mục tiêu

1. Một lớp bao chung (`app/services/gemini_gateway.py`) cho **mọi** lời gọi Gemini: `generate_content` (Writing, Speaking, Interview text và voice, báo cáo) và `embed_content` (RAG khi bắt đầu phiên, script seed câu hỏi). Lớp bao lo timeout, thử lại có backoff, và phân loại lỗi.
2. Giới hạn tần suất theo người dùng ở API, trước khi gọi AI.
3. Mọi thông báo lỗi trong các luồng có AI hiện bằng tiếng Việt, kèm hành động gợi ý. Khi biết thời gian chờ thì có đếm ngược "thử lại sau x giây".
4. Không mất dữ liệu người dùng khi AI lỗi: bài viết, câu trả lời gõ, bản ghi âm đều còn để gửi lại.
5. Log có cấu trúc (một dòng JSON mỗi sự kiện). Không ghi nội dung bài làm, prompt, transcript, âm thanh hay API key.

## Không làm (non-goals)

- Không dịch phần còn lại của giao diện. Nhãn, nút và nội dung vẫn là tiếng Anh; chỉ câu báo lỗi là tiếng Việt (người dùng chọn phương án a).
- Không thêm đăng nhập. App vẫn có một người dùng mặc định (`get_default_profile`).
- Không lưu bản ghi âm qua lần tải lại trang (IndexedDB). Bản ghi chỉ cần còn trên màn hình sau khi gửi lỗi.
- Không đổi cách JSON hỏng được hỏi lại (`call_json`, tối đa 2 lần hỏi lại). Phần đó đã có và vẫn giữ nguyên.
- Không thêm thư viện mới (không `slowapi`, không `tenacity`).
- Không đổi model hay prompt.

## Anti-goals (coi là thất bại dù chạy được)

- Thử lại khi Gemini đã báo **hết quota ngày**. Việc đó đốt thêm lượt của chính ngày hôm sau và không bao giờ thành công.
- Báo "thử lại sau 30 giây" khi thật ra phải đợi đến ngày mai.
- Request của người dùng kéo dài quá timeout của frontend, khiến trình duyệt báo "mất kết nối" trong khi server vẫn đang chạy.
- Bất kỳ đoạn văn bản nào của người dùng (bài viết, câu trả lời, transcript, CV, JD) hoặc API key xuất hiện trong log.
- Người dùng gõ một câu trả lời dài, gửi lỗi, và phải gõ lại.
- Giới hạn của app chặn người dùng vì một lần bấm không hề gọi AI (ví dụ bị 422 vì bài quá ngắn).

## Cách làm đã chọn

### Các hướng đã cân nhắc

1. **Tự viết lớp bao và bộ đếm giới hạn trong bộ nhớ (đã chọn).** Kiểm soát hoàn toàn cách thử lại. Phân biệt được hết lượt theo phút và hết lượt theo ngày. Ghi log được từng lần thử. Test được bằng Gemini giả, không thêm thư viện. Đổi lại phải viết nhiều code hơn, và bộ đếm về 0 khi backend khởi động lại.
2. **`HttpRetryOptions` của SDK cộng `slowapi`.** Ít code nhất. Nhưng SDK thử lại cả khi đã hết quota ngày, không ghi log được từng lần thử, còn `slowapi` đếm theo IP và thêm một thư viện. Bị loại.
3. **Như (1) nhưng bộ đếm lưu trong Postgres.** Giữ được qua lần khởi động lại và đúng khi chạy nhiều tiến trình. Nhưng mỗi lần gọi AI phải ghi thêm vào database, trong khi hiện chỉ có một tiến trình uvicorn và một người dùng. Để dành cho sau này.

Người dùng chọn hướng 1.

## Thiết kế

### 1. Lớp bao Gemini (`gemini_gateway`)

Mọi chỗ đang gọi `client.models.generate_content` hoặc `client.models.embed_content` đều chuyển sang gọi qua lớp này: `GeminiLlm` trong `english_coach.py` và `GeminiEmbedder` trong `question_seeder.py`. Không chỗ nào khác được gọi SDK trực tiếp.

**Timeout từng lần gọi** (quyết định của Claude):
- Có hai mức. Gọi chỉ có chữ: mặc định 45 giây, đặt bằng `GEMINI_TIMEOUT_SECONDS`. Gọi kèm âm thanh: mặc định 100 giây, đặt bằng `GEMINI_AUDIO_TIMEOUT_SECONDS`.
- Lý do: bản ghi Speaking dài tới 125 giây và bản ghi Interview dài tới 185 giây. Frontend chờ các request này 120 giây, nên một lần chấm bình thường có thể vượt 45 giây. Repo chưa có số đo thời gian thật; người làm nên đo một lần với Gemini thật và ghi lại trong README.
- Truyền qua `HttpOptions(timeout=...)` của SDK (đơn vị mili giây) hoặc tương đương.
- Không lần gọi nào được chạy quá phần thời gian còn lại của request (xem "Hạn chót của request").

**Thử lại cho lỗi tạm thời:**
- Tối đa 2 lần thử lại, tức 3 lần gọi.
- Chờ 1 giây, rồi 2 giây, mỗi lần cộng ngẫu nhiên 0–50%, trần 8 giây.
- Lỗi được thử lại:
  - HTTP 500, 502, 503, 504 từ Gemini.
  - Lỗi kết nối (httpx) xảy ra trước khi request tới được Gemini (không kết nối được, lỗi DNS).
  - Timeout khi đọc phản hồi: **chỉ thử lại với `embed_content`** (rẻ, nhanh). Với `generate_content` thì không thử lại, vì Gemini có lẽ đã xử lý và đã tính lượt; thử lại sẽ tốn thêm lượt mà nhiều khả năng lại quá giờ (quyết định của Claude). Trả ngay `AI_TIMEOUT`.
  - 429 ngắn hạn: Gemini gửi `RetryInfo.retryDelay` ≤ 10 giây và vi phạm quota **không** phải quota theo ngày. Khi đó chờ đúng `retryDelay` (cộng ngẫu nhiên nhỏ) thay vì backoff.
- Không thử lại nếu thời gian còn lại của request nhỏ hơn thời gian chờ cộng 10 giây.

**Phân loại lỗi.** Lớp bao chỉ ném ra các ngoại lệ của riêng nó. Không ngoại lệ nào của SDK lọt ra ngoài.

| Tình huống | Ngoại lệ | HTTP trả về | `code` |
|---|---|---|---|
| 429, quota theo phút/ngắn hạn, sau khi đã thử lại | `AiBusy(retry_after)` | 429 | `AI_BUSY` |
| 429, quota theo ngày (`quotaId` có `PerDay`) | `AiQuotaExhausted(retry_after)` | 429 | `AI_QUOTA_EXHAUSTED` |
| 5xx sau khi đã thử lại | `AiUnavailable` | 503 | `AI_UNAVAILABLE` |
| Timeout hoặc lỗi kết nối sau khi đã thử lại, hoặc hết hạn chót | `AiTimeout` | 504 | `AI_TIMEOUT` |
| 401/403, hoặc 400 `API_KEY_INVALID` | `AiNotConfigured` | 503 | `AI_NOT_CONFIGURED` (log mức `error`) |
| 400 khi có gửi kèm âm thanh | `AiRejectedInput` | 422 | `AUDIO_UNREADABLE` (giữ hành vi hiện tại) |
| 400 khác, 404 (sai tên model) | `AiRejectedInput` | 502 | `AI_REQUEST_REJECTED` (log mức `error`) |

**Cách tính `retry_after`:**
- Đọc từ `RetryInfo.retryDelay` trong `details` của lỗi 429 (ví dụ `"37s"`), làm tròn lên số giây nguyên. Nếu không có thì dùng 30.
- Với quota ngày, `retry_after` là số giây đến 0 giờ theo giờ Thái Bình Dương (`America/Los_Angeles`), là lúc Gemini đặt lại quota ngày. Người làm cần kiểm chứng lại mốc này theo tài liệu Gemini và ghi nguồn trong code.
- Kiểu ngày được nhận ra qua `QuotaFailure.violations[].quotaId` có chứa `PerDay`. Nếu không có `details` thì coi là ngắn hạn.

**Ghi nhớ khi hết quota ngày** (quyết định của Claude):
- Khi Gemini báo hết quota ngày cho một model, lớp bao ghi nhớ trong bộ nhớ "model này hết lượt đến thời điểm reset". Model chấm bài và model embedding được ghi nhớ riêng, vì quota của chúng khác nhau.
- Trong thời gian đó, mọi lời gọi tới model ấy trả ngay `AI_QUOTA_EXHAUSTED` với `retry_after` còn lại, không gọi Gemini.
- Trạng thái này mất khi backend khởi động lại (ví dụ sau khi đổi API key). Đó là cách xoá sớm duy nhất, và README phải ghi rõ.
- Lý do: tránh để người dùng chờ một request chắc chắn thất bại, và tránh mất lượt của chính họ (xem mục 2).

**Code cũ cần dọn:**
- `LlmRateLimitError`, `EmbeddingRateLimited` và handler `genai_errors.ServerError` trong `core/errors.py` được thay bằng các ngoại lệ trên. Mỗi ngoại lệ có handler riêng trả body chuẩn `{"error": {"code", "message", ...}}`.
- Các khối `except genai_errors.ClientError` trong `ai_interviewer.py` và `speaking_coach.py` được thay bằng `except AiRejectedInput`.
- Lỗi 429 của embedding khi bắt đầu phỏng vấn giờ thành `AI_BUSY` hoặc `AI_QUOTA_EXHAUSTED` thay vì 500.
- Script seed câu hỏi dùng cùng lớp bao. Hành vi hiện tại của nó khi gặp 429 phải được giữ nguyên hoặc tốt hơn.

**Hạn chót của request:**
- Mỗi endpoint có AI đặt một hạn chót, ngắn hơn timeout của frontend vài giây.
- Hạn chót được truyền xuống lớp bao bằng `contextvars`, để `call_json` (vốn có thể gọi tới 3 lần) cũng tuân theo.
- Hết hạn chót thì trả `AI_TIMEOUT`.

| Endpoint | Timeout frontend hiện tại | Hạn chót server |
|---|---|---|
| `POST /english/writing/evaluate` | 60 s | 55 s |
| `POST /english/speaking/evaluate` | 120 s | 110 s |
| `POST /interviews/start` | 60 s | 50 s |
| `POST /interviews/{id}/answer` (gõ) | 90 s | 80 s |
| `POST /interviews/{id}/answer` (giọng nói) | 120 s | 110 s |
| `POST /interviews/{id}/finish` | 90 s | 80 s |

Gọi ngoài request (script seed, eval) thì không có hạn chót, chỉ có timeout từng lần gọi.

### 2. Giới hạn tần suất theo người dùng

**Bộ đếm:**
- Đếm trong bộ nhớ theo cửa sổ trượt, khoá theo `profile.id`.
- Có hai giới hạn: `AI_RATE_LIMIT_PER_MINUTE` (mặc định 5) và `AI_RATE_LIMIT_PER_DAY` (mặc định 50, tính trong 24 giờ trượt). Đặt giá trị 0 để tắt từng giới hạn.
- Bộ đếm phải an toàn với nhiều luồng chạy cùng lúc, vì các route `def` chạy trong threadpool.

**Lượt được tính khi nào:**
- Mỗi lần người dùng gửi tới một trong các endpoint sau, và request **đã qua hết kiểm tra đầu vào**, tính là một lượt: chấm Writing, chấm Speaking, trả lời Interview (gõ hoặc nói), kết thúc Interview khi báo cáo chưa có.
- Lượt được tính ngay trước lần gọi AI đầu tiên của request. Vì vậy request bị 422 do đầu vào sai, hoặc `finish` trả lại báo cáo cũ, không bị tính.
- Thử lại bên trong lớp bao và việc hỏi lại khi JSON hỏng không tính thêm lượt.
- `POST /interviews/start` không bị tính, vì nó chỉ gọi embedding (quota riêng, rẻ). Nó vẫn đi qua lớp bao.
- Request bị lỗi AI vẫn tính lượt, vì nó đã tốn quota Gemini. Ngoại lệ (quyết định của Claude): request kết thúc bằng `AI_QUOTA_EXHAUSTED`, `AI_BUSY` hoặc `AI_NOT_CONFIGURED` được trả lại lượt. Gemini đã từ chối nên không có lượt nào bị tiêu, và người dùng không có lỗi gì.

**Khi vượt giới hạn:** trả 429 trước khi gọi AI, không có gì được lưu.
- Vượt giới hạn phút: `code` là `RATE_LIMITED`.
- Vượt giới hạn ngày: `code` là `DAILY_LIMIT_REACHED`.
- `retry_after` là số giây đến khi lượt cũ nhất rời khỏi cửa sổ.

### 3. Body lỗi, CORS và thời gian chờ

- Mọi lỗi có thời gian chờ đều trả header `Retry-After` **và** thêm `retry_after_seconds` (số nguyên) vào body `error`. `AI_UNAVAILABLE` không còn kèm `Retry-After` cố định 30 giây, vì app không biết Gemini sẽ quay lại lúc nào.
- `CORSMiddleware` thêm `expose_headers=["Retry-After"]`.
- Frontend đọc `retry_after_seconds` trong body trước, rồi mới đến header.
- `message` trong body vẫn bằng tiếng Anh, vì nó dành cho người đọc API ở `/docs`. Câu hiển thị cho người dùng do frontend quyết định theo `code`.

### 4. Thông báo tiếng Việt ở frontend

**Phạm vi:**
- Gồm các màn có AI: Writing Coach, Speaking Coach, Interview Setup (bắt đầu phiên), Interview Room (gửi câu trả lời, kết thúc phiên), Interview Report.
- Lỗi mạng và lỗi chung trên các màn này cũng chuyển sang tiếng Việt. Các màn khác (Flashcards, Profile, Dashboard) giữ nguyên.

**Một bảng câu chung:**
- Đặt trong `src/utils/aiErrors.js`, ánh xạ `code` sang câu tiếng Việt kèm hành động gợi ý. Các hàm `describeError`, `describeInterviewError` và `describeSpeakingError` dùng chung bảng này.
- Mỗi câu nói rõ hai điều: chuyện gì xảy ra, và người dùng nên làm gì. Khi có `retry_after` thì nói số giây hoặc số giờ.
- Màn nào có dữ liệu chưa gửi thì nhắc rằng dữ liệu đó còn nguyên (ví dụ "Bài viết của bạn vẫn được giữ nguyên.").
- Câu mẫu (người làm có thể chỉnh chữ, giữ ý):
  - `AI_BUSY`: "AI đang quá tải. Vui lòng thử lại sau {n} giây."
  - `AI_QUOTA_EXHAUSTED`: "Đã hết lượt dùng AI miễn phí hôm nay. Lượt mới có sau khoảng {h} giờ nữa."
  - `RATE_LIMITED`: "Bạn đang gửi hơi nhanh. Vui lòng thử lại sau {n} giây."
  - `DAILY_LIMIT_REACHED`: "Bạn đã dùng hết {limit} lượt chấm bằng AI trong 24 giờ qua. Thử lại sau khoảng {h} giờ." Body lỗi có thêm trường `limit` cho câu này.
  - `AI_UNAVAILABLE`: "Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau ít phút."
  - `AI_TIMEOUT`: "AI phản hồi quá lâu. Vui lòng thử lại."
  - `AI_INVALID_RESPONSE`: "AI trả về kết quả không đọc được. Vui lòng thử lại."
  - `AI_NOT_CONFIGURED`, `AI_REQUEST_REJECTED`: "Máy chủ chưa cấu hình AI đúng cách. Hãy báo cho người quản trị."
  - Mất kết nối: "Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại."
  - Các mã 422 về âm thanh (`AUDIO_TOO_LONG`, `AUDIO_UNREADABLE`, `NO_SPEECH_DETECTED`, ...) và các mã Interview đã có (`QUESTION_BANK_EMPTY`, `NO_ANSWERS`, ...) cũng có câu tiếng Việt tương ứng.
  - Mã lạ: một câu chung tiếng Việt.

**Đếm ngược:**
- Khi lỗi có thời gian chờ không quá 5 phút, câu báo lỗi tự đếm ngược giây.
- Nút gửi hoặc chấm bị khoá đến khi đếm xong, có chữ dạng "Thử lại sau 12s", rồi tự mở lại.
- Thời gian chờ dài hơn thì chỉ hiện câu báo, không khoá nút.
- Logic đếm ngược nằm trong một hook dùng chung, `useRetryCountdown`.

### 5. Không mất dữ liệu

**Đã đúng hôm nay, cần có test khoá lại:**
- Writing: bài nằm trong `localStorage` và chỉ bị xoá khi chấm thành công.
- Speaking: bản ghi vẫn trên màn hình sau khi chấm lỗi.
- Interview: câu trả lời gõ chỉ bị xoá khi `onSend` trả `true`; bản ghi giọng nói còn sau khi gửi lỗi.

**Cần làm thêm:**
- Câu trả lời gõ trong Interview Room được lưu nháp, dùng `useDraft`, khoá theo phiên và theo câu hỏi hiện tại. Nhờ vậy tải lại trang sau khi gửi lỗi vẫn còn câu trả lời.
- Nháp bị xoá khi câu trả lời được nhận, hoặc khi phiên kết thúc.

**Backend:** không lưu gì khi AI lỗi; điều này đã đúng hôm nay. Request lỗi không để lại dòng dở dang trong database, và bản ghi âm đã lưu ra đĩa thì bị xoá. Hành vi hiện tại của `audio_store` phải được giữ nguyên.

### 6. Log có cấu trúc

**Định dạng:**
- Cấu hình logging một lần khi app khởi động. Mỗi bản ghi của logger `app.*` in ra stdout dưới dạng một dòng JSON.
- Trường bắt buộc: `ts` (ISO UTC), `level`, `logger`, `event`.
- Các trường thêm đi qua `extra=`.
- Mức log đặt bằng `LOG_LEVEL` (mặc định `INFO`).
- Log access của uvicorn giữ nguyên.

**Sự kiện cho mỗi lần gọi Gemini:** `gemini_call`, với các trường:
- `operation`: `writing_eval`, `speaking_eval`, `interview_eval`, `interview_voice_eval`, `report`, `embed_query` hoặc `embed_seed`.
- `model`, `attempt`, `duration_ms`, `outcome` (`ok`, `retry` hoặc `failed`), `error_kind` (tên ngoại lệ ở bảng trên).
- `http_status`, `retry_after_s`, `quota_id`, `user_id` khi có.

**Sự kiện cho việc chặn theo giới hạn:** `rate_limited`, với các trường `user_id`, `window` (`minute` hoặc `day`) và `retry_after_s`.

**Không bao giờ ghi:**
- Prompt, system prompt, bài viết, câu trả lời, transcript, CV, JD, nội dung JSON mà model trả về, hay bytes âm thanh.
- Câu `message` gốc từ lỗi của Gemini: chỉ ghi `http_status`, `status` và `quota_id`.
- API key.

**Sửa log hiện có:**
- `llm_json.py` hiện ghi nguyên văn vấn đề, có thể kèm câu `original_sentence` trích từ bài của người dùng.
- Sau khi sửa, log chỉ ghi đường dẫn trường và loại lỗi (ví dụ `sentence_corrections.0.original_sentence: not_verbatim`), không ghi giá trị.
- Prompt hỏi lại gửi cho model vẫn được ghi đầy đủ chi tiết như cũ, vì nó không đi vào log.

**Lớp lọc phòng hờ:**
- Một bộ lọc logging thay mọi chuỗi giống Google API key (`AIza[0-9A-Za-z_-]{35}`) bằng `[REDACTED]`.
- Bộ lọc này áp dụng cả cho traceback của handler `Unhandled error`.

## Ràng buộc

- Python 3.12, FastAPI 0.115, `google-genai==2.33.0`; không thêm dependency.
- Route có AI là route `def` đồng bộ, chạy trong threadpool. Lớp bao dùng `time.sleep` là được.
- Test backend chạy với SQLite trong bộ nhớ và Gemini giả, không gọi mạng thật. Lỗi của Gemini được mô phỏng bằng cách dựng `genai_errors.APIError` (hoặc `ClientError`, `ServerError`) với `code` và `response_json` thật như API trả về.
- Thời gian trong test (sleep, đồng hồ) phải được tiêm vào, không để test chờ thật.
- Frontend: Vitest + Testing Library như các test hiện có.
- README được cập nhật: mã lỗi mới, các biến `.env` mới (`GEMINI_TIMEOUT_SECONDS`, `AI_RATE_LIMIT_PER_MINUTE`, `AI_RATE_LIMIT_PER_DAY`, `LOG_LEVEL`), và cách đọc log.
- `.env.example` có thêm các biến mới.

## Các quyết định nhỏ đã chốt

- **Hạn chót bắt đầu tính khi request tới server.** Thời gian upload và ffprobe cũng nằm trong hạn chót.
- **Giới hạn theo người dùng chỉ nằm ở tầng API.** Các script eval và seed gọi thẳng service nên không bị giới hạn, nhưng vẫn đi qua lớp bao.
- **Thứ tự phân loại lỗi:** `API_KEY_INVALID` luôn được coi là lỗi cấu hình, kể cả khi có gửi kèm âm thanh.
- **Các `check` trích dẫn nguyên văn** (Writing, Speaking) đổi cách báo lỗi: phần đi vào log chỉ còn đường dẫn trường và loại lỗi. Phần gửi lại cho model trong prompt hỏi lại vẫn được giữ chi tiết.
- **Eval và script seed** được sửa để bắt các ngoại lệ mới của lớp bao, thay cho `genai_errors.ServerError` và `Retry-After` cũ.

## Phần để người làm quyết định

- Tên lớp, tên hàm và cách tổ chức module bên trong `gemini_gateway`.
- Cách tiêm hạn chót: `contextvars` hoặc tham số, miễn là `call_json` và lớp bao đều tuân theo.
- Câu chữ tiếng Việt cụ thể, giữ ý như câu mẫu.
- Cách hiển thị đếm ngược trên từng màn, theo kiểu chữ và màu của câu báo lỗi đang có.
