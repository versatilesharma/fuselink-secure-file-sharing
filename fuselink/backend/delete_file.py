"""DELETE /api/files/{file_id} - let the sender remove a file early."""

from common import api_handler, file_id_from, get_item, require_owner
from destruction import destroy


@api_handler
def handler(event):
    file_id = file_id_from(event)
    item = get_item(file_id)
    require_owner(event, item)
    blown_out = (event.get("headers") or {}).get("x-reason") == "blown"
    destroy(item, "blown" if blown_out else "deleted")
    return {"deleted": file_id}
