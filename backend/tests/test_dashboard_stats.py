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
    ]
    broken_english = [("WRITING", {}), ("SPEAKING", {"fluency": "x"}), ("WRITING", None)]
    assert radar_values(malformed + [VALID_REPORT], broken_english + [WRITING, SPEAKING]) == radar_values(
        [VALID_REPORT], [WRITING, SPEAKING]
    )


def test_fill_weeks_places_rows_and_leaves_gaps_none():
    first = date(2026, 10, 12)
    rows = [(date(2026, 10, 12), 58.04), (date(2026, 11, 30), 81.06), (date(2026, 10, 5), 99.0)]
    assert fill_weeks(rows, first) == [58.0, None, None, None, None, None, None, 81.1]
