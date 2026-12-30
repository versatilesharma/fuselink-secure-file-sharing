"""Automated tests. Run with:  python -m pytest -v

Moto replaces AWS in memory, so the tests are free and work offline.
"""

import base64
import hashlib
import json
import sys
from pathlib import Path

import pytest
from moto import mock_aws

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import local_aws  # noqa: E402

local_aws.configure()

import certificate  # noqa: E402
import cleanup  # noqa: E402
import common  # noqa: E402
import complete_upload  # noqa: E402
import create_upload  # noqa: E402
import delete_file  # noqa: E402
import download  # noqa: E402
import file_info  # noqa: E402
import react  # noqa: E402
import stats  # noqa: E402
import verify_certificate  # noqa: E402
import website  # noqa: E402
import xray  # noqa: E402

# Stand-ins for text that the browser has encrypted.
NAME = "n" * 60
NOTE = "m" * 60


@pytest.fixture(autouse=True)
def aws():
    with mock_aws():
        local_aws.create_resources()
        yield


def call(function, file_id=None, body=None, token="", reason=""):
    event = {
        "rawPath": "/",
        "headers": {"x-owner-token": token, "x-reason": reason},
        "pathParameters": {"file_id": file_id} if file_id else {},
        "body": json.dumps(body or {}),
    }
    response = function.handler(event, None)
    return response["statusCode"], json.loads(response["body"])


def put_parts(file_id, content):
    """Store content the way the browser does, in parts."""
    size = common.PART_SIZE
    for number in range(len(common.part_sizes(len(content)))):
        common.s3.put_object(
            Bucket=common.BUCKET_NAME,
            Key=common.object_key(file_id, number),
            Body=content[number * size : (number + 1) * size],
        )


def share(content=b"hello", **options):
    """Create, upload and complete a file, like the website does."""
    request = {"name": NAME, "size": len(content), "expires_in": 3600}
    status, created = call(create_upload, body={**request, **options})
    assert status == 201
    put_parts(created["file_id"], content)
    status, _ = call(complete_upload, created["file_id"], token=created["owner_token"])
    assert status == 200
    return created


def move_clock(monkeypatch, seconds):
    future = common.time.time() + seconds
    monkeypatch.setattr(common.time, "time", lambda: future)


def stored_files():
    page = common.s3.list_objects_v2(Bucket=common.BUCKET_NAME)
    return page.get("KeyCount", 0)


def test_share_and_download():
    file_id = share()["file_id"]
    status, info = call(file_info, file_id)
    assert (status, info["name"], info["size"]) == (200, NAME, 5)
    status, result = call(download, file_id)
    assert status == 200 and file_id in result["urls"][0]
    assert call(file_info, file_id)[1]["downloads"] == 1


def test_link_stops_working_at_expiry(monkeypatch):
    file_id = share(expires_in=60)["file_id"]
    move_clock(monkeypatch, 61)
    assert call(file_info, file_id)[0] == 410
    assert call(download, file_id)[0] == 410


def test_cleanup_deletes_only_expired_files(monkeypatch):
    share(expires_in=60)
    kept = share(expires_in=3600)["file_id"]
    move_clock(monkeypatch, 61)
    assert cleanup.handler() == {"deleted": 1}
    assert stored_files() == 1
    assert call(file_info, kept)[0] == 200


def test_time_capsule_opens_then_burns(monkeypatch):
    sent = share(opens_in=600, expires_in=60, note=NOTE)
    file_id = sent["file_id"]
    info = call(file_info, file_id)[1]
    assert info["sealed"] and set(info) == {
        "sealed", "opens_at", "lifetime", "design", "now",
    }  # fmt: skip
    assert call(download, file_id)[0] == 425

    move_clock(monkeypatch, 590)
    assert cleanup.handler() == {"deleted": 0}
    assert call(download, file_id)[0] == 425
    move_clock(monkeypatch, 11)
    assert call(file_info, file_id)[1]["name"] == NAME
    assert call(download, file_id)[0] == 200
    move_clock(monkeypatch, 61)
    assert call(download, file_id)[0] == 410
    assert cleanup.handler() == {"deleted": 1}


def test_password_is_required_and_checked():
    file_id = share(password="s3cret")["file_id"]
    assert call(download, file_id)[1]["error"] == "password_needed"
    assert call(download, file_id, {"password": "nope"})[1]["error"] == "wrong_password"
    assert call(download, file_id, {"password": "s3cret"})[0] == 200


def test_password_is_never_stored_as_text():
    file_id = share(password="s3cret")["file_id"]
    assert "s3cret" not in str(common.get_item(file_id))


def test_file_locks_after_too_many_wrong_passwords():
    file_id = share(password="s3cret")["file_id"]
    for _ in range(common.MAX_PASSWORD_ATTEMPTS):
        assert call(download, file_id, {"password": "nope"})[0] == 401
    assert call(download, file_id, {"password": "s3cret"})[0] == 429


