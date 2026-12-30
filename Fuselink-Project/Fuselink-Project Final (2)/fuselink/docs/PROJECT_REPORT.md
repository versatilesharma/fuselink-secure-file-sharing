# Project report: Fuselink, End-to-End Encrypted File Sharing with Verifiable Deletion, Using Python and AWS

## 1. Abstract

Files shared through ordinary links often stay online long after they are needed, which creates a privacy risk. Fuselink is a cloud application in which every shared file has a limited life. Files are encrypted in the sender's browser, so the server cannot read them. The sender chooses a time between 1 minute and 7 days and can add a password and a download limit. When the time ends, the link stops working at once, a scheduled job deletes the file, and the sender receives a signed certificate of destruction. An X-ray mode shows each cloud function and AWS call as it happens. The backend is written in Python and designed for AWS Lambda, with Amazon S3 for storage and Amazon DynamoDB for records. No server has to be managed.

## 2. Problem statement

Common ways to share files have three weaknesses: links stay active until someone remembers to remove them, anyone who gets the link can open the file, and a traditional server costs money even when nobody uses it.

## 3. Objectives

1. Share files through links that expire automatically.
2. Protect files with end-to-end encryption, private storage, passwords and download limits.
3. Delete expired files without human action, and give evidence that it was done.
4. Use a serverless design that scales with demand and costs little when idle.
5. Give users a clear website that works on phones and computers.

## 4. Technology used

| Part | Technology | Reason |
|---|---|---|
| Backend | Python, AWS Lambda | Runs only when needed |
| File storage | Amazon S3 | Durable object storage with signed URLs |
| Records | Amazon DynamoDB | Fast lookup by file ID, atomic updates |
| API | Amazon API Gateway | HTTPS address, routing, rate limiting |
| Schedule | Amazon EventBridge | Starts the cleanup job |
| Monitoring | Amazon CloudWatch | Logs and an error alarm |
| Setup | AWS SAM | The whole cloud setup is one file |
| Website | HTML, CSS, JavaScript | No framework needed |
| Encryption | Web Crypto API (AES-256-GCM) | Built into every modern browser |
| Demo hosting | Streamlit Community Cloud | Free, runs Python |
| Local run and tests | Flask, Moto, pytest | Free, no AWS account needed |

## 5. System design

### 5.1 Upload

1. The browser creates a random key and encrypts the file, its name and the message. It sends the encrypted name and message, the size and the settings to `create_upload.py`.
2. The function checks them, creates a random ID, stores a *pending* record, and returns a signed upload form valid for 15 minutes.
3. The browser sends the encrypted file straight to S3, so large files never pass through Lambda.
4. `complete_upload.py` confirms that the file arrived, marks the record *ready* and starts the timer.

### 5.2 Download

`download.py` checks, in order: the file exists, time is left, downloads are left, and the password is right. It then increases the download count in the same atomic step that rechecks the limit, and returns a signed URL that is valid for at most 60 seconds. The browser fetches the encrypted file and unlocks it with the key from the link.

### 5.3 Deletion

`cleanup.py` runs every 5 minutes and passes each expired record to `destruction.py`. That code takes a SHA-256 fingerprint of the stored bytes, deletes the file, asks S3 to confirm that it is gone, signs a certificate and deletes the record. If it stops halfway, the next run finishes the job. The link does not depend on this job, because the time is also checked on every request. An S3 lifecycle rule removes anything older than 38 days as a backup.

### 5.4 Database record

| Field | Meaning |
|---|---|
| `file_id` | Random 12-character ID (primary key) |
| `name`, `size` | Encrypted file name, encrypted size |
| `state` | `pending` or `ready` |
| `lifetime`, `created_at`, `opens_at`, `expires_at` | Times, in seconds |
| `downloads`, `max_downloads` | Count and limit (0 means unlimited) |
| `password_hash`, `failed_attempts` | Password protection |
| `note`, `design` | Encrypted message, matchbox design |
| `reaction_count`, `reaction_fire`, ... | Emoji reactions from receivers |
| `owner_hash` | Proves who may delete the file |

Totals are kept in one extra record, and each day has its own record for the 7-day activity chart. They hold only counts.

### 5.5 User experience

The website uses one idea throughout: a matchbox and a burning fuse. The remaining length of the fuse is the remaining time. The sender strikes a match to create the link (a normal button does the same for keyboard users), chooses a box design, and can add a secret message. When time runs out, the download page burns away. The receiver can answer with one emoji per download, which the sender's page picks up within about 4 seconds by asking the server again (polling). Animations are switched off for people who ask their device for reduced motion, and sound can be switched off with one button.

### 5.6 End-to-end encryption

Each link has its own random 256-bit key. The key is placed after the `#` in the link, for example `/f/ID#key`. Browsers never send that part to a server. The file, its name and the message are encrypted with AES-GCM, which also detects any change to the data. As a result, someone who can open the storage or the database sees only unreadable bytes. The QR code is drawn in the browser for the same reason.

The key and the password do different jobs. The key makes the data unreadable without the full link. The password is checked by the server before it releases the encrypted file.

### 5.7 Destruction certificate

A certificate holds seven facts: ID, fingerprint, size, time sent, time destroyed, reason and number of downloads. The server signs them with HMAC-SHA256 and a secret key. Changing any fact makes the signature wrong, and the certificate page has a *Try to forge it* button that demonstrates this. The sender's browser also remembers the fingerprint from before the upload, so it can check that the certificate is about the same file.

The certificate proves that this server recorded the deletion and confirmed it. It cannot prove that nobody kept a downloaded copy.

### 5.8 X-ray mode

