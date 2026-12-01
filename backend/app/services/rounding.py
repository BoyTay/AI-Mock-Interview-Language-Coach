import math


def round_half_up(value: float, digits: int = 0) -> float:
    # Python's round() sends 72.5 to 72; a score of 72.5 should read 73.
    factor = 10**digits
    return math.floor(value * factor + 0.5) / factor
