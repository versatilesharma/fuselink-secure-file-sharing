"""Shared helpers used by every Lambda function.

Contains the settings, the AWS clients, input validation, password hashing
and the small wrapper that turns Python results into HTTP responses.
"""

import base64
import functools
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import sys
import time
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone

if "TABLE_NAME" not in os.environ:
    sys.exit(
        "This file is one part of the project and can't run by itself.\n"
        "Open START_HERE.py in the main folder and run that instead."
    )

import boto3  # noqa: E402
from botocore.config import Config  # noqa: E402

logger = logging.getLogger("fuselink")
logger.setLevel(logging.INFO)

# ---------------------------------------------------------------- settings

TABLE_NAME = os.environ["TABLE_NAME"]
BUCKET_NAME = os.environ["BUCKET_NAME"]
REGION = os.environ.get("AWS_REGION", "ap-south-1")
# Set only by run_local.py, so the same code talks to the local simulator.
LOCAL_ENDPOINT = os.environ.get("AWS_ENDPOINT_URL")

MAX_FILE_MB = int(os.environ.get("MAX_FILE_MB", "1024"))
# Encrypting and bundling add a little, so allow 1 MB on top.
MAX_FILE_SIZE = (MAX_FILE_MB + 1) * 1024 * 1024
# A file is stored in parts, so nothing ever holds a big file in memory.
PART_SIZE = 16 * 1024 * 1024
MIN_LIFETIME = 60  # 1 minute (handy for a live demo)
MAX_LIFETIME = 7 * 24 * 3600  # 7 days
MIN_SEAL = 30  # a time capsule stays shut for 30 seconds...
MAX_SEAL = 30 * 24 * 3600  # ...to 30 days
UPLOAD_WINDOW = 15 * 60  # time to finish an upload, plus 2 minutes for each part
DOWNLOAD_URL_LIFETIME = 60  # seconds a storage link stays valid, for each part
MAX_PASSWORD_ATTEMPTS = 10
STATS_KEY = "stats#total"
MAX_NAME_LENGTH = 30000  # lengths of the encrypted text
MAX_NOTE_LENGTH = 1200
CHART_DAYS = 7
LOCAL_TIME = timezone(timedelta(hours=5, minutes=30))  # India, for the daily chart
DESIGNS = ("classic", "peacock", "rocket", "festival")
REACTIONS = ("fire", "love", "clap", "wow", "laugh", "thanks")

# ------------------------------------------------------------- AWS clients

s3 = boto3.client(
    "s3",
    region_name=REGION,
    config=Config(
        signature_version="s3v4",
        s3={"addressing_style": "path" if LOCAL_ENDPOINT else "virtual"},
    ),
)
table = boto3.resource("dynamodb", region_name=REGION).Table(TABLE_NAME)

# ------------------------------------------------- tracing for X-ray mode

# The steps of the request being handled. Each request has its own list.
_steps = ContextVar("steps", default=None)


def add_step(service, action, ms=0.0, ok=True):
    steps = _steps.get()
    if steps and (steps[-1]["service"], steps[-1]["action"]) == (service, action):
        # The same call for the next part of a file: one line with a count.
        steps[-1]["ms"] = round(steps[-1]["ms"] + ms, 1)
        steps[-1]["count"] += 1
    elif steps is not None and len(steps) < 40:
        steps.append(
            {"service": service, "action": action, "ms": round(ms, 1), "ok": ok, "count": 1}
        )


@contextmanager
def record_steps():
    """Collect every AWS call made inside a `with` block."""
    outer = _steps.get()
    steps = []
    reset = _steps.set(steps)
    try:
        yield steps
    finally:
        _steps.reset(reset)
        if outer is not None:
            outer.extend(steps)


def _before_call(context, **_):
    context["fuselink_start"] = time.perf_counter()


def _after_call(http_response, model, context, **_):
    started = context.get("fuselink_start", time.perf_counter())
    add_step(
        model.service_model.service_name,
        model.name,
        (time.perf_counter() - started) * 1000,
        http_response.status_code < 400,
    )


# Boto3 announces every call it makes, so nothing has to be timed by hand.
for _client in (s3, table.meta.client):
    _client.meta.events.register("before-call", _before_call)
    _client.meta.events.register("after-call", _after_call)

# ------------------------------------------------------- errors, responses


class ApiError(Exception):
    """An expected problem that should be explained to the user."""

    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def json_response(status, body):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
        # DynamoDB returns whole numbers as Decimal, so convert them with int.
        "body": json.dumps(body, default=int),
    }


def api_handler(func):
    """Decorator: turn return values and exceptions into HTTP responses."""

    @functools.wraps(func)
    def wrapper(event, context=None):
        started = time.perf_counter()
        with record_steps() as steps:
            response = respond(event)
        # Sent only when the browser asks. It holds names and times, no data.
        if (event.get("headers") or {}).get("x-xray") == "1":
            trace = {
                "function": func.__module__,
                "ms": round((time.perf_counter() - started) * 1000, 1),
                "steps": steps,
            }
            response["headers"]["X-Fuselink-Trace"] = json.dumps(trace)
        return response

    def respond(event):
        try:
            result = func(event)
            if isinstance(result, dict) and "statusCode" in result:
                return result
            return json_response(200, result)
        except ApiError as error:
            return json_response(
                error.status, {"error": error.code, "message": error.message}
            )
        except Exception:
            logger.exception("Unhandled error in %s", func.__module__)
            return json_response(
                500,
                {
                    "error": "server_error",
                    "message": "Something failed on the server. Try again in a moment.",
                },
            )

    return wrapper


