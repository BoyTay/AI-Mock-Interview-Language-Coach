import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.ai_errors import AiError, AiNotConfigured, AiRejectedInput

logger = logging.getLogger("app.errors")


class AppError(Exception):
    """Raise from services/routes to return a standard error body."""

    def __init__(self, status_code: int, code: str, message: str, headers: dict[str, str] | None = None):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.headers = headers
        super().__init__(message)


def error_response(
    status_code: int,
    code: str,
    message: str,
    details: list | None = None,
    headers: dict[str, str] | None = None,
    extra: dict | None = None,
) -> JSONResponse:
    body: dict = {"code": code, "message": message}
    if details is not None:
        body["details"] = details
    if extra:
        body.update(extra)
    return JSONResponse(status_code=status_code, content={"error": body}, headers=headers)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError):
        return error_response(exc.status_code, exc.code, exc.message, headers=exc.headers)

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(_: Request, exc: StarletteHTTPException):
        try:
            code = HTTPStatus(exc.status_code).name  # e.g. NOT_FOUND
        except ValueError:
            code = "HTTP_ERROR"
        return error_response(exc.status_code, code, str(exc.detail))

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError):
        details = [
            {"field": ".".join(str(p) for p in err["loc"]), "message": err["msg"]}
            for err in exc.errors()
        ]
        return error_response(422, "VALIDATION_ERROR", "Request validation failed", details)

    @app.exception_handler(AiError)
    async def handle_ai_error(_: Request, exc: AiError):
        # A misconfigured key or a refused request needs a person to look; the rest is Gemini having a moment.
        level = logging.ERROR if isinstance(exc, (AiNotConfigured, AiRejectedInput)) else logging.WARNING
        logger.log(level, "ai_error", extra={"error_kind": type(exc).__name__, "code": exc.code,
                                             "retry_after_s": exc.retry_after})
        extra = dict(exc.body_extra)
        headers = None
        if exc.retry_after:
            extra["retry_after_seconds"] = exc.retry_after
            headers = {"Retry-After": str(exc.retry_after)}
        return error_response(exc.status_code, exc.code, exc.message, headers=headers, extra=extra)

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_: Request, exc: Exception):
        # Never leak internals to the client; the traceback goes to the log.
        logger.exception("Unhandled error", exc_info=exc)
        return error_response(500, "INTERNAL_ERROR", "Internal server error")
