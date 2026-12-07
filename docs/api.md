# API

Tổng quan các endpoint của backend, theo từng khu vực. Tài liệu đầy đủ (schema từng trường, thử gọi trực tiếp) là Swagger UI ở http://localhost:8000/docs khi backend đang chạy.

- Mọi endpoint nằm dưới `/api/v1`, trừ `GET /health` (kiểm tra backend và CSDL).
- Chưa có đăng nhập: mọi request dùng một hồ sơ người dùng mặc định.
- Lỗi có body `{"error": {"code", "message", "retry_after_seconds"?}}`. Lỗi khi gọi Gemini (`AI_BUSY`, `AI_QUOTA_EXHAUSTED`, `RATE_LIMITED`, `AI_TIMEOUT`...), giới hạn số lần chấm và hạn chót của từng request xem ở [operations.md](operations.md#lỗi-khi-gọi-ai).
- Bản ghi âm (Interview và Speaking) gửi dạng `multipart/form-data`, field `audio`: webm, mp4, ogg hoặc wav, tối đa 10 MB. Loại file nhận diện theo nội dung, không theo tên hay Content-Type. Máy chủ đo độ dài bằng ffprobe trước khi gọi Gemini. Lỗi chung: `413 AUDIO_TOO_LARGE`, `415 UNSUPPORTED_AUDIO_TYPE`, `422 AUDIO_REQUIRED`, `422 AUDIO_UNREADABLE`, `503 AUDIO_PROBE_UNAVAILABLE`; các lỗi này không gọi Gemini và không lưu gì.

## Hồ sơ (`routes_profile.py`)

| Endpoint | Việc |
|---|---|
| `GET /api/v1/profile` | Hồ sơ: tên, vai trò mục tiêu, mục tiêu tiếng Anh, văn bản CV và `has_cv` |
| `PUT /api/v1/profile` | Sửa tên, vai trò mục tiêu, mục tiêu tiếng Anh |
| `POST /api/v1/profile/upload-cv` | Tải CV: multipart, field `file`, chỉ PDF, tối đa 5 MB. Lưu văn bản bóc tách vào `cv_text`, không lưu file PDF |

Lỗi tải CV: `413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`, `422 CV_NO_TEXT_LAYER` (PDF ảnh quét), `422 CV_TOO_LONG` (quá 20 trang hoặc 50.000 ký tự), `422 CV_UNREADABLE` (hỏng hoặc có mật khẩu).

## Phỏng vấn kỹ thuật (`routes_interview.py`)

| Endpoint | Việc |
|---|---|
| `POST /api/v1/interviews/start` | Tạo buổi phỏng vấn và trả câu hỏi đầu tiên |
| `POST /api/v1/interviews/{id}/answer` | Trả lời câu đang chờ, bằng chữ hoặc giọng nói; trả lời nhận xét và câu tiếp theo |
| `GET /api/v1/interviews/{id}/answers/{message_id}/audio` | Nghe lại một câu trả lời bằng giọng nói |
| `POST /api/v1/interviews/{id}/finish` | Kết thúc và tạo báo cáo |
| `GET /api/v1/interviews/{id}/report` | Đọc lại báo cáo |

- **Bắt đầu:** body tùy chọn `target_role` (mặc định lấy từ hồ sơ), `job_description` (tối đa 10.000 ký tự), `question_count` (1-10, mặc định 6), `difficulties` (`JUNIOR`, `MID`, `SENIOR`). Câu hỏi được chọn theo vai trò, JD và CV (xem phần RAG trong [README](../README.md#cách-hoạt-động)). Chưa nạp ngân hàng câu hỏi thì trả `409 QUESTION_BANK_EMPTY`. Bước này chỉ gọi embedding nên không tính vào giới hạn chấm.
- **Trả lời bằng chữ:** `{"answer": "..."}`, tối đa 5.000 ký tự. Phản hồi gồm `evaluation`, `next_question` (câu chính mới hoặc câu xoáy; `null` sau câu cuối) và `session_complete`. Mỗi câu chính có tối đa 2 câu xoáy.
- **Trả lời bằng giọng nói:** gửi multipart (xem đầu trang), bản ghi tối đa 3:00 (nới thêm vài giây: 185 giây; dài hơn trả `422 AUDIO_TOO_LONG`). Gemini nghe trực tiếp, chép lời và chấm nội dung như bản gõ; phản hồi có thêm khối `voice` gồm `transcript`, `fluency_score`, `pronunciation_notes`, `filler_words` và `message_id`. Điểm trôi chảy không làm đổi điểm nội dung hay điểm tổng. Transcript được lưu làm nội dung câu trả lời, file lưu ở `uploads/interviews/{id}/`. Bản ghi không có tiếng nói trả `422 NO_SPEECH_DETECTED`. Lưu ý: `audio/mp4` của Safari được gửi cho Gemini dưới tên `audio/m4a` (theo tài liệu) và chưa kiểm chứng với bản ghi thật.
- **Gặp lỗi AI** khi trả lời: đợi `retry_after_seconds` nếu có rồi gửi lại cùng câu trả lời. Lượt lỗi không được lưu.
- **Kết thúc:** được phép kết thúc sớm, chỉ chấm các câu đã trả lời; gọi lại trả đúng báo cáo cũ. Chưa trả lời câu nào thì trả `409 NO_ANSWERS`.
- **Báo cáo:** điểm tổng, nhận xét, điểm mạnh, lỗ hổng kiến thức, STAR (khi có câu hành vi) và từng câu kèm các lượt hỏi đáp (`questions[].turns[]`). Mỗi lượt có `audio_message_id` để nghe lại; giá trị là `null` với câu trả lời gõ và với báo cáo tạo trước khi có trường này. Báo cáo chưa có thì trả `409 REPORT_NOT_READY`.
- **Nghe lại:** chỉ chủ phiên; file không phải của phiên đó trả `404 AUDIO_NOT_FOUND`, bản ghi đã quá hạn lưu trả `410 AUDIO_EXPIRED` (xem [operations.md](operations.md#bản-ghi-âm)).
- Lỗi khác: `404 SESSION_NOT_FOUND`, `409 SESSION_NOT_ACTIVE` (phiên đã kết thúc), `409 NO_PENDING_QUESTION`.

## Tiếng Anh (`routes_english.py`)

### Writing

| Endpoint | Việc |
|---|---|
| `GET /api/v1/english/writing/prompts?task_type=IELTS_TASK2\|TECH_STANDUP` | Một đề ngẫu nhiên kèm `min_words`, `max_words` (null nếu không giới hạn) và `suggested_minutes` |
| `POST /api/v1/english/writing/evaluate` | Chấm một bài viết |
| `GET /api/v1/english/writing` | Lịch sử 50 bài gần nhất |
| `GET /api/v1/english/writing/{id}` | Một bài đã chấm |

- **Kho đề** (`app/services/writing_prompts.py`): 12 đề IELTS Task 2 (chủ đề công nghệ, giáo dục) và 5 đề Daily Standup. Task 2: 250 từ / 40 phút; Standup: 80-120 từ / 5 phút.
- **Chấm:** body `task_type` (`IELTS_TASK2` hoặc `TECH_STANDUP`), `prompt_topic`, `user_essay` (50-5.000 ký tự); `word_count` do server tính. Kết quả lưu vào `writing_submissions`, gồm band tổng và 4 tiêu chí IELTS, lỗi đã sửa (`original_sentence` trích nguyên văn bài viết) và từ vựng gợi ý nâng cấp (C1 `advanced_alternative`, C2 `c2_alternative`; bài lưu trước khi có C2 thì không có). Phản hồi có `band_delta` so với bài trước cùng loại; request cập nhật streak.
- **Cách chấm** (`app/services/english_coach.py`): Gemini với response schema, nhiệt độ 0.1; `overall_band` phải là bội số 0.5 trong 0-9. JSON sai thì hỏi lại tối đa 2 lần rồi trả `502 AI_INVALID_RESPONSE`.
- Không tìm thấy bài: `404 SUBMISSION_NOT_FOUND`.

### Speaking

| Endpoint | Việc |
|---|---|
| `GET /api/v1/english/speaking/prompts` | Một đề nói kèm giới hạn thời lượng |
| `POST /api/v1/english/speaking/evaluate` | Chấm một bản ghi: multipart gồm `audio` và `prompt_text` |
| `GET /api/v1/english/speaking/{id}` | Một bài Speaking đã chấm (trang `/english/speaking/:id`, mở từ "View Feedback" trên Dashboard) |

- **Độ dài bản ghi:** máy chủ tự đo và lưu số đã đo; nhận từ 30 giây đến 2:00, nới thêm vài giây (29-125 giây). `duration_seconds` gửi kèm là tùy chọn và bị bỏ qua. Ngắn hơn trả `422 AUDIO_TOO_SHORT`, dài hơn trả `422 AUDIO_TOO_LONG`.
- **Kết quả:** band 0-9 cho Fluency, Pronunciation, Vocabulary, Grammar và band tổng; transcript kèm các từ phát âm sai và từ đệm được đánh dấu theo vị trí (offset); lỗi ngữ pháp đã sửa; từ vựng gợi ý nâng cấp; tốc độ nói (từ mỗi phút). Lời giải thích bằng tiếng Anh.

## Flashcards (`routes_flashcards.py`)

| Endpoint | Việc |
|---|---|
| `GET /api/v1/flashcards/due?limit=20` | Thẻ đến hạn ôn hôm nay (tối đa 100) và tổng số thẻ đến hạn |
| `GET /api/v1/flashcards?limit=50&offset=0` | Mọi thẻ, mới nhất trước (tối đa 200 mỗi trang) |
| `POST /api/v1/flashcards` | Tạo thẻ |
| `PATCH /api/v1/flashcards/{id}` | Sửa mặt trước, mặt sau hoặc giải thích; lịch ôn giữ nguyên |
| `DELETE /api/v1/flashcards/{id}` | Xoá thẻ |
| `PATCH /api/v1/flashcards/{id}/review` | Chấm một lần ôn: `{"q": 0\|1\|3\|5}` (Again, Hard, Good, Easy) |

- **Tạo thẻ:** `source_type` (`GRAMMAR_ERROR`, `VOCABULARY` hoặc `TECH_CONCEPT`), `front_content`, `back_content`, `explanation` tùy chọn, `source` tùy chọn (buổi phỏng vấn hoặc bài nộp mà thẻ lấy từ đó). Trả `201` khi tạo thẻ mới và `200` kèm thẻ cũ nếu đã có thẻ cùng loại, cùng nội dung (bỏ qua khác biệt khoảng trắng). Nguồn không thuộc người dùng trả `422 SOURCE_NOT_FOUND`.
- **Ôn thẻ:** lịch ôn tính bằng SM-2; mỗi thẻ có `next_intervals` cho biết khoảng ôn của từng mức đánh giá. Chỉ lần chấm đầu tiên của thẻ đến hạn được tính; thẻ chưa đến hạn trả `409 CARD_NOT_DUE`.
- Lỗi khác: `404 NOT_FOUND`, `409 DUPLICATE_CARD` (sửa thành trùng một thẻ khác), `422 CARD_SCHEDULE_INVALID`.

## Dashboard (`routes_dashboard.py`)

| Endpoint | Việc |
|---|---|
| `GET /api/v1/dashboard/stats` | Mọi số liệu của Dashboard trong một lần gọi: số phiên, điểm kỹ thuật trung bình, band tiếng Anh ước tính, số thẻ đến hạn, streak, biểu đồ radar, điểm theo tuần và các phiên gần đây |

## Giao diện dùng các endpoint ra sao

Những hành vi của frontend mà API không tự nói ra:

- **Writing:** đề lấy từ `GET /english/writing/prompts`, nút "New prompt" đổi đề, đồng hồ đếm ngược theo `suggested_minutes`. Bản nháp tự lưu vào `localStorage` (khoá `writing-draft:<task>`) sau 2 giây không gõ. Nút "Evaluate with AI" bị vô hiệu khi chưa đủ số từ tối thiểu; lỗi mạng hoặc rate limit hiện thông báo và giữ nguyên bài viết.
- **Tô lỗi trong bài Writing:** `original_sentence` được tìm trong bài viết, bỏ qua khác biệt khoảng trắng; trong câu đó chỉ các từ sai bị gạch ngang và từ sửa tô xanh (diff mức từ). Bấm vào cụm lỗi để xem loại lỗi (Grammar/Vocabulary) và giải thích. Câu không tìm thấy trong bài được liệt kê ở danh sách "Mistakes not found in your text" bên dưới, nên không lỗi nào bị bỏ sót.
- **Lưu vào Flashcards:** nút "Save to Flashcards" ở tab Vocabulary Upgrader và panel giải thích lỗi của Writing, ở từ bị đánh dấu và tab Mistakes của Speaking; nút "Add to Mistake Flashcards" ở từng câu của báo cáo phỏng vấn. Mỗi nút có trạng thái đang lưu, đã lưu, hoặc lỗi cho thử lại.
- **Phỏng vấn:** mở `/interview`, chọn vai trò, JD, số câu và độ khó rồi bấm "Start session". Phiên đang làm được giữ trong `sessionStorage` của tab nên F5 không mất. Bấm "End Session" (có xác nhận) hoặc "Finish and view report" để xem báo cáo.
- **Flashcards:** các nút Again, Hard, Good, Easy hiện khoảng ôn thật do SM-2 tính cho từng thẻ (`next_intervals`, ví dụ `1d`, `1d`, `14d`, `16d`), không dùng mốc cố định. Again và Hard cùng quay về 1 ngày theo công thức hiện tại, chỉ khác mức giảm hệ số dễ (EF).
