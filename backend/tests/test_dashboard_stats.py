from datetime import date

from app.services.dashboard_stats import (
    RADAR_LABELS,
    RADAR_TARGET,
    band_percent,
    clip_topic,
    fill_weeks,
    parse_target,
    radar_values,
    round_band,
)
from app.services.rounding import round_half_up

# --- pure helpers ---


def test_radar_labels_and_target_follow_the_design():
    assert RADAR_LABELS == ["Backend Architecture", "Database & SQL", "Problem Solving", "English Fluency", "Grammar/Vocab"]
    assert RADAR_TARGET == 80


def test_round_band_steps():
    assert [round_band(v) for v in (6.24, 6.25, 6.74, 6.75)] == [6.0, 6.5, 6.5, 7.0]


def test_band_percent():
    assert [band_percent(b) for b in (6.5, 9.0, 0)] == [72, 100, 0]


def test_parse_target():
    assert parse_target("IELTS 7.0") == 7.0
    assert parse_target("band 6.5 by June") == 6.5
    assert parse_target(None) is None
    assert parse_target("no number") is None


def test_clip_topic():
    assert clip_topic("a" * 80) == "a" * 80
    assert clip_topic("a" * 81) == "a" * 79 + "…"


def question(category, score, comm):
    return {"category": category, "score": score, "communication_score": comm}


def scores(**bands):
    return {name: {"score": value, "feedback": "x"} for name, value in bands.items()}


VALID_REPORT = {
    "questions": [question("JAVA", 70, 80), question("SQL", 90, 60), question("BEHAVIORAL", 50, 70), question("UNKNOWN", 10, 100)]
}
WRITING = ("WRITING", scores(lexical_resource=6.0, grammatical_range=7.0, task_response=9.0, coherence_cohesion=9.0))
SPEAKING = ("SPEAKING", scores(fluency=7.2, vocabulary=6.3, grammar=5.4, pronunciation=9.0))


def test_radar_maps_categories_and_english():
    fluency = round_half_up(sum([80, 60, 70, 100, 7.2 * 100 / 9]) / 5)
    grammar_vocab = round_half_up(sum([6.0 * 100 / 9, 7.0 * 100 / 9, 6.3 * 100 / 9, 5.4 * 100 / 9]) / 4)
    assert (fluency, grammar_vocab) == (78, 69)
    assert radar_values([VALID_REPORT], [WRITING, SPEAKING]) == [70, 90, 50, 78, 69]


def test_radar_axis_without_data_is_none():
    assert radar_values([], []) == [None] * 5


def test_radar_skips_malformed_reports():
    malformed = [
        None,
        {},
        {"questions": None},
        {"questions": [{"category": "SQL"}]},
        {"questions": [{"category": "SQL", "score": "x", "communication_score": None}]},
        {"questions": ["not a dict"]},
        {"questions": [{"category": ["SQL"], "score": 50, "communication_score": None}]},
        {"questions": [{"category": {"x": 1}, "score": 50, "communication_score": None}]},
    ]
    broken_english = [("WRITING", {}), ("SPEAKING", {"fluency": "x"}), ("WRITING", None)]
    assert radar_values(malformed + [VALID_REPORT], broken_english + [WRITING, SPEAKING]) == radar_values(
        [VALID_REPORT], [WRITING, SPEAKING]
    )


def test_fill_weeks_places_rows_and_leaves_gaps_none():
    first = date(2026, 10, 12)
    rows = [(date(2026, 10, 12), 58.04), (date(2026, 11, 30), 81.06), (date(2026, 10, 5), 99.0)]
    assert fill_weeks(rows, first) == [58.0, None, None, None, None, None, None, 81.1]


# --- queries and endpoint ---

from datetime import datetime, timedelta  # noqa: E402
from decimal import Decimal  # noqa: E402

from sqlalchemy import select, update  # noqa: E402

from app.models import (  # noqa: E402
    ActivityDay,
    InterviewSession,
    MistakeCard,
    SpeakingSubmission,
    UserProfile,
    WritingSubmission,
)
from app.services.dashboard_stats import collect_stats  # noqa: E402

TODAY = date(2026, 12, 1)  # a Tuesday


def at(day: date, hour: int = 12, minute: int = 0) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute)


def ago(days: int, hour: int = 12) -> datetime:
    return at(TODAY - timedelta(days=days), hour)


def me(db) -> UserProfile:
    return db.scalars(select(UserProfile).order_by(UserProfile.id)).first()


def report(*questions) -> dict:
    return {"questions": [question(c, s, m) for c, s, m in questions]}


