"""Scheduled job - permanently delete every expired file.

EventBridge runs this every 5 minutes in AWS. run_local.py runs it every
few seconds on a laptop.
"""

import time

from boto3.dynamodb.conditions import Attr
from common import logger, table
from destruction import destroy


def finished_items(now):
    """Yield expired files and old certificates, following result pages."""
    options = {
        "FilterExpression": Attr("expires_at").lte(now) | Attr("remove_at").lte(now)
    }
    while True:
        page = table.scan(**options)
        yield from page["Items"]
        if "LastEvaluatedKey" not in page:
            return
        options["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def handler(event=None, context=None):
    deleted = 0
    for item in finished_items(int(time.time())):
        if "remove_at" in item:
            table.delete_item(Key={"file_id": item["file_id"]})
            continue
        try:
            destroy(item, "expired")
            deleted += 1
        except Exception:
            # One problem must not stop the rest. The next run tries again.
            logger.exception("Could not destroy %s", item["file_id"])
    if deleted:
        logger.info("Cleanup destroyed %d expired file(s)", deleted)
    return {"deleted": deleted}
