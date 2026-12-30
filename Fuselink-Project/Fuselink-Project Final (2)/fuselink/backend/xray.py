"""GET /api/files/{file_id}/xray - show the sender what the server stores."""

from botocore.exceptions import ClientError
from common import (
    BUCKET_NAME,
    api_handler,
    file_id_from,
    object_key,
    require_owner,
    s3,
    table,
)

HIDDEN = {"owner_hash", "password_hash"}
SAMPLE_BYTES = 96


@api_handler
def handler(event):
    file_id = file_id_from(event)
    item = table.get_item(Key={"file_id": file_id}).get("Item")
    if not item:
        return {"record": None, "sample": None}
    require_owner(event, item)

    if len(item["name"]) > 160:
        item["name"] = item["name"][:160] + "..."
    record = {k: v if k not in HIDDEN else "(hidden)" for k, v in item.items()}
    try:
        stored = s3.get_object(
            Bucket=BUCKET_NAME,
            Key=object_key(file_id, 0),
            Range=f"bytes=0-{SAMPLE_BYTES - 1}",
        )
        sample = stored["Body"].read(SAMPLE_BYTES).hex()
    except ClientError as error:
        if error.response["Error"]["Code"] not in ("NoSuchKey", "404"):
            raise
        sample = None
    return {"record": record, "sample": sample}
