"""POST /api/files/{file_id}/download - check the rules, return a storage URL."""

import time

from common import (
    BUCKET_NAME,
    DOWNLOAD_URL_LIFETIME,
    MAX_PASSWORD_ATTEMPTS,
    ApiError,
    add_to_stats,
    api_handler,
    file_id_from,
    get_active_file,
    is_sealed,
    object_key,
    password_matches,
    read_json,
    s3,
    table,
)

LIMIT_REACHED = "This file has reached its download limit."


def check_password(item, password):
    if "password_hash" not in item:
        return
    if item["failed_attempts"] >= MAX_PASSWORD_ATTEMPTS:
        raise ApiError(
            429, "locked", "Too many wrong passwords. Ask the sender for a new link."
        )
    if not password or not isinstance(password, str):
        raise ApiError(401, "password_needed", "Enter the password to download.")
    if len(password) > 128 or not password_matches(password, item["password_hash"]):
        table.update_item(
            Key={"file_id": item["file_id"]},
            UpdateExpression="ADD failed_attempts :one",
            ExpressionAttributeValues={":one": 1},
        )
        raise ApiError(401, "wrong_password", "That password is not correct.")


@api_handler
def handler(event):
    file_id = file_id_from(event)
    item = get_active_file(file_id)
    if is_sealed(item):
        raise ApiError(425, "sealed", "This time capsule is still sealed.")
    if item["max_downloads"] and item["downloads"] >= item["max_downloads"]:
        raise ApiError(410, "limit_reached", LIMIT_REACHED)
    check_password(item, read_json(event).get("password"))

    now = int(time.time())
    try:
        # Check and count in one atomic step, so two people clicking at the
        # same moment cannot both take the last allowed download.
        table.update_item(
            Key={"file_id": file_id},
            UpdateExpression="ADD downloads :one",
            ConditionExpression=(
                "expires_at > :now AND (max_downloads = :zero OR downloads < max_downloads)"
            ),
            ExpressionAttributeValues={":one": 1, ":zero": 0, ":now": now},
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        raise ApiError(410, "limit_reached", LIMIT_REACHED) from None

    url = s3.generate_presigned_url(
        "get_object",
        Params={
            "Bucket": BUCKET_NAME,
            "Key": object_key(file_id),
            # Always save as a file. Never open uploaded content in the browser.
            "ResponseContentDisposition": "attachment",
            "ResponseContentType": "application/octet-stream",
        },
        # Never let the storage URL outlive the share link.
        ExpiresIn=max(1, min(DOWNLOAD_URL_LIFETIME, int(item["expires_at"]) - now)),
    )
    add_to_stats(downloads=1)
    return {"url": url, "note": item.get("note", "")}
