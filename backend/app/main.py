from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import health
from app.api.router import api_router
from app.core.config import get_settings
from app.core.errors import register_error_handlers
from app.core.logging_config import configure_logging

configure_logging(get_settings().log_level)

app = FastAPI(title="DevCoach AI")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
    # The frontend reads Retry-After to count down before the user tries again.
    expose_headers=["Retry-After"],
)
register_error_handlers(app)
app.include_router(health.router)
app.include_router(api_router)