def test_download_limit():
    file_id = share(max_downloads=1)["file_id"]
    assert call(download, file_id)[0] == 200
    assert call(download, file_id)[1]["error"] == "limit_reached"


def test_unfinished_upload_cannot_be_downloaded():
    body = {"name": NAME, "size": 5, "expires_in": 60}
    created = call(create_upload, body=body)[1]
    assert call(download, created["file_id"])[0] == 404
    status, result = call(
        complete_upload, created["file_id"], token=created["owner_token"]
    )
    assert (status, result["error"]) == (409, "not_uploaded")


def test_big_files_are_split_into_parts(monkeypatch):
    monkeypatch.setattr(common, "PART_SIZE", 10)
    content = b"0123456789" * 3 + b"end"
    sent = share(content)
    assert stored_files() == 4
    assert len(call(download, sent["file_id"])[1]["urls"]) == 4
    call(delete_file, sent["file_id"], token=sent["owner_token"])
    assert stored_files() == 0
    result = call(certificate, sent["file_id"], token=sent["owner_token"])[1]
    details = check(result["certificate"])["details"]
    assert details["fingerprint"] == hashlib.sha256(content).hexdigest()
    reads = [s for s in result["steps"] if s["action"] == "GetObject"]
    assert [s["count"] for s in reads] == [4]


def test_missing_part_is_noticed(monkeypatch):
    monkeypatch.setattr(common, "PART_SIZE", 10)
    body = {"name": NAME, "size": 25, "expires_in": 60}
    created = call(create_upload, body=body)[1]
    assert len(created["uploads"]) == 3
    put_parts(created["file_id"], b"x" * 20)
    who = {"file_id": created["file_id"], "token": created["owner_token"]}
    assert call(complete_upload, **who)[1]["error"] == "not_uploaded"


def test_timer_cannot_be_restarted():
    created = share()
    status, _ = call(complete_upload, created["file_id"], token=created["owner_token"])
    assert status == 409


def test_only_the_sender_can_delete():
    created = share()
    assert call(delete_file, created["file_id"], token="guess")[0] == 403
    assert stored_files() == 1
    assert call(delete_file, created["file_id"], token=created["owner_token"])[0] == 200
    assert stored_files() == 0
    assert call(file_info, created["file_id"])[0] == 404


@pytest.mark.parametrize(
    "change",
    [
        {"name": ""},
        {"name": None},
        {"name": "readable name.pdf"},
        {"size": 0},
        {"size": common.MAX_FILE_SIZE + 1},
        {"size": "5"},
        {"expires_in": 5},
        {"expires_in": common.MAX_LIFETIME + 1},
        {"max_downloads": -1},
        {"password": "x" * 129},
        {"design": "unknown"},
        {"opens_in": 5},
        {"opens_in": common.MAX_SEAL + 1},
        {"opens_in": "tomorrow"},
        {"note": "x" * 1201},
        {"note": "readable message"},
        {"note": 5},
    ],
)
def test_bad_input_is_rejected(change):
    body = {"name": NAME, "size": 5, "expires_in": 60, **change}
    assert call(create_upload, body=body)[0] == 400


def test_internal_records_are_not_readable():
    share()
    assert call(file_info, common.STATS_KEY)[0] == 404


def test_stats_add_up():
    first = share(b"12345")
    share(b"123")
    call(download, first["file_id"])
    call(delete_file, first["file_id"], token=first["owner_token"])
    totals = call(stats)[1]
    del totals["days"]
    assert totals == {
        "uploads": 2,
        "downloads": 1,
        "bytes": 8,
        "removed": 1,
        "active": 1,
    }


def test_message_and_design_reach_the_receiver():
    file_id = share(note=NOTE, design="peacock")["file_id"]
    info = call(file_info, file_id)[1]
    assert (info["note"], info["design"]) == (NOTE, "peacock")


def test_password_also_protects_the_message():
    file_id = share(note=NOTE, password="s3cret")["file_id"]
    info = call(file_info, file_id)[1]
    assert info["has_note"] and NOTE not in str(info)
    result = call(download, file_id, {"password": "s3cret"})[1]
    assert result["note"] == NOTE


def test_one_reaction_per_download():
    file_id = share()["file_id"]
    assert call(react, file_id, {"reaction": "fire"})[0] == 409
    call(download, file_id)
    assert call(react, file_id, {"reaction": "rude"})[0] == 400
    assert call(react, file_id, {"reaction": "fire"})[0] == 200
    assert call(react, file_id, {"reaction": "fire"})[0] == 409
    assert call(file_info, file_id)[1]["reactions"] == {"fire": 1}