Boto3 announces an event before and after every AWS call. `common.py` listens to those events and records the service, action and time. When X-ray mode is on, the API adds this list to its reply and the website shows it. The panel also shows the sender the real database record and the first 96 bytes of the stored file, which are unreadable because of the encryption. Password and token hashes are hidden.

### 5.9 Time capsule

The sender can seal a file for between 30 seconds and 30 days. The server stores the opening time and checks it on every request. Before that time it refuses to release the file and reveals only the opening time, the box design and how long the file will last after opening, not even its name or size. The burn time starts when the capsule opens, so a file sealed for a week with a 1-hour fuse can be opened during one hour, a week later. The countdown uses the server's clock, so changing the time on a device does not open it early.

### 5.10 Blowing out the fuse

The sender can destroy a file early by blowing into the microphone. The browser first measures the noise of the room for about half a second. It then looks for a sound well above that level that stays steady for 0.7 seconds. Speech has gaps, and each gap undoes the progress. Only loudness is measured, on the device, and nothing is recorded or sent. A normal button does the same for people without a microphone. The receiver's page checks every 5 seconds and shows that the file was put out.

### 5.11 Several files and big files

One link can hold up to 50 files. The browser packs them into one ordinary zip file without compressing them, and the receiver sees the list of names before downloading. The list is encrypted like everything else.

The limit is 1 GB on a laptop or on AWS, and 100 MB on Streamlit, whose free servers have little memory. To handle this without filling the memory, the work is done in pieces. The browser encrypts 4 MB at a time. Each piece is numbered and the last one is marked, so nobody can remove, repeat or reorder pieces without being noticed. The encrypted file is stored in parts of 16 MB, each with its own signed address, and a part that fails is sent again on its own. In a test with a 1 GB file, the local server used about 260 MB of memory.

### 5.12 Streamlit version

`streamlit_cloud/` adds the same website and functions to a Streamlit server, using its support for custom routes. AWS is simulated in memory there. Because a hosted app has one public address, one-time storage addresses take the place of S3 signed URLs. Streamlit Community Cloud also removes custom HTTP headers and hides refusals such as "403", which was found during deployment. The website therefore wraps each API request in one ordinary POST there.

## 6. Security

- Files, names and messages are encrypted before they leave the sender's device.

- The S3 bucket is encrypted and blocks all public access.
- Passwords are hashed with scrypt and a random salt. The original is never stored.
- The secret message of a protected file is sent only after the correct password.
- A file locks after 10 wrong passwords.
- Link IDs come from Python's `secrets` module, so they cannot realistically be guessed.
- S3 enforces the exact size of every part through the signature.
- Downloads are always saved, never opened as web pages.
- Each Lambda function receives only the permission group it needs.

## 7. Testing

The project has 45 automated tests covering normal use and misuse. All pass.

| Area | Expected result |
|---|---|
| Big file split into parts, with one missing | The missing part is noticed |
| Upload, then download | Works, and the count increases |
| Open a link after expiry | Refused |
| Cleanup | Deletes expired files only |
| Missing or wrong password | Refused; locks after 10 wrong tries |
| Download limit reached | Refused |
| Unfinished upload | Cannot be downloaded |
| Secret message on a protected file | Hidden until the password is correct |
| Time capsule before its opening time | Refused, and no details are revealed |
| Time capsule after opening | Works, then burns after its set time |
| Certificate after expiry or early deletion | Issued, with the right fingerprint |
| Changed certificate | Reported as not genuine |
| Destruction interrupted halfway | Finished by the next run |
| X-ray by someone else | Refused |
| Reactions | One per download, only from the allowed list |
| Delete without the owner token | Refused |
| Unencrypted names or messages | Refused |
| Invalid sizes, times and names | Refused with a clear message |
| Attempt to read source files through the website | Refused |

## 8. Screens

![Home](screenshots/1-home.png)
![Striking the match](screenshots/2-strike.png)
![Link created](screenshots/3-link-created.png)
![Download page](screenshots/4-download-page.png)
![Dashboard](screenshots/5-dashboard.png)
![Page burning at expiry](screenshots/6-burning.png)
![Expired link](screenshots/7-expired.png)
![Night mode](screenshots/8-night-mode.png)
![Streamlit version](screenshots/9-streamlit.png)
![X-ray mode](screenshots/10-xray.png)
![File destroyed](screenshots/11-destroyed.png)
![Certificate](screenshots/12-certificate.png)
![Time capsule](screenshots/13-time-capsule.png)
![Blowing out the fuse](screenshots/14-blow-it-out.png)
![Cheers after an upload](screenshots/15-cheers.png)
![Several files in one link](screenshots/16-several-files.png)

## 9. Limitations

- There are no user accounts. The *My files* list belongs to one browser.
- Files are not scanned for viruses. Encryption makes this impossible on the server.
- The opening time of a time capsule is enforced by the server, not by mathematics. Someone who controls the server and also has the full link could open it early.
- Breath detection is based on loudness, so another loud, steady sound could also trigger it. It only listens after the sender presses *Blow it out*.
- Certificates depend on trusting this server's signing key. The key is kept in the database, or in the hosting settings on Streamlit.
- Anyone who has the full link has the key, so the link itself must be shared carefully.
- The server can still see file sizes, times and download counts.
- The cleanup job scans the whole table, which would become slow with a very large number of files.
- A download that starts just before expiry is allowed to finish.

## 10. Future work

Signing with AWS KMS, so that the key never leaves special hardware and certificates can be checked without this server. User accounts with Amazon Cognito, virus scanning on the receiver's device, email notifications, a database index for faster cleanup, and a custom domain.

## 11. Conclusion

Fuselink shows how managed cloud services can be combined into a complete and secure application with a small amount of Python. Expiry is enforced twice, by a check on every request and by scheduled deletion, so files do not remain available by accident.
