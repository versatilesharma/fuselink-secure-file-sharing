"""POST /api/files/{file_id}/complete - check the upload and start the timer."""

import time

from common import (
    ApiError,
    add_to_stats,
    api_handler,
    file_id_from,
    get_item,
    part_sizes,
    require_owner,
    stored_parts,
    table,
)


@api_handler
def handler(event):
    file_id = file_id_from(event)
    item = get_item(file_id)
    require_owner(event, item)

    if [size for _, size in stored_parts(file_id)] != part_sizes(item["size"]):
        raise ApiError(409, "not_uploaded", "The file has not fully arrived yet.")

    # A time capsule starts to burn when it opens, not when it is sent.
    opens_at = int(item["opens_at"])
    expires_at = max(int(time.time()), opens_at) + int(item["lifetime"])
    try:
        # The condition makes sure the timer can only be started once.
        table.update_item(
            Key={"file_id": file_id},
            UpdateExpression="SET #state = :ready, expires_at = :expires",
            ConditionExpression="#state = :pending",
            ExpressionAttributeNames={"#state": "state"},
            ExpressionAttributeValues={
                ":ready": "ready",
                ":pending": "pending",
                ":expires": expires_at,
            },
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        raise ApiError(409, "already_done", "This upload is already complete.") from None

    add_to_stats(uploads=1, bytes=int(item["size"]))
    return {"file_id": file_id, "expires_at": expires_at, "opens_at": opens_at}
