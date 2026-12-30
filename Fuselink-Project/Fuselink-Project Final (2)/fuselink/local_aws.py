"""Everything needed to run the Lambda functions without AWS.

Shared by run_local.py (laptop), the Streamlit version and the tests.
Moto imitates S3 and DynamoDB in memory.
"""

import importlib
import logging
import os
import sys
import time
from pathlib import Path

# The same routes as template.yaml, in the same form that API Gateway uses.
ROUTES = [
    ("POST", "/api/files", "create_upload"),
    ("POST", "/api/files/{file_id}/complete", "complete_upload"),
    ("GET", "/api/files/{file_id}", "file_info"),
    ("DELETE", "/api/files/{file_id}", "delete_file"),
    ("POST", "/api/files/{file_id}/download", "download"),
    ("POST", "/api/files/{file_id}/react", "react"),
    ("GET", "/api/files/{file_id}/certificate", "certificate"),
    ("GET", "/api/files/{file_id}/xray", "xray"),
    ("POST", "/api/certificates/verify", "verify_certificate"),
    ("GET", "/api/stats", "stats"),
]


def configure(**extra):
    """Set the environment. Call this before importing any backend file."""
    os.environ.update(
        AWS_ACCESS_KEY_ID="testing",  # dummy values, not real keys
        AWS_SECRET_ACCESS_KEY="testing",
        AWS_SESSION_TOKEN="testing",
        AWS_REGION="ap-south-1",
        AWS_DEFAULT_REGION="ap-south-1",
        AWS_MODE="simulated",  # shown honestly in X-ray mode
        MOTO_S3_DEFAULT_KEY_BUFFER_SIZE=str(1024 * 1024),  # keep big files on disk
        TABLE_NAME="fuselink-files",
        BUCKET_NAME="fuselink-uploads",
        **extra,
    )
    sys.path.insert(0, str(Path(__file__).parent / "backend"))


def load_handler(module):
    return importlib.import_module(module).handler


def make_event(path, headers, body="", path_parameters=None):
    """Build the event that API Gateway would send to a Lambda function."""
    return {
        "rawPath": path,
        "headers": {name.lower(): value for name, value in headers.items()},
        "pathParameters": path_parameters or {},
        "body": body,
        "isBase64Encoded": False,
    }


def create_resources():
    """Create the same bucket and table that template.yaml creates in AWS."""
    from common import BUCKET_NAME, REGION, TABLE_NAME, s3, table

    s3.create_bucket(
        Bucket=BUCKET_NAME,
        CreateBucketConfiguration={"LocationConstraint": REGION},
    )
    s3.put_bucket_cors(
        Bucket=BUCKET_NAME,
        CORSConfiguration={
            "CORSRules": [
                {
                    "AllowedMethods": ["GET", "POST"],
                    "AllowedOrigins": ["*"],
                    "AllowedHeaders": ["*"],
                }
            ]
        },
    )
    table.meta.client.create_table(
        TableName=TABLE_NAME,
        KeySchema=[{"AttributeName": "file_id", "KeyType": "HASH"}],
        AttributeDefinitions=[{"AttributeName": "file_id", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )


def run_cleanup_forever():
    import cleanup

    while True:
        time.sleep(5)
        try:
            cleanup.handler()
        except Exception:
            logging.exception("Cleanup failed and will be tried again")
