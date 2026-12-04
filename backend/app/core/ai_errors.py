"""Errors from calling the AI, each mapped to one HTTP status and error code.

The `message` is English, for readers of the API at /docs; the frontend shows its own Vietnamese text by `code`.
"""


class AiError(Exception):
    status_code: int = 500
    code: str = "AI_ERROR"
    message: str = "The AI service failed."

    def __init__(self, retry_after: int | None = None, body_extra: dict | None = None):
        self.retry_after = retry_after
        self.body_extra = body_extra or {}
        super().__init__(self.message)


class AiBusy(AiError):
    """Gemini's short-term rate limit (per minute) is still in force after the gateway's retries."""

    status_code = 429
    code = "AI_BUSY"
    message = "The AI service is busy. Try again shortly."

    def __init__(self, retry_after: int):
        super().__init__(retry_after)


class AiQuotaExhausted(AiError):
    """Gemini's daily quota is used up; it resets at midnight Pacific time."""

    status_code = 429
    code = "AI_QUOTA_EXHAUSTED"
    message = "The daily AI quota is used up. Try again after it resets."

    def __init__(self, retry_after: int):
        super().__init__(retry_after)


class AiUnavailable(AiError):
    status_code = 503
    code = "AI_UNAVAILABLE"
    message = "The AI service is temporarily unavailable. Try again shortly."


class AiTimeout(AiError):
    status_code = 504
    code = "AI_TIMEOUT"
    message = "The AI service took too long to answer."


class AiNotConfigured(AiError):
    """The API key is missing, invalid or not allowed to use the model."""

    status_code = 503
    code = "AI_NOT_CONFIGURED"
    message = "The AI service is not configured correctly on the server."


class AiRejectedInput(AiError):
    """Gemini refused the request itself (400 other than a bad key, 404 such as an unknown model)."""

    status_code = 502
    code = "AI_REQUEST_REJECTED"
    message = "The AI service rejected the request."

    def __init__(self, http_status: int):
        self.http_status = http_status
        super().__init__()


class UserRateLimited(AiError):
    """This user sent more AI requests than the app allows per minute or per day."""

    status_code = 429

    def __init__(self, retry_after: int, window: str, limit: int):
        self.window = window
        self.limit = limit
        self.code = "RATE_LIMITED" if window == "minute" else "DAILY_LIMIT_REACHED"
        self.message = (
            f"Too many AI requests: at most {limit} per minute."
            if window == "minute"
            else f"Daily AI limit reached: at most {limit} per 24 hours."
        )
        super().__init__(retry_after, {"limit": limit})
