"""Puts the backend on sys.path so the fake's tests can drive it through the app's real gateway and schemas."""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
for candidate in (HERE.parent.parent / "backend", Path("/app")):
    if (candidate / "app").is_dir() and str(candidate) not in sys.path:
        sys.path.insert(0, str(candidate))
        break
sys.path.insert(0, str(HERE))
