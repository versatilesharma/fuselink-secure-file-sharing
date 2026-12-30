"""GET /api/stats - totals and daily activity for the dashboard."""

from common import CHART_DAYS, STATS_KEY, TABLE_NAME, api_handler, day_key, table


@api_handler
def handler(event):
    day_keys = [day_key(days_ago) for days_ago in range(CHART_DAYS - 1, -1, -1)]
    # One request reads the totals and every day. Missing days are skipped.
    response = table.meta.client.batch_get_item(
        RequestItems={
            TABLE_NAME: {"Keys": [{"file_id": key} for key in [STATS_KEY, *day_keys]]}
        }
    )
    records = {r["file_id"]: r for r in response["Responses"].get(TABLE_NAME, [])}
    total = records.get(STATS_KEY, {})
    uploads = total.get("uploads", 0)
    removed = total.get("removed", 0)
    return {
        "uploads": uploads,
        "downloads": total.get("downloads", 0),
        "bytes": total.get("bytes", 0),
        "removed": removed,
        "active": uploads - removed,
        "days": [
            {
                "date": key.split("#")[1],
                "uploads": records.get(key, {}).get("uploads", 0),
                "downloads": records.get(key, {}).get("downloads", 0),
            }
            for key in day_keys
        ],
    }
