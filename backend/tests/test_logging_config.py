import io
import json
import logging

from app.core.logging_config import JsonFormatter, RedactSecretsFilter, configure_logging

FAKE_KEY = "AIza" + "x" * 35


def _capture_logger(name: str) -> tuple[logging.Logger, io.StringIO]:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter())
    handler.addFilter(RedactSecretsFilter())
    logger = logging.getLogger(name)
    logger.handlers = [handler]
    logger.setLevel(logging.INFO)
    logger.propagate = False
    return logger, stream


def test_record_is_one_json_line():
    logger, stream = _capture_logger("app.test_json_line")

    logger.info("gemini_call", extra={"operation": "writing_eval", "attempt": 1})

    lines = stream.getvalue().splitlines()
    assert len(lines) == 1
    record = json.loads(lines[0])
    assert record["event"] == "gemini_call"
    assert record["level"] == "INFO"
    assert record["logger"] == "app.test_json_line"
    assert record["operation"] == "writing_eval"
    assert record["attempt"] == 1
    assert record["ts"].endswith(("Z", "+00:00"))


def test_api_key_redacted_in_message_and_traceback():
    logger, stream = _capture_logger("app.test_redact")

    logger.warning("key %s", FAKE_KEY)
    try:
        raise RuntimeError(f"failed with {FAKE_KEY}")
    except RuntimeError:
        logger.exception("unhandled")

    out = stream.getvalue()
    assert FAKE_KEY not in out
    assert out.count("[REDACTED]") >= 2
    for line in out.splitlines():
        json.loads(line)


def test_configure_logging_is_idempotent():
    configure_logging("INFO")
    configure_logging("DEBUG")

    app_logger = logging.getLogger("app")
    assert len(app_logger.handlers) == 1
    assert app_logger.level == logging.DEBUG
    configure_logging("INFO")