def test_daily_activity_for_the_chart():
    call(download, share()["file_id"])
    days = call(stats)[1]["days"]
    assert len(days) == common.CHART_DAYS
    assert (days[-1]["uploads"], days[-1]["downloads"]) == (1, 1)
    assert sum(day["uploads"] for day in days) == 1


def check(text):
    return call(verify_certificate, body={"certificate": text})[1]


def test_certificate_after_expiry(monkeypatch):
    sent = share(b"locked bytes", expires_in=60)
    who = {"file_id": sent["file_id"], "token": sent["owner_token"]}
    assert call(certificate, **who)[0] == 404
    move_clock(monkeypatch, 61)
    cleanup.handler()
    result = call(certificate, **who)[1]
    details = check(result["certificate"])["details"]
    assert details["fingerprint"] == hashlib.sha256(b"locked bytes").hexdigest()
    assert (details["reason"], details["size"]) == ("expired", 12)
    assert "DeleteObjects" in [step["action"] for step in result["steps"]]
    assert call(certificate, sent["file_id"], token="guess")[0] == 403


def test_certificate_after_early_delete():
    sent = share()
    who = {"file_id": sent["file_id"], "token": sent["owner_token"]}
    call(delete_file, **who)
    text = call(certificate, **who)[1]["certificate"]
    assert check(text)["details"]["reason"] == "deleted"


def test_blown_out_fuse_is_named_on_the_certificate():
    sent = share()
    who = {"file_id": sent["file_id"], "token": sent["owner_token"]}
    assert call(delete_file, **who, reason="blown")[0] == 200
    text = call(certificate, **who)[1]["certificate"]
    assert check(text)["details"]["reason"] == "blown"


def test_changed_certificate_is_not_genuine():
    sent = share()
    who = {"file_id": sent["file_id"], "token": sent["owner_token"]}
    call(delete_file, **who)
    body, signature = call(certificate, **who)[1]["certificate"].split(".")
    details = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    details[-1] = 99  # the number of downloads
    forged = base64.urlsafe_b64encode(json.dumps(details).encode()).decode().rstrip("=")
    assert check(f"{body}.{signature}")["genuine"]
    for text in (f"{forged}.{signature}", "nonsense", "a.b", "é.é", "", None):
        assert not check(text)["genuine"]


def test_interrupted_destruction_is_finished_later(monkeypatch):
    sent = share(b"abc", expires_in=60)
    move_clock(monkeypatch, 61)
    real = common.table.delete_item

    def fail(**_):
        raise RuntimeError("simulated crash")

    monkeypatch.setattr(common.table, "delete_item", fail)
    assert cleanup.handler() == {"deleted": 0}
    monkeypatch.setattr(common.table, "delete_item", real)
    assert cleanup.handler() == {"deleted": 1}
    text = call(certificate, sent["file_id"], token=sent["owner_token"])[1]["certificate"]
    assert check(text)["details"]["fingerprint"] == hashlib.sha256(b"abc").hexdigest()


def test_xray_shows_stored_data_to_the_sender_only():
    sent = share(b"abc", password="s3cret")
    assert call(xray, sent["file_id"], token="guess")[0] == 403
    view = call(xray, sent["file_id"], token=sent["owner_token"])[1]
    assert view["sample"] == b"abc".hex()
    assert view["record"]["password_hash"] == view["record"]["owner_hash"] == "(hidden)"
    call(delete_file, sent["file_id"], token=sent["owner_token"])
    gone = call(xray, sent["file_id"], token=sent["owner_token"])[1]
    assert gone == {"record": None, "sample": None}


def test_trace_is_sent_only_when_asked():
    event = {"headers": {}, "pathParameters": {"file_id": share()["file_id"]}}
    assert "X-Fuselink-Trace" not in file_info.handler(event, None)["headers"]
    event["headers"]["x-xray"] = "1"
    trace = json.loads(file_info.handler(event, None)["headers"]["X-Fuselink-Trace"])
    assert trace["function"] == "file_info"
    assert [step["action"] for step in trace["steps"]] == ["GetItem"]


def test_every_route_exists_in_the_aws_template():
    template = (ROOT / "template.yaml").read_text(encoding="utf-8")
    for method, path, module in local_aws.ROUTES:
        assert f"Handler: {module}.handler" in template
        assert path in template and f"Method: {method}" in template


def test_website_pages_and_path_safety():
    assert website.handler({"rawPath": "/"})["statusCode"] == 200
    assert website.handler({"rawPath": "/home"})["statusCode"] == 200
    assert website.handler({"rawPath": "/dashboard"})["statusCode"] == 200
    assert website.handler({"rawPath": "/style.css"})["statusCode"] == 200
    assert website.handler({"rawPath": "/certificate"})["statusCode"] == 200
    assert website.handler({"rawPath": "/../common.py"})["statusCode"] == 404
    page = website.handler({"rawPath": "/f/abc"})["body"]
    assert "{root}" not in page and "../style.css" in page
