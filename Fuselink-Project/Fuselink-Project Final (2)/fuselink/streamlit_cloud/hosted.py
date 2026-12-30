"""Runs the Fuselink backend inside a Streamlit server.

A hosted app has one public address, so the browser cannot reach a separate
storage server. Here the Lambda functions run in this process, Moto imitates
AWS in memory, and files travel through one-time /site/storage/ addresses that
take the place of S3's signed URLs.

Streamlit Community Cloud removes custom headers and blanks out refusals such as
"403". So the website sends every API request inside a normal POST to /site/call,
and gets the real status back inside a normal reply.
"""

import base64
import json
import re
import secrets
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import local_aws  # noqa: E402

local_aws.configure(
    TRANSPORT="wrapped",
    MAX_FILE_MB="100",  # a free server has little memory
)

from moto import mock_aws  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402
from starlette.responses import JSONResponse, Response  # noqa: E402
from starlette.routing import Route  # noqa: E402

mock_aws().start()
local_aws.create_resources()

import common  # noqa: E402
import website  # noqa: E402

threading.Thread(target=local_aws.run_cleanup_forever, daemon=True).start()

PREFIX = "/site"
one_at_a_time = threading.Lock()  # Moto is not built for parallel requests
tokens = {}  # token -> (method, key in storage, expiry time)


def storage_url(method, key, lifetime):
    """Like a presigned URL: random, short-lived and for one part only."""
    now = time.time()
    for token, (_, _, expires) in list(tokens.items()):
        if expires < now:
            tokens.pop(token, None)
    token = secrets.token_urlsafe(24)
    tokens[token] = (method, key, now + lifetime)
    return f"storage/{token}"


async def storage(request):
    token = request.path_params["token"]
    method, key, expires = tokens.get(token, ("", "", 0))
    if method != request.method or expires < time.time():
        return JSONResponse({"message": "This address has expired."}, 403)
    location = {"Bucket": common.BUCKET_NAME, "Key": key}

    if method == "GET":
        def read():
            with one_at_a_time:
                return common.s3.get_object(**location)["Body"].read()

        try:
            content = await run_in_threadpool(read)
        except common.s3.exceptions.NoSuchKey:
            return JSONResponse({"message": "The file is gone."}, 404)
        return Response(
            content,
            media_type="application/octet-stream",
            headers={"Content-Disposition": "attachment", "Cache-Control": "no-store"},
        )

    # The form around the part adds a little, so allow 10 KB extra here.
    if int(request.headers.get("content-length") or 0) > common.PART_SIZE + 10240:
        return JSONResponse({"message": "The part is too large."}, 413)
    async with request.form(max_files=1, max_fields=5) as form:
        upload = form.get("file")
        if not hasattr(upload, "file") or not 0 < upload.size <= common.PART_SIZE:
            return JSONResponse({"message": "Send one part within the limit."}, 400)

        def write():
            with one_at_a_time:
                common.s3.put_object(Body=upload.file, **location)

        await run_in_threadpool(write)
    tokens.pop(token, None)  # after success, so a failed part can be sent again
    return Response(status_code=204)


def with_storage_urls(module, status, data, file_id):
    """Swap S3's signed addresses for addresses on this server."""
    if module == "create_upload" and status == 201:
        lifetime = common.UPLOAD_WINDOW + 120 * len(data["uploads"])
        data["uploads"] = [
            {
                "url": storage_url(
                    "POST", common.object_key(data["file_id"], number), lifetime
                ),
                "fields": {},
            }
            for number in range(len(data["uploads"]))
        ]
    elif module == "download" and status == 200:
        lifetime = common.DOWNLOAD_URL_LIFETIME * len(data["urls"])
        data["urls"] = [
            storage_url("GET", common.object_key(file_id, number), lifetime)
            for number in range(len(data["urls"]))
        ]
    return data


# (method, address pattern, module, handler) for each function in the API
API = [
    (
        method,
        re.compile(path.replace("{file_id}", "(?P<file_id>[^/]+)")),
        module,
        local_aws.load_handler(module),
    )
    for method, path, module in local_aws.ROUTES
]
ALLOWED_HEADERS = {"x-owner-token", "x-reason", "x-xray"}


def handle_call(message):
    """Run the function that a wrapped request asks for."""
    path = str(message.get("path", ""))
    sent = message.get("headers")
    headers = {
        name.lower(): value
        for name, value in (sent if isinstance(sent, dict) else {}).items()
        if name.lower() in ALLOWED_HEADERS and isinstance(value, str)
    }
    for method, pattern, module, handler in API:
        match = pattern.fullmatch(path)
        if not match or method != message.get("method"):
            continue
        event = local_aws.make_event(
            path, headers, json.dumps(message.get("body") or {}), match.groupdict()
        )
        with one_at_a_time:
            result = handler(event, None)
        status = result["statusCode"]
        trace = result["headers"].get("X-Fuselink-Trace")
        data = json.loads(result["body"])
        return {
            "status": status,
            "data": with_storage_urls(module, status, data, match.groupdict().get("file_id")),
            "trace": json.loads(trace) if trace else None,
        }
    return {"status": 404, "data": {"message": "Unknown address."}, "trace": None}


async def call(request):
    try:
        message = json.loads(await request.body())
    except ValueError:
        message = None
    if not isinstance(message, dict):
        return JSONResponse({"message": "Send a JSON object."}, 400)
    return JSONResponse(
        await run_in_threadpool(handle_call, message),
        headers={"Cache-Control": "no-store"},
    )


async def website_page(request):
    path = "/" + request.path_params.get("page", "")
    result = website.handler(local_aws.make_event(path, {}))
    content = result["body"]
    if result.get("isBase64Encoded"):
        content = base64.b64decode(content)
    return Response(content, result["statusCode"], result["headers"])


ROUTES = [
    Route(f"{PREFIX}/storage/{{token}}", storage, methods=["GET", "POST"]),
    Route(f"{PREFIX}/call", call, methods=["POST"]),
    Route(f"{PREFIX}/", website_page),
    Route(f"{PREFIX}/{{page:path}}", website_page),
]
