"""The dashboard's week grouping on real Postgres (`date_trunc`), which SQLite cannot run.

Set TEST_DATABASE_URL to a dev database, e.g. postgresql+psycopg://devcoach:...@localhost:5434/devcoach_db.
Nothing is written: the queries select literals.
"""
import os
from datetime import date, datetime

import pytest
from sqlalchemy import create_engine

from tests.test_sql_week_start import WEEK, week_starts

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not set")


def test_week_start_returns_monday_for_every_weekday():
    engine = create_engine(TEST_DATABASE_URL)
    try:
        assert week_starts(engine, WEEK) == [date(2026, 11, 23)] * len(WEEK)
        assert week_starts(engine, [datetime(2026, 11, 30)]) == [date(2026, 11, 30)]
    finally:
        engine.dispose()
