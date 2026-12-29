"""Destroy a file and issue a signed certificate.

A certificate is a line of text: BASE64(details).BASE64(signature). It carries
its own facts, so it can be checked later without looking up the file.
"""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from botocore.exceptions import ClientError
from common import BUCKET_NAME, add_step, add_to_stats, object_key, record_steps, s3, table

SIGNING_KEY_ID = "secret#signing"
CERTIFICATE_DAYS = 30
# The facts are stored in this order, without their names, to keep the text
# short enough for a QR code that phones can scan.
FACTS = ("id", "fingerprint", "size", "sent", "destroyed", "reason", "downloads")
MISSING = ("404", "NoSuchKey", "NotFound")


# --------------------------------------------------------------- signature


def signing_key():
    """Return the secret key, creating it the first time it is needed."""
    if os.environ.get("SIGNING_KEY"):
        return os.environ["SIGNING_KEY"].encode()
    key = {"file_id": SIGNING_KEY_ID}
    item = table.get_item(Key=key, ConsistentRead=True).get("Item")
    if not item:
        try:
            table.put_item(
                Item={**key, "value": secrets.token_hex(32)},
                ConditionExpression="attribute_not_exists(file_id)",
            )
        except table.meta.client.exceptions.ConditionalCheckFailedException:
            pass  # another request created it a moment ago
        item = table.get_item(Key=key, ConsistentRead=True)["Item"]
    return item["value"].encode()


def _encode(data):
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _decode(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _signature(body):
    return hmac.new(signing_key(), body.encode(), hashlib.sha256).digest()


def sign(details):
    facts = {**details, "fingerprint": _encode(bytes.fromhex(details["fingerprint"]))}
    values = [facts[name] for name in FACTS]
    body = _encode(json.dumps(values, separators=(",", ":")).encode())
    return f"{body}.{_encode(_signature(body))}"


def verify(certificate):
    """Return the details if the signature is genuine, otherwise None."""
    try:
        body, signature = certificate.split(".")
        given = _decode(signature)
    except ValueError:
        return None
    if not body.isascii() or not hmac.compare_digest(given, _signature(body)):
        return None
    details = dict(zip(FACTS, json.loads(_decode(body)), strict=True))
    details["fingerprint"] = _decode(details["fingerprint"]).hex()
    return details


# ------------------------------------------------------------- destruction


def fingerprint(location):
    """SHA-256 of the stored bytes, read in pieces. None if already gone."""
    try:
        body = s3.get_object(**location)["Body"]
    except ClientError as error:
        if error.response["Error"]["Code"] in MISSING:
            return None
        raise
    digest = hashlib.sha256()
    for piece in body.iter_chunks(1024 * 1024):
        digest.update(piece)
    add_step("python", "Fingerprint")
    return digest.hexdigest()


def confirm_gone(location):
    try:
        s3.head_object(**location)
    except ClientError as error:
        if error.response["Error"]["Code"] in MISSING:
            return
        raise
    raise RuntimeError("The file still exists after deletion.")


def destroy(item, reason):
    """Delete a file and its record. Safe to repeat if it stops halfway."""
    key = {"file_id": item["file_id"]}
    location = {"Bucket": BUCKET_NAME, "Key": object_key(item["file_id"])}

    if item["state"] != "ready":  # an upload that was never finished
        s3.delete_object(**location)
        table.delete_item(Key=key)
        return

    with record_steps() as steps:
        seal = fingerprint(location)
        if seal:
            try:
                # Saved first, in case the next steps have to be repeated.
                table.update_item(
                    Key=key,
                    UpdateExpression="SET fingerprint = :seal",
                    ConditionExpression="attribute_exists(file_id)",
                    ExpressionAttributeValues={":seal": seal},
                )
            except table.meta.client.exceptions.ConditionalCheckFailedException:
                return  # another request has just destroyed it
        else:
            seal = item.get("fingerprint", "")
        s3.delete_object(**location)
        confirm_gone(location)

        now = int(time.time())
        certificate = sign(
            {
                "id": item["file_id"],
                "fingerprint": seal,
                "size": int(item["size"]),
                "sent": int(item["created_at"]),
                "destroyed": now,
                "reason": reason,
                "downloads": int(item["downloads"]),
            }
        )
        add_step("python", "Sign")
        removed = table.delete_item(Key=key, ReturnValues="ALL_OLD")

    if not removed.get("Attributes"):
        return
    table.put_item(
        Item={
            "file_id": f"cert#{item['file_id']}",
            "certificate": certificate,
            "owner_hash": item["owner_hash"],
            "steps": json.dumps(steps),
            "remove_at": now + CERTIFICATE_DAYS * 24 * 3600,
        }
    )
    add_to_stats(removed=1)
