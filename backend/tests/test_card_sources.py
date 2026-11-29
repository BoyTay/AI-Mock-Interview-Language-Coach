from datetime import datetime

import pytest

from app.services.card_sources import SourceKind, build_label

OCT_18 = datetime(2026, 10, 18, 23, 59)


@pytest.mark.parametrize(
    "kind,kwargs,expected",
    [
        (SourceKind.WRITING, {"task_type": "IELTS_TASK2"}, "IELTS Task 2 · Oct 18"),
        (SourceKind.WRITING, {"task_type": "TECH_STANDUP"}, "Tech Standup · Oct 18"),
        (SourceKind.WRITING, {"task_type": "TECH_DOCUMENTATION"}, "Tech Documentation · Oct 18"),
        (SourceKind.SPEAKING, {}, "Speaking · Oct 18"),
        (SourceKind.INTERVIEW, {"question": 3}, "Mock Interview · Oct 18 · Q3"),
    ],
)
def test_labels(kind, kwargs, expected):
    assert build_label(kind, OCT_18, **kwargs) == expected


def test_day_has_no_leading_zero():
    assert build_label(SourceKind.SPEAKING, datetime(2026, 11, 2)) == "Speaking · Nov 2"


def test_every_month_is_english():
    months = [build_label(SourceKind.SPEAKING, datetime(2026, m, 1)).split(" · ")[1] for m in range(1, 13)]
    assert months == [f"{m} 1" for m in "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()]


def test_label_without_a_date():
    assert build_label(SourceKind.SPEAKING, None) == "Speaking"
    assert build_label(SourceKind.INTERVIEW, None, question=3) == "Mock Interview · Q3"
    assert build_label(SourceKind.WRITING, None, task_type="IELTS_TASK2") == "IELTS Task 2"