def interview(
    db, created_at, score=70, *, user=None, status="COMPLETED", kind="TECH_INTERVIEW",
    role="Java Backend Developer", summary=None,
):
    row = InterviewSession(
        user_id=(user or me(db)).id,
        session_type=kind,
        status=status,
        target_role=role,
        overall_score=None if score is None else Decimal(str(score)),
        feedback_summary=summary if summary is not None else report(("SQL", score or 0, 70)),
        created_at=created_at,
    )
    db.add(row)
    db.commit()
    return row


def writing(db, created_at, band=6.5, *, user=None, task_type="IELTS_TASK2", topic="Technology and education"):
    row = WritingSubmission(
        user_id=(user or me(db)).id,
        task_type=task_type,
        prompt_topic=topic,
        user_essay="essay",
        word_count=260,
        overall_band=Decimal(str(band)),
        band_scores=scores(lexical_resource=band, grammatical_range=band, task_response=band, coherence_cohesion=band),
        created_at=created_at,
    )
    db.add(row)
    db.commit()
    return row


def speaking(db, created_at, band=7.0, *, user=None, prompt="Give your standup update."):
    row = SpeakingSubmission(
        user_id=(user or me(db)).id,
        prompt_text=prompt,
        transcript="t",
        duration_seconds=60,
        words_per_minute=120,
        overall_band=Decimal(str(band)),
        band_scores=scores(fluency=band, pronunciation=band, vocabulary=band, grammar=band),
        summary="s",
        marks=[],
        grammar_corrections=[],
        vocabulary_upgrades=[],
        prompt_version="v1",
        created_at=created_at,
    )
    db.add(row)
    db.commit()
    return row


def other_profile(db) -> UserProfile:
    other = UserProfile(full_name="Other", target_role="Data Engineer")
    db.add(other)
    db.commit()
    return other


def test_empty_profile_gets_zeros_and_nulls(client):
    response = client.get("/api/v1/dashboard/stats")
    assert response.status_code == 200
    body = response.json()
    assert body["sessions"] == {"total": 0, "this_week": 0, "last_week": 0, "delta": 0}
    assert body["tech_score"] == {"average": None, "delta": None, "count": 0}
    assert body["english_band"] == {"band": None, "percent": None, "target": 7.0, "sample_size": 0}
    assert body["due_cards"] == 0
    assert body["streak"] == {"days": 0, "week": [False] * 7}
    assert body["radar"] == {"labels": RADAR_LABELS, "current": [None] * 5, "target": 80}
    assert len(body["weekly"]["weeks"]) == 8
    assert body["weekly"]["tech"] == [None] * 8 and body["weekly"]["english"] == [None] * 8
    assert body["recent"] == []


def test_session_counts_use_rolling_weeks(db_session):
    interview(db_session, ago(0))
    interview(db_session, ago(6, hour=0))
    writing(db_session, ago(7, hour=23))
    speaking(db_session, ago(13, hour=0))
    writing(db_session, ago(14, hour=23))
    undated = writing(db_session, ago(0))
    # created_at=None on insert falls back to the server default, so clear it afterwards (a hand-edited row).
    db_session.execute(update(WritingSubmission).where(WritingSubmission.id == undated.id).values(created_at=None))
    db_session.commit()

    sessions = collect_stats(db_session, me(db_session), TODAY).sessions
    assert (sessions.total, sessions.this_week, sessions.last_week, sessions.delta) == (6, 2, 2, 0)


def test_tech_average_and_delta(db_session):
    interview(db_session, ago(10), 60)
    interview(db_session, ago(7, hour=23), 70)
    interview(db_session, ago(0), 90)

    tech = collect_stats(db_session, me(db_session), TODAY).tech_score
    assert (tech.average, tech.delta, tech.count) == (73.3, 8.3, 3)


def test_english_band_uses_last_five(db_session):
    writing(db_session, ago(9), 9.0)
    writing(db_session, ago(5), 6.0)
    speaking(db_session, ago(4), 6.5)
    writing(db_session, ago(3), 6.5)
    speaking(db_session, ago(2), 7.0)
    writing(db_session, ago(1), 6.0)

    band = collect_stats(db_session, me(db_session), TODAY).english_band
    assert (band.band, band.percent, band.target, band.sample_size) == (6.5, 72, 7.0, 5)


def test_due_cards_match_the_flashcards_screen(client, db_session):
    other = other_profile(db_session)
    mine = me(db_session)
    today = date.today()
    cards = [(mine, today), (mine, today - timedelta(days=3)), (mine, today + timedelta(days=1)), (other, today)]
    for n, (user, due) in enumerate(cards):
        db_session.add(
            MistakeCard(user_id=user.id, source_type="VOCABULARY", front_content=f"f{n}", back_content="b", next_review_date=due)
        )
    db_session.commit()

    due = client.get("/api/v1/dashboard/stats").json()["due_cards"]
    assert due == 2
    assert due == client.get("/api/v1/flashcards/due").json()["total_due"]


