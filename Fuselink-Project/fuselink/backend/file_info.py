"""GET /api/files/{file_id} - public details shown on the download page."""

import time

from common import REACTIONS, api_handler, file_id_from, get_active_file, is_sealed


@api_handler
def handler(event):
    item = get_active_file(file_id_from(event))
    if is_sealed(item):
        # A sealed capsule gives nothing away, not even the size.
        return {
            "sealed": True,
            "opens_at": item["opens_at"],
            "lifetime": item["lifetime"],
            "design": item["design"],
            "now": int(time.time()),
        }
    has_password = "password_hash" in item
    note = item.get("note", "")
    return {
        "file_id": item["file_id"],
        "name": item["name"],
        "size": item["size"],
        "lifetime": item["lifetime"],
        "expires_at": item["expires_at"],
        "downloads": item["downloads"],
        "max_downloads": item["max_downloads"],
        "has_password": has_password,
        "design": item.get("design", "classic"),
        # A protected file keeps its message secret until the password is given.
        "note": "" if has_password else note,
        "has_note": bool(note),
        "reactions": {
            name: item[f"reaction_{name}"]
            for name in REACTIONS
            if item.get(f"reaction_{name}")
        },
    }
