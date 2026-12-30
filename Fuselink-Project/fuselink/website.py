"""GET / and every other page - serve the website files."""

import base64
import os
import re
from pathlib import Path

WEB_ROOT = Path(__file__).parent / "web"
CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
}
# Browsers may only load our own files and talk to our API and S3.
STORAGE_ORIGINS = "https://*.amazonaws.com " + os.environ.get("AWS_ENDPOINT_URL", "")
SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
        f"connect-src 'self' {STORAGE_ORIGINS.strip()}; frame-ancestors 'self'"
    ),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
}


def pick_file(path):
    if path in ("/", "/home"):
        return WEB_ROOT / "index.html", 200
    if path in ("/dashboard", "/certificate"):
        return WEB_ROOT / f"{path[1:]}.html", 200
    if re.fullmatch(r"/f/[A-Za-z0-9_-]+", path):
        return WEB_ROOT / "download.html", 200
    # resolve() removes any '..', then we check we are still inside web/.
    candidate = (WEB_ROOT / path.lstrip("/")).resolve()
    if (
        candidate.is_relative_to(WEB_ROOT.resolve())
        and candidate.is_file()
        and candidate.suffix in CONTENT_TYPES
    ):
        return candidate, 200
    return WEB_ROOT / "404.html", 404


def handler(event, context=None):
    file, status = pick_file(event.get("rawPath", "/"))
    is_font = file.suffix == ".woff2"
    content = file.read_bytes()
    if file.suffix == ".html":
        # Links in the pages are relative, so the site also works in a
        # subfolder. {root} becomes ../ once for each folder level.
        depth = event.get("rawPath", "/").count("/") - 1
        page = content.decode().replace("{root}", "../" * depth or "./")
        megabytes = int(os.environ.get("MAX_FILE_MB", "1024"))
        limit = f"{megabytes // 1024} GB" if megabytes >= 1024 else f"{megabytes} MB"
        page = page.replace("{max_mb}", str(megabytes)).replace("{max_size}", limit)
        page = page.replace("{transport}", os.environ.get("TRANSPORT", "direct"))
        content = page.replace("{aws}", os.environ.get("AWS_MODE", "real")).encode()
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": CONTENT_TYPES[file.suffix],
            "Cache-Control": "public, max-age=86400" if is_font else "no-cache",
            **SECURITY_HEADERS,
        },
        "body": base64.b64encode(content).decode() if is_font else content.decode(),
        "isBase64Encoded": is_font,
    }
