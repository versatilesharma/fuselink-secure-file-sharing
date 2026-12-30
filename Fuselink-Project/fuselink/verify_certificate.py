"""POST /api/certificates/verify - anyone can check a certificate."""

from common import api_handler, read_json
from destruction import verify


@api_handler
def handler(event):
    certificate = read_json(event).get("certificate")
    details = None
    if isinstance(certificate, str) and len(certificate) < 2000:
        details = verify(certificate)
    return {"genuine": details is not None, "details": details}