def test_streak_week_and_days(db_session):
    profile = me(db_session)
    for n in (0, 1, 3, 9):
        db_session.add(ActivityDay(user_id=profile.id, day=TODAY - timedelta(days=n)))
    profile.streak_days, profile.last_active_date = 2, TODAY
    db_session.commit()

    streak = collect_stats(db_session, profile, TODAY).streak
    assert streak.week == [False, False, False, True, False, True, True]
    assert streak.days == 2


def test_broken_streak_shows_zero(db_session):
    profile = me(db_session)
    profile.streak_days, profile.last_active_date = 14, TODAY - timedelta(days=2)
    db_session.commit()
    assert collect_stats(db_session, profile, TODAY).streak.days == 0

    profile.last_active_date = TODAY - timedelta(days=1)
    db_session.commit()
    assert collect_stats(db_session, profile, TODAY).streak.days == 14


def test_radar_reads_recent_reports_and_english(db_session):
    interview(db_session, ago(30), 0, summary=report(("SQL", 0, 0)))
    for n in range(20):
        interview(db_session, ago(20 - n), 100, summary=report(("SQL", 100, 100)))
    for n in range(10):
        writing(db_session, ago(10 - n), 9.0)
    writing(db_session, ago(40), 0.0)

    radar = collect_stats(db_session, me(db_session), TODAY).radar
    assert radar.current[1] == 100
    assert radar.current[3] == 100
    assert radar.current[4] == 100


def test_weekly_groups_by_monday_weeks(db_session):
    interview(db_session, datetime(2026, 11, 29, 23, 59), 60)
    interview(db_session, datetime(2026, 11, 30, 0, 0), 80)
    writing(db_session, datetime(2026, 11, 30, 9, 0), 6.3)
    writing(db_session, datetime(2026, 10, 1, 9, 0), 9.0)

    weekly = collect_stats(db_session, me(db_session), TODAY).weekly
    assert weekly.weeks[0] == "2026-10-12" and weekly.weeks[-1] == "2026-11-30"
    assert weekly.tech == [None] * 6 + [60.0, 80.0]
    assert weekly.english == [None] * 7 + [70.0]


def test_recent_merges_three_sources_newest_first(db_session):
    interview(db_session, ago(1, hour=9), 84, role="R" * 85)
    interview(db_session, ago(5), 62)
    interview(db_session, ago(9), 71)
    writing(db_session, ago(2), 6.5, topic="Remote work")
    writing(db_session, ago(6), 5.5, task_type="TECH_STANDUP")
    writing(db_session, ago(10), 6.0)
    speaking(db_session, ago(3), 7.0)
    speaking(db_session, ago(4), 6.0)

    recent = collect_stats(db_session, me(db_session), TODAY).recent
    assert [(r.kind, r.title, r.scale, r.score) for r in recent] == [
        ("INTERVIEW", "Tech Interview", "POINTS", 84.0),
        ("WRITING", "IELTS Task 2", "BAND", 6.5),
        ("SPEAKING", "Speaking", "BAND", 7.0),
        ("SPEAKING", "Speaking", "BAND", 6.0),
        ("INTERVIEW", "Tech Interview", "POINTS", 62.0),
        ("WRITING", "Tech Standup", "BAND", 5.5),
    ]
    assert recent[0].topic == "R" * 79 + "…"
    assert recent[1].topic == "Remote work"
    assert recent[0].created_at == ago(1, hour=9)


def test_only_this_profiles_completed_tech_interviews_count(db_session):
    other = other_profile(db_session)
    interview(db_session, ago(1), 50, status="IN_PROGRESS")
    interview(db_session, ago(1), 50, kind="ENGLISH_SPEAKING")
    interview(db_session, ago(1), None)
    interview(db_session, ago(1), 50, user=other)
    writing(db_session, ago(1), 5.0, user=other)
    speaking(db_session, ago(1), 5.0, user=other)

    stats = collect_stats(db_session, me(db_session), TODAY)
    assert stats.sessions.total == 0
    assert stats.tech_score.count == 0
    assert stats.english_band.sample_size == 0
    assert stats.radar.current == [None] * 5
    assert stats.weekly.tech == [None] * 8 and stats.weekly.english == [None] * 8
    assert stats.recent == []


def test_weekly_skips_a_week_whose_writing_bands_are_all_null(db_session):
    undated_band = writing(db_session, datetime(2026, 11, 30, 9, 0), 6.0)
    db_session.execute(update(WritingSubmission).where(WritingSubmission.id == undated_band.id).values(overall_band=None))
    db_session.commit()

    stats = collect_stats(db_session, me(db_session), TODAY)
    assert stats.weekly.english == [None] * 8
