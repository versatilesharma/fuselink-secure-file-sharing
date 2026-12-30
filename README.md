# 🔥 Fuselink

**End-to-end encrypted file sharing with verifiable deletion.**
Built with Python and designed for AWS serverless.

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-serverless-FF9900)
![Streamlit](https://img.shields.io/badge/Demo-Streamlit-FF4B4B?logo=streamlit&logoColor=white)
![Tests](https://img.shields.io/badge/tests-45-0A8F7F)

### [▶ Open the live demo](https://fuselink-secure-file-sharing-yjz8j3rwn7ftuzteprbejz.streamlit.app/)

If the app is asleep, wake it up and give it a minute.

![Fuselink home page](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/screenshots/1-home.png)

## The problem

Files shared online often stay there long after anyone needs them. People forget to delete them, and private documents such as ID proofs and marksheets remain open to anyone who has the link.

## The solution

Fuselink gives every file a limited life. Put your files in the matchbox, choose how long the fuse should burn, and strike the match to create a link. When the fuse burns out, the link stops working, the files are destroyed, and you receive a signed certificate.

## What makes it different

| | |
|---|---|
| 🔒 **The server can't read your files** | Files, names and messages are locked in the browser with AES-256. The key is only in the share link. |
| 📜 **Deletion comes with a certificate** | Each deletion gets a signed certificate that anyone can check with a QR code. |
| 🩻 **You can watch the cloud work** | X-ray mode shows each Python function, every AWS call with its time, and the scrambled data that is stored. |

![X-ray mode showing the functions, steps and stored data](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/screenshots/10-xray.png)

## Features

**Sharing**
- Up to 50 files in one link
- 1 GB per link on a computer, 100 MB on the live demo
- Links that last from 1 minute to 7 days
- Optional password and download limit
- QR code for every link

**Special**
- **Time capsule:** seal files until a date you choose, up to 30 days ahead
- **Blow it out:** blow into the microphone to destroy the files at once. The sound never leaves your device
- **Secret message:** appears like smoke on the receiver's page
- **Live reactions:** the receiver sends an emoji, and it floats up on the sender's screen

**Design**
- Strike a match to create the link, then two cans of "Fizz" clink to celebrate
- Four matchbox designs, night mode, and sounds made in the browser

| Time capsule | Destruction certificate |
|---|---|
| ![A sealed time capsule](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/screenshots/13-time-capsule.png) | ![A destruction certificate](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/screenshots/12-certificate.png) |
| **Cheers after an upload** | **Blowing out the fuse** |
| ![Two cans clinking](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/screenshots/15-cheers.png) | ![Blowing into the microphone](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/screenshots/14-blow-it-out.png) |

## How it works

```mermaid
flowchart LR
    U[Browser<br/>encrypts and unlocks] -->|HTTPS| G[API Gateway]
    G --> L[Lambda functions<br/>in Python]
    L --> D[(DynamoDB<br/>records)]
    L -. signs temporary URLs .-> S[(S3<br/>locked files)]
    U <-->|files go directly| S
    E[EventBridge<br/>every 5 minutes] --> C[Cleanup Lambda]
    C --> S
    C --> D
```

1. The browser creates a random key and encrypts the files 4 MB at a time.
2. A Python function checks the request and signs temporary upload addresses.
3. The locked files go straight to private storage in 16 MB parts.
4. Every download is checked for time left, password and download limit.
5. When the time is up, a cleanup job deletes the files, confirms that they are gone, and signs the certificate.

The key sits after the `#` in the share link. Browsers never send that part to a server.

> **Note:** the live demo and the local version simulate AWS with [Moto](https://github.com/getmoto/moto), so they need no AWS account. The setup for real AWS is in [`template.yaml`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/template.yaml).

## Built with

| Part | Technology |
|---|---|
| Backend | Python, AWS Lambda, Boto3 |
| Storage and records | Amazon S3, Amazon DynamoDB |
| API and schedule | Amazon API Gateway, Amazon EventBridge |
| Website | HTML, CSS, JavaScript, Web Crypto API |
| Local and demo hosting | Flask, Streamlit, Moto |
| Testing and setup | pytest, AWS SAM |

## Run it on your computer

You need Python 3.10 or newer.

1. Download this repository with **Code > Download ZIP**, and extract it.
2. Open the [`fuselink`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink) folder inside `Fuselink-Project Final (2)`.
3. Run **`START_HERE.py`**.

The first start installs the libraries, which needs internet and takes a few minutes. Then the website opens at <http://localhost:8000>.

To run the tests, use the same folder:

```
.venv\Scripts\python -m pytest -v
```

On Mac or Linux, use `.venv/bin/python -m pytest -v`.

## Project structure

| Path | Purpose |
|---|---|
| [`backend/`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/backend) | The Lambda functions in Python |
| [`backend/web/`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/backend/web) | The website: pages, styles, encryption and animations |
| [`streamlit_cloud/`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/streamlit_cloud) | The version that runs on Streamlit |
| [`tests/`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/tests) | 45 automated tests |
| [`docs/`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs) | Project report, deployment guides and screenshots |
| [`template.yaml`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/template.yaml) | Creates all the AWS services |

Good files to read first: [`create_upload.py`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/backend/create_upload.py), [`download.py`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/backend/download.py) and [`destruction.py`](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/backend/destruction.py).

## Documentation

- [Project report](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/PROJECT_REPORT.md)
- [Deploy to Streamlit](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/DEPLOY_TO_STREAMLIT.md)
- [Deploy to AWS](Fuselink-Project/Fuselink-Project%20Final%20%282%29/fuselink/docs/DEPLOY_TO_AWS.md)

## Limits

- This is a college project. Please don't use the demo for important files.
- The demo keeps files only while it is running. A restart erases them.
- The certificate proves that this server deleted its copy. It can't prove that nobody kept a download.
- Anyone with the full link has the key, so share it carefully.

## Credits

QR codes use QR Code Generator by Kazuhiko Arase, and fingerprints use noble-hashes by Paul Miller, both under the MIT licence. The Shrikhand and Hind fonts use the SIL Open Font License.

Made by [versatilesharma](https://github.com/versatilesharma) as a cloud computing project.
