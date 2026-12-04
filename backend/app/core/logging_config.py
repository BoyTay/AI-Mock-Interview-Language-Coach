"""One JSON line per log record from the `app.*` loggers, with API keys scrubbed.

    logger.info("gemini_call", extra={"operation": "writing_eval", "attempt": 1})

prints {"ts": "...Z", "level": "INFO", "logger": "...", "event": "gemini_call", "operation": "writing_eval", ...}.
The message is the event name; put details in `extra`, never user text (essays, answers, transcripts, prompts).
"""

import json
import logging
import re
import sys
from datetime import UTC, datetime

# A Google API key; scrubbed from every line as a last line of defence.
_API_KEY = re.compile(r"AIza[0-9A-Za-z_-]{35}")

# Attributes every LogRecord has; anything else on a record came from `extra=`.
_STANDARD_ATTRS = set(vars(logging.LogRecord("", 0, "", 0, "", None, None))) | {"message", "asctime", "taskName"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry: dict = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat().replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "event": record.getMessage(),
        }
        for key, value in vars(record).items():
            if key not in _STANDARD_ATTRS and not key.startswith("_"):
                entry[key] = value
        if record.exc_info:
            entry["exc"] = self.formatException(record.exc_info)
        elif record.exc_text:
            entry["exc"] = record.exc_text  # already rendered (and scrubbed) by RedactSecretsFilter
        return json.dumps(entry, ensure_ascii=False, default=str)


class RedactSecretsFilter(logging.Filter):
    """Masks API keys in the message, its arguments and any traceback before the record is formatted."""

    def filter(self, record: logging.LogRecord) -> bool:
        message = record.getMessage()
        if record.exc_info:
            # Render the traceback now so the key can be removed from it, then drop the raw exception.
            record.exc_text = logging.Formatter().formatException(record.exc_info)
            record.exc_info = None
        record.msg = _API_KEY.sub("[REDACTED]", message)
        record.args = None
        if record.exc_text:
            record.exc_text = _API_KEY.sub("[REDACTED]", record.exc_text)
        return True


def build_handler() -> logging.Handler:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(RedactSecretsFilter())
    return handler


def configure_logging(level: str) -> None:
    """Send `app.*` records to stdout as JSON. Safe to call again: it replaces, never adds, the handler."""
    logger = logging.getLogger("app")
    logger.handlers = [build_handler()]
    logger.setLevel(level.upper())
