"""A scripted stand-in for genai.Client, and Gemini errors shaped like the real API's."""

from google.genai import errors as genai_errors


class FakeModels:
    """Each call pops the next scripted item: an exception is raised, anything else returned."""

    def __init__(self, script):
        self.script = list(script)
        self.calls = []

    def _next(self, kind, kwargs):
        self.calls.append((kind, kwargs))
        item = self.script.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item

    def generate_content(self, **kwargs):
        return self._next("generate", kwargs)

    def embed_content(self, **kwargs):
        return self._next("embed", kwargs)


class FakeClient:
    def __init__(self, script):
        self.models = FakeModels(script)


def quota_error(retry_delay: str | None = None, quota_id: str | None = None) -> genai_errors.ClientError:
    details = []
    if quota_id is not None:
        details.append(
            {
                "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                "violations": [{"quotaMetric": "generativelanguage.googleapis.com/x", "quotaId": quota_id}],
            }
        )
    if retry_delay is not None:
        details.append({"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": retry_delay})
    error = {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "You exceeded your current quota."}
    if details:
        error["details"] = details
    return genai_errors.ClientError(429, {"error": error})


def server_error(code: int = 503) -> genai_errors.ServerError:
    return genai_errors.ServerError(
        code, {"error": {"code": code, "status": "UNAVAILABLE", "message": "The model is overloaded."}}
    )


def client_error(code: int, status: str, reason: str | None = None) -> genai_errors.ClientError:
    error = {"code": code, "status": status, "message": "Request rejected."}
    if reason is not None:
        error["details"] = [{"@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": reason}]
    return genai_errors.ClientError(code, {"error": error})


PER_MINUTE = "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"
PER_DAY = "GenerateRequestsPerDayPerProjectPerModel-FreeTier"
