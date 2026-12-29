"""POST /api/files/{file_id}/complete - check the upload and start the timer."""

import time

from botocore.exceptions import ClientError
from common import (
    BUCKET_NAME,
    ApiError,
    add_to_stats,
    api_handler,
    file_id_from,
    get_item,
    object_key,
    require_owner,
    s3,
    table,
)


@api_handler
def handler(event):
    file_id = file_id_from(event)
    item = get_item(file_id)
    require_owner(event, item)

    try:
        stored = s3.head_object(Bucket=BUCKET_NAME, Key=object_key(file_id))
    except ClientError as error:
        if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
            raise
        raise ApiError(409, "not_uploaded", "The file has not arrived yet.") from None

    # A time capsule starts to burn when it opens, not when it is sent.
    opens_at = int(item["opens_at"])
    expires_at = max(int(time.time()), opens_at) + int(item["lifetime"])
    try:
        # The condition makes sure the timer can only be started once.
        table.update_item(
            Key={"file_id": file_id},
            UpdateExpression="SET #state = :ready, expires_at = :expires, #size = :size",
            ConditionExpression="#state = :pending",
            ExpressionAttributeNames={"#state": "state", "#size": "size"},
            ExpressionAttributeValues={
                ":ready": "ready",
                ":pending": "pending",
                ":expires": expires_at,
                ":size": stored["ContentLength"],
            },
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        raise ApiError(409, "already_done", "This upload is already complete.") from None

    add_to_stats(uploads=1, bytes=stored["ContentLength"])
    return {"file_id": file_id, "expires_at": expires_at, "opens_at": opens_at}
