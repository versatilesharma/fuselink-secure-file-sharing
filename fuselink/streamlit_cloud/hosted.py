"""Runs the Fuselink backend inside a Streamlit server.

A hosted app has one public address, so the browser cannot reach a separate
storage server. Here the Lambda functions run in this process, Moto imitates
AWS in memory, and files travel through one-time /site/storage/ addresses that
take the place of S3's signed URLs.
"""

import base64
import json
import secrets
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import local_aws  # noqa: E402

local_aws.configure(
    MAX_FILE_MB="20",  # a free server has little memory and disk space
    MOTO_S3_DEFAULT_KEY_BUFFER_SIZE=str(1024 * 1024),  # keep big files on disk
)

from moto import mock_aws  # noqa: E402
from starlette.concurrency import run_in_threadpool  # noqa: E402
from starlette.responses import JSONResponse, Response  # noqa: E402
from starlette.routing import Route  # noqa: E402

mock_aws().start()
local_aws.create_resources()

import common  # noqa: E402

threading.Thread(target=local_aws.run_cleanup_forever, daemon=True).start()

PREFIX = "/site"
TOKEN_LIFETIME = {"POST": common.UPLOAD_WINDOW, "GET": common.DOWNLOAD_URL_LIFETIME}
one_at_a_time = threading.Lock()  # Moto is not built for parallel requests
tokens = {}  # token -> (method, file_id, expiry time)


def storage_url(method, file_id):
    """Like a presigned URL: random, short-lived and good for one use."""
    now = time.time()
    for token, (_, _, expires) in list(tokens.items()):
        if expires < now:
            tokens.pop(token, None)
    token = secrets.token_urlsafe(24)
    tokens[token] = (method, file_id, now + TOKEN_LIFETIME[method])
    return f"storage/{token}"


async def storage(request):
    method, file_id, expires = tokens.pop(
        request.path_params["token"], ("", "", 0)
    )
    if method != request.method or expires < time.time():
        return JSONResponse({"message": "This address has expired."}, 403)
    key = {"Bucket": common.BUCKET_NAME, "Key": common.object_key(file_id)}

    if method == "GET":
        def read():
            with one_at_a_time:
                return common.s3.get_object(**key)["Body"].read()

        content = await run_in_threadpool(read)
        return Response(
            content,
            media_type="application/octet-stream",
            headers={"Content-Disposition": "attachment", "Cache-Control": "no-store"},
        )

    # The form around the file adds a little, so allow 10 KB extra here.
    if int(request.headers.get("content-length") or 0) > common.MAX_FILE_SIZE + 10240:
        return JSONResponse({"message": "The file is too large."}, 413)
    async with request.form(max_files=1, max_fields=5) as form:
        upload = form.get("file")
        if not hasattr(upload, "file") or not 0 < upload.size <= common.MAX_FILE_SIZE:
            return JSONResponse({"message": "Send one file within the limit."}, 400)

        def write():
            with one_at_a_time:
                common.s3.put_object(Body=upload.file, **key)

        await run_in_threadpool(write)
    return Response(status_code=204)


def connect(method, path, module):
    handler = local_aws.load_handler(module)

    async def endpoint(request):
        body = await request.body()
        site_path = "/" + request.url.path.split(PREFIX + "/", 1)[1]
        event = local_aws.make_event(
            site_path, request.headers, body.decode(errors="replace"), request.path_params
        )

        def run():
            with one_at_a_time:
                return handler(event, None)

        result = await run_in_threadpool(run)
        content = result["body"]
        if result.get("isBase64Encoded"):
            content = base64.b64decode(content)
        elif module == "create_upload" and result["statusCode"] == 201:
            data = json.loads(content)
            data["upload"] = {"url": storage_url("POST", data["file_id"]), "fields": {}}
            content = json.dumps(data)
        elif module == "download" and result["statusCode"] == 200:
            data = json.loads(content)
            data["url"] = storage_url("GET", request.path_params["file_id"])
            content = json.dumps(data)
        return Response(content, result["statusCode"], result["headers"])

    return Route(PREFIX + path, endpoint, methods=[method])


ROUTES = [
    Route(f"{PREFIX}/storage/{{token}}", storage, methods=["GET", "POST"]),
    *(connect(*route) for route in local_aws.ROUTES),
    connect("GET", "/", "website"),
    connect("GET", "/{page:path}", "website"),
]
