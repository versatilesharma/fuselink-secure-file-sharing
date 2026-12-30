"""POST /api/files - reserve a link and return a temporary upload URL."""

import secrets
import time

from common import (
    BUCKET_NAME,
    DESIGNS,
    MAX_FILE_SIZE,
    MAX_LIFETIME,
    MAX_NAME_LENGTH,
    MAX_NOTE_LENGTH,
    MAX_SEAL,
    MIN_LIFETIME,
    MIN_SEAL,
    ApiError,
    api_handler,
    hash_password,
    hash_token,
    json_response,
    object_key,
    part_sizes,
    read_int,
    read_json,
    read_secret,
    s3,
    table,
    upload_window,
)


@api_handler
def handler(event):
    data = read_json(event)
    name = read_secret(data, "name", MAX_NAME_LENGTH, required=True)
    size = read_int(data, "size", 1, MAX_FILE_SIZE)
    lifetime = read_int(data, "expires_in", MIN_LIFETIME, MAX_LIFETIME)
    max_downloads = 0  # 0 means unlimited
    if data.get("max_downloads"):
        max_downloads = read_int(data, "max_downloads", 1, 1000)

    opens_in = 0  # 0 means the file can be opened right away
    if data.get("opens_in"):
        opens_in = read_int(data, "opens_in", MIN_SEAL, MAX_SEAL)

    note = read_secret(data, "note", MAX_NOTE_LENGTH)
    design = data.get("design", "classic")
    if design not in DESIGNS:
        raise ApiError(400, "bad_input", "Choose one of the matchbox designs.")

    password = data.get("password") or ""
    if not isinstance(password, str) or len(password) > 128:
        raise ApiError(400, "bad_input", "Use a password of up to 128 characters.")

    file_id = secrets.token_urlsafe(9)  # 12 random characters
    owner_token = secrets.token_urlsafe(24)
    now = int(time.time())

    item = {
        "file_id": file_id,
        "name": name,
        "size": size,
        "state": "pending",
        "lifetime": lifetime,
        "opens_at": now + opens_in if opens_in else 0,
        "created_at": now,
        # An upload that is never finished is cleaned up after this time.
        "expires_at": now + upload_window(size),
        "downloads": 0,
        "max_downloads": max_downloads,
        "failed_attempts": 0,
        "reaction_count": 0,
        "note": note,
        "design": design,
        "owner_hash": hash_token(owner_token),
    }
    if password:
        item["password_hash"] = hash_password(password)
    table.put_item(Item=item)

    # The browser sends each part straight to S3 with its own signed form.
    # S3 itself enforces the exact size written into the signature.
    uploads = [
        s3.generate_presigned_post(
            Bucket=BUCKET_NAME,
            Key=object_key(file_id, number),
            Conditions=[["content-length-range", part_size, part_size]],
            ExpiresIn=upload_window(size),
        )
        for number, part_size in enumerate(part_sizes(size))
    ]
    return json_response(
        201,
        {
            "file_id": file_id,
            "owner_token": owner_token,
            "uploads": uploads,
            "part_size": part_sizes(size)[0],
        },
    )
