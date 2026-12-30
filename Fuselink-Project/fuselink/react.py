"""POST /api/files/{file_id}/react - the receiver sends an emoji back."""

import time

from common import (
    REACTIONS,
    ApiError,
    api_handler,
    file_id_from,
    get_active_file,
    read_json,
    table,
)


@api_handler
def handler(event):
    file_id = file_id_from(event)
    get_active_file(file_id)
    reaction = read_json(event).get("reaction")
    if reaction not in REACTIONS:
        raise ApiError(400, "bad_input", "Choose one of the reactions.")

    try:
        # One reaction per download, checked and counted in one atomic step.
        table.update_item(
            Key={"file_id": file_id},
            UpdateExpression="ADD reaction_count :one, #reaction :one",
            ConditionExpression="reaction_count < downloads AND expires_at > :now",
            ExpressionAttributeNames={"#reaction": f"reaction_{reaction}"},
            ExpressionAttributeValues={":one": 1, ":now": int(time.time())},
        )
    except table.meta.client.exceptions.ConditionalCheckFailedException:
        raise ApiError(
            409, "download_first", "Download the file to send a reaction."
        ) from None
    return {"reaction": reaction}
