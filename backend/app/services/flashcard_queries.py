from datetime import date

from sqlalchemy import or_

from app.models import MistakeCard


def is_due(today: date):
    """A card is due on or after its review date. A NULL date only comes from hand-edited rows: treat it as due."""
    return or_(MistakeCard.next_review_date <= today, MistakeCard.next_review_date.is_(None))
