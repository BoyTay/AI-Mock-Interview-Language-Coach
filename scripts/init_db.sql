-- Runs once on first start of the db container (empty data volume).
-- Idempotent on purpose: the Alembic baseline migration (backend/alembic) creates
-- the same schema with IF NOT EXISTS, so either path can run first.
-- Keep this file and backend/app/models in sync (verify with `alembic check`).

CREATE EXTENSION IF NOT EXISTS vector;

-- 1. User profile and CV
CREATE TABLE IF NOT EXISTS user_profiles (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(100),
    target_role VARCHAR(100) NOT NULL,
    cv_text TEXT,
    english_target VARCHAR(50),
    streak_days INT DEFAULT 0,
    last_active_date DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Question bank (RAG)
CREATE TABLE IF NOT EXISTS question_bank (
    id SERIAL PRIMARY KEY,
    category VARCHAR(50) NOT NULL,
    difficulty VARCHAR(20) NOT NULL,
    question_text TEXT NOT NULL,
    reference_answer TEXT NOT NULL,
    embedding vector(768),
    content_hash VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_question_bank_content_hash
    ON question_bank (content_hash);
CREATE INDEX IF NOT EXISTS ix_question_bank_embedding_hnsw
    ON question_bank USING hnsw (embedding vector_cosine_ops);

-- 3. Interview sessions
CREATE TABLE IF NOT EXISTS interview_sessions (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES user_profiles(id) ON DELETE CASCADE,
    session_type VARCHAR(50) NOT NULL,
    target_role VARCHAR(100),
    job_description TEXT,
    status VARCHAR(20) DEFAULT 'IN_PROGRESS',
    overall_score NUMERIC(5, 2),
    feedback_summary JSONB,
    question_plan JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_interview_sessions_user_id ON interview_sessions (user_id);

-- 4. Turns inside a session
CREATE TABLE IF NOT EXISTS session_messages (
    id SERIAL PRIMARY KEY,
    session_id INT REFERENCES interview_sessions(id) ON DELETE CASCADE,
    sender VARCHAR(10) NOT NULL,
    question_type VARCHAR(30),
    content_text TEXT NOT NULL,
    audio_path VARCHAR(255),
    audio_deleted_at TIMESTAMP,
    evaluation JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_session_messages_session_id ON session_messages (session_id);

-- 5. English writing submissions
CREATE TABLE IF NOT EXISTS writing_submissions (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES user_profiles(id) ON DELETE CASCADE,
    task_type VARCHAR(50) NOT NULL,
    prompt_topic TEXT NOT NULL,
    user_essay TEXT NOT NULL,
    word_count INT,
    overall_band NUMERIC(3, 1),
    band_scores JSONB NOT NULL,
    sentence_corrections JSONB,
    upgraded_vocab JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_writing_submissions_user_id ON writing_submissions (user_id);

-- English speaking submissions
CREATE TABLE IF NOT EXISTS speaking_submissions (
    id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    prompt_text TEXT NOT NULL,
    transcript TEXT NOT NULL,
    audio_path VARCHAR(255),
    duration_seconds INT NOT NULL,
    words_per_minute INT NOT NULL,
    overall_band NUMERIC(3, 1) NOT NULL,
    band_scores JSONB NOT NULL,
    summary TEXT NOT NULL,
    marks JSONB NOT NULL,
    grammar_corrections JSONB NOT NULL,
    vocabulary_upgrades JSONB NOT NULL,
    prompt_version VARCHAR(10) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ix_speaking_submissions_user_id ON speaking_submissions (user_id);

-- Dashboard queries filter by user and order or group by date (migration 0008)
CREATE INDEX IF NOT EXISTS ix_interview_sessions_user_created ON interview_sessions (user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_writing_submissions_user_created ON writing_submissions (user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_speaking_submissions_user_created ON speaking_submissions (user_id, created_at);

-- Days the user practised, for the streak bars (migration 0008)
CREATE TABLE IF NOT EXISTS activity_days (
    user_id INT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    PRIMARY KEY (user_id, day)
);

-- 6. Mistake flashcards (SM-2)
CREATE TABLE IF NOT EXISTS mistake_cards (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES user_profiles(id) ON DELETE CASCADE,
    source_type VARCHAR(30) NOT NULL,
    front_content TEXT NOT NULL,
    back_content TEXT NOT NULL,
    explanation TEXT,
    repetition_count INT DEFAULT 0,
    ease_factor NUMERIC(4, 2) DEFAULT 2.50,
    interval_days INT DEFAULT 1,
    next_review_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    source_kind VARCHAR(20),     -- INTERVIEW, WRITING, SPEAKING (migration 0007)
    source_id INT,               -- id in interview_sessions / writing_submissions / speaking_submissions
    source_question INT,         -- question number, INTERVIEW only
    source_label VARCHAR(100)    -- e.g. 'IELTS Task 2 · Oct 18', built when the card is created
);
-- Serves GET /flashcards/due (user_id + next_review_date <= today)
CREATE INDEX IF NOT EXISTS ix_mistake_cards_user_due ON mistake_cards (user_id, next_review_date);