# ------------------------------------------------------------ reading input


def read_json(event):
    raw = event.get("body") or "{}"
    try:
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw)
        data = json.loads(raw)
    except ValueError:
        raise ApiError(400, "bad_json", "The request is not valid JSON.") from None
    if not isinstance(data, dict):
        raise ApiError(400, "bad_json", "The request must be a JSON object.")
    return data


def read_int(data, name, minimum, maximum):
    value = data.get(name)
    # bool is a subclass of int in Python, so it is rejected explicitly.
    if isinstance(value, bool) or not isinstance(value, int):
        raise ApiError(400, "bad_input", f"{name} must be a whole number.")
    if not minimum <= value <= maximum:
        raise ApiError(
            400, "bad_input", f"{name} must be between {minimum} and {maximum}."
        )
    return value


def read_secret(data, name, maximum, required=False):
    """Read text that the browser has already encrypted.

    The server cannot read it. It only checks that the value looks like
    encrypted text (base64url) and is not too long.
    """
    value = data.get(name) or ""
    if not value and not required:
        return ""
    if (
        not isinstance(value, str)
        or len(value) > maximum
        or not re.fullmatch(r"[A-Za-z0-9_-]{39,}", value)
    ):
        raise ApiError(400, "bad_input", f"{name} must be encrypted text.")
    return value


def file_id_from(event):
    file_id = (event.get("pathParameters") or {}).get("file_id", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{12}", file_id):
        raise ApiError(404, "not_found", "No file exists at this link.")
    return file_id


# ------------------------------------------------------------ file records


def object_key(file_id, part):
    return f"files/{file_id}/{part:04d}"


def part_sizes(size):
    """Split a size into parts: 40 MB becomes 16 MB, 16 MB and 8 MB."""
    whole, rest = divmod(int(size), PART_SIZE)
    return [PART_SIZE] * whole + ([rest] if rest else [])


def upload_window(size):
    return UPLOAD_WINDOW + 120 * len(part_sizes(size))


def stored_parts(file_id):
    """List what is in storage for a file as (key, size), in order."""
    # At most 65 parts exist, so one page of results is always enough.
    page = s3.list_objects_v2(Bucket=BUCKET_NAME, Prefix=f"files/{file_id}/")
    return [(part["Key"], part["Size"]) for part in page.get("Contents", [])]


def get_item(file_id):
    item = table.get_item(Key={"file_id": file_id}, ConsistentRead=True).get("Item")
    if not item:
        raise ApiError(404, "not_found", "This link has expired or never existed.")
    return item


def get_active_file(file_id):
    """Return the record only if the file is uploaded and has not expired."""
    item = get_item(file_id)
    if item["state"] != "ready":
        raise ApiError(404, "not_found", "This file has not finished uploading.")
    # Checked on every request, so a link dies on time even if the
    # scheduled cleanup has not deleted the file yet.
    if time.time() >= item["expires_at"]:
        raise ApiError(410, "expired", "This link has expired.")
    return item


def day_key(days_ago=0):
    day = datetime.now(LOCAL_TIME).date() - timedelta(days=days_ago)
    return f"stats#{day.isoformat()}"


def add_numbers(key, changes):
    """Atomically add numbers to one statistics record."""
    table.update_item(
        Key={"file_id": key},
        UpdateExpression="ADD " + ", ".join(f"#{k} :{k}" for k in changes),
        ExpressionAttributeNames={f"#{k}": k for k in changes},
        ExpressionAttributeValues={f":{k}": v for k, v in changes.items()},
    )


def is_sealed(item):
    """True while a time capsule has not reached its opening time."""
    return time.time() < item.get("opens_at", 0)


def add_to_stats(**changes):
    """Update the running totals, and today's record for the chart."""
    add_numbers(STATS_KEY, changes)
    daily = {k: v for k, v in changes.items() if k in ("uploads", "downloads")}
    if daily:
        add_numbers(day_key(), daily)


# ---------------------------------------------------------------- security


def hash_password(password):
    """Return 'salt$hash'. The password itself is never stored."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=5)
    return f"{salt.hex()}${digest.hex()}"


def password_matches(password, stored):
    salt, expected = stored.split("$")
    digest = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=5
    )
    return hmac.compare_digest(digest.hex(), expected)


def hash_token(token):
    # Owner tokens are long random strings, so a fast hash is enough.
    return hashlib.sha256(token.encode()).hexdigest()


def require_owner(event, item):
    token = (event.get("headers") or {}).get("x-owner-token", "")
    if not hmac.compare_digest(hash_token(token), item["owner_hash"]):
        raise ApiError(403, "not_owner", "Only the sender can do this.")
