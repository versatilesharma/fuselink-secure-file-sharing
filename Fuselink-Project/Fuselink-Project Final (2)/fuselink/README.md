# Fuselink

**End-to-end encrypted file sharing with verifiable deletion, built with Python and designed for AWS serverless.**

![Python](https://img.shields.io/badge/Python-3.10+-3776AB) ![AWS](https://img.shields.io/badge/AWS-serverless-FF9900) ![Tests](https://img.shields.io/badge/tests-45-0A8F7F)

Files shared online often stay there long after anyone needs them. Fuselink gives every file a limited life. Put a file in the matchbox, choose how long the fuse should burn, and strike the match to create a link. When the fuse burns out, the link stops working, the file is destroyed, and you receive a signed certificate.

![Home page](docs/screenshots/1-home.png)

## What makes it different

| | |
|---|---|
| **The server can't read your files** | Files, names and messages are locked in the browser with AES-256. The key is only in the share link. |
| **Deletion comes with a certificate** | Each destroyed file gets a signed certificate that can be checked with a QR code. |
| **You can watch the cloud work** | X-ray mode shows each Python function, every AWS call with its time, and the scrambled data that is stored. |

![X-ray mode](docs/screenshots/10-xray.png)

## Features

- Up to 50 files in one link, 1 GB in all (100 MB on Streamlit). Big files are encrypted and sent in small pieces
- Links that last from 1 minute to 7 days, with an optional password and download limit
- **Time capsule:** seal a file until a date you choose, up to 30 days ahead
- **Blow it out:** blow into the microphone to destroy a file at once. The sound never leaves your device
- Two cans of "Fizz" clink in the middle of the page when your file is uploaded
- Secret messages, four matchbox designs and a QR code for every link
- Live dashboard with countdowns, emoji reactions and a 7-day activity chart
- Pictures are previewed after they are unlocked
- Night mode, and sound effects made in the browser

| Time capsule | Destruction certificate |
|---|---|
| ![Time capsule](docs/screenshots/13-time-capsule.png) | ![Certificate](docs/screenshots/12-certificate.png) |

## Run it on your computer

You need Python 3.10 or newer and an internet connection for the first start. You do **not** need an AWS account.

| System | What to do |
|---|---|
| VS Code | Open `START_HERE.py` and press the Run button |
| Windows | Or double-click `run.bat` |
| Mac or Linux | Or run `./run.sh` in a terminal |

The website opens by itself at <http://localhost:8000>. Don't run the files inside `backend` directly: they are parts, not programs.

To do it by hand:

```
python -m venv .venv
.venv\Scripts\activate          (Mac or Linux: source .venv/bin/activate)
pip install -r requirements.txt
python run_local.py
```

Local mode uses Moto to imitate S3 and DynamoDB in memory. Stopping the program erases every file. Start it only once: a second copy will tell you that Fuselink is already running.

## Put it online

- [Streamlit Community Cloud](docs/DEPLOY_TO_STREAMLIT.md): free, with AWS still simulated
- [Real AWS](docs/DEPLOY_TO_AWS.md)

## Run the tests

```
python -m pytest -v
```

## Architecture

```mermaid
flowchart LR
    U[Browser] -->|HTTPS| G[API Gateway]
    G --> L[Lambda functions in Python]
    L --> D[(DynamoDB)]
    L -. signs temporary URLs .-> S[(Private S3 bucket)]
    U <-->|file goes directly| S
    E[EventBridge, every 5 minutes] --> C[Cleanup Lambda]
    C --> S
    C --> D
    L --> W[CloudWatch logs and alarm]
```

## Folder guide

| Path | Purpose |
|---|---|
| `backend/common.py` | Settings, validation, password hashing, shared helpers |
| `backend/create_upload.py` | Creates a link and a temporary upload URL |
| `backend/complete_upload.py` | Confirms the upload and starts the timer |
| `backend/file_info.py` | Details for the download page |
| `backend/download.py` | Checks time, password and limit, then allows the download |
| `backend/react.py` | Saves an emoji reaction, one per download |
| `backend/delete_file.py` | Lets the sender delete early |
| `backend/cleanup.py` | Scheduled destruction of expired files |
| `backend/destruction.py` | Fingerprint, delete, confirm, sign, verify |
| `backend/certificate.py`, `backend/verify_certificate.py` | Hand out and check certificates |
| `backend/xray.py` | Shows the sender what is stored |
| `backend/stats.py` | Dashboard totals and daily activity |
| `backend/website.py`, `backend/web/` | Serves the website; its pages, styles and scripts |
| `backend/web/effects.js`, `sound.js`, `designs.js`, `sides.js`, `blow.js`, `cheers.js`, `bundle.js` | Zip packing, sparks and burning, sounds, matchbox artwork, side decorations, breath detection |
| `backend/web/transport.js` | Sends requests to the backend, and adapts to hosts that remove headers |
| `backend/web/crypto.js` | Encryption and decryption in the browser |
| `backend/web/vendor/` | Bundled QR code library |
| `local_aws.py` | Local AWS simulator setup, shared by the next two and the tests |
| `START_HERE.py` | Installs the libraries, then starts the project |
| `run_local.py` | Runs everything on a laptop |
| `streamlit_cloud/` | The Streamlit version |
| `template.yaml` | Creates all the AWS services |
| `tests/` | Automated tests |
| `docs/` | Project report, deployment guides, viva questions, screenshots |

## API

| Method | Address | Purpose |
|---|---|---|
| POST | `/api/files` | Create a link |
| POST | `/api/files/{id}/complete` | Confirm the upload (sender only) |
| GET | `/api/files/{id}` | File details |
| POST | `/api/files/{id}/download` | Get a temporary download URL |
| POST | `/api/files/{id}/react` | Send an emoji reaction |
| DELETE | `/api/files/{id}` | Delete early (sender only) |
| GET | `/api/files/{id}/certificate` | Destruction certificate (sender only) |
| GET | `/api/files/{id}/xray` | Stored record and first bytes (sender only) |
| POST | `/api/certificates/verify` | Check a certificate |
| GET | `/api/stats` | Totals and daily activity |

## Third-party work

noble-hashes by Paul Miller (MIT licence) takes the SHA-256 fingerprint while a file is being encrypted. QR Code Generator by Kazuhiko Arase (MIT licence) makes the QR codes. The Shrikhand and Hind fonts use the SIL Open Font License. Licence texts are next to the files. Flask, Boto3, Moto, pytest and Streamlit are installed from the requirements files.

## Limits

This is a college cloud computing project. The demo simulates AWS with Moto, so files are kept in memory and are lost when it stops. Please don't use it for important files. The certificate proves that this server deleted its copy. It can't prove that nobody kept a download.
