"""GET /api/files/{file_id}/certificate - give the sender their certificate."""

import json

from common import ApiError, api_handler, file_id_from, require_owner, table


@api_handler
def handler(event):
    file_id = file_id_from(event)
    item = table.get_item(Key={"file_id": f"cert#{file_id}"}).get("Item")
    if not item:
        raise ApiError(404, "not_ready", "The file has not been destroyed yet.")
    require_owner(event, item)
    return {"certificate": item["certificate"], "steps": json.loads(item["steps"])}
