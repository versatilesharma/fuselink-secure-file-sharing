# Viva questions and answers

**What does your project do?**
It shares files through links that expire. After the chosen time the link stops working and the file is deleted.

**What does serverless mean? Are there no servers?**
Servers exist, but AWS manages them. My code runs only when a request arrives.

**Why Lambda and not a normal server such as EC2?**
The work comes in short bursts. Lambda scales by itself and has no idle compute charge. With EC2 I would pay for idle time and handle updates.

**What is a presigned URL?**
A temporary link signed with AWS credentials. It lets the browser reach one S3 object without making the bucket public.

**Why does the browser upload directly to S3?**
Lambda limits request size to a few megabytes and charges for running time. Direct upload avoids both.

**Why DynamoDB and not MySQL?**
I always look up one record by its ID and need no joins. DynamoDB is also serverless and supports atomic counters.

**How exactly does a link expire?**
Every request compares the current time with `expires_at`. Separately, a job deletes expired files every 5 minutes. The first makes it exact, the second frees storage.

**Why not use DynamoDB TTL or S3 lifecycle rules for expiry?**
TTL deletion can happen well after the expiry time, and lifecycle rules work in days. Neither can stop a link after 1 minute.

**What if two people use the last download at the same time?**
The count and the check happen in one conditional DynamoDB update, so only one succeeds.

**How are passwords stored?**
As a salted scrypt hash. Scrypt is deliberately slow and uses memory, which makes guessing expensive.

**What is CORS and where do you use it?**
A browser rule about calling another domain. The S3 bucket allows uploads that come from my website.

**What is Infrastructure as Code?**
Describing cloud resources in a file. `template.yaml` creates the same setup every time and can be removed with one command.

**How does it work without AWS on your laptop?**
Moto imitates S3 and DynamoDB, and Flask takes the place of API Gateway. The Lambda code is the same.

**How do the live reactions work?**
The receiver's reaction is added to the DynamoDB record. The sender's page asks for updates every 4 seconds, which is called polling. WebSockets would be faster but need more services.

**How do you stop someone sending hundreds of reactions?**
The database update has a condition: total reactions must be lower than total downloads.

**How are the animations made?**
With HTML canvas, SVG and CSS. No animation library is used. The sounds are generated in the browser from filtered noise.

**What is end-to-end encryption in your project?**
The file is encrypted in the sender's browser and decrypted in the receiver's browser. The server only stores unreadable data.

**Where is the key?**
In the link, after the `#`. Browsers don't send that part to the server, so AWS never receives it.

**Which algorithm, and why?**
AES-256 in GCM mode. It is a widely used standard, and GCM also detects tampering.

**Then why do you need a password as well?**
The password stops someone who only has the link. The server won't release the encrypted file without it.

**What happens if the key is lost?**
The file can't be recovered. That is the price of real end-to-end encryption.

**How does the Streamlit version work?**
Streamlit's server accepts extra routes, so I added my website and API to it. AWS is simulated there with Moto.

**What makes this project different from WeTransfer?**
Three things together: the server can't read the files, every deletion comes with a certificate that can be checked, and X-ray mode shows the cloud working live.

**How does the time capsule work?**
The server stores an opening time and refuses to release the encrypted file before it. Until then it doesn't reveal the file's name or size either.

**Can someone open it early by changing the clock on their computer?**
No. The check happens on the server with the server's clock.

**How does blowing out the fuse work?**
The browser measures how loud the microphone is. A loud, steady sound for 0.7 seconds counts as a breath, and my Python function then destroys the file. No sound is recorded or uploaded.

**What does the certificate prove?**
That this server deleted the file and confirmed it was gone from storage. It can't prove that nobody kept a downloaded copy.

**How does the signature work?**
The facts and a secret key go through HMAC-SHA256. Without the key nobody can make a valid signature, and changing one fact breaks it.

**What is a fingerprint?**
The SHA-256 hash of the encrypted file. The same bytes always give the same result, and a different file gives a different one.

**Is X-ray mode real or an animation?**
Real. Boto3 reports every AWS call and my code records the time. On my laptop and on Streamlit, AWS is simulated, and the panel says so.

**Why HMAC and not a public-key signature?**
It is simple and needs no extra library. The trade-off is that only my server can check certificates. AWS KMS would solve that.

**How do you handle a 1 GB file?**
In pieces. The browser encrypts 4 MB at a time and sends parts of 16 MB, so the whole file is never in memory. If one part fails, only that part is sent again.

**How do several files travel in one link?**
The browser packs them into a zip and encrypts it. The server sees one unreadable file and doesn't know how many files are inside.

**Could an attacker remove or swap pieces?**
No. Each piece is numbered and the last one is marked inside the encryption, so any change makes unlocking fail.

**What are the limitations?**
No user accounts, no virus scanning, and the cleanup scan would need an index at large scale.

## Five-minute demo

1. Open the home page, turn on **X-ray mode** (first icon at the top right) and drag in a file.
2. Set the fuse to **1 minute**, pick a box design, write a secret message, and strike the match to create the link. Point to *What the server stores*: the examiner sees the file name, the server sees scrambled text.
3. Open the download page. Show the message, download the file and send a reaction.
4. Open **My files** and show the live countdown and the reaction.
5. Go back to the download page and watch it burn. On the sender's page, X-ray mode shows `cleanup.py` destroying the file and the storage changing to *Nothing*.
6. Open the certificate and press **Try to forge it**.
7. Optional: send a second file with **Opens** set to *In 1 minute* and let the capsule open in front of the examiner.
8. Run `python -m pytest -v` to show all tests passing.
