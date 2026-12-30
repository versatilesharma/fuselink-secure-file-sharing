# Deploy to Streamlit Community Cloud

This puts the website online for free, with an address like `https://your-app.streamlit.app`. The Python code is the same. Amazon S3 and DynamoDB are still imitated in memory, as they are on your laptop.

## Try it on your laptop first (optional)

From the project folder, with the virtual environment you already have:

```
.venv\Scripts\python -m pip install -r streamlit_cloud/requirements.txt
.venv\Scripts\python -m streamlit run streamlit_cloud/streamlit_app.py
```

Open <http://localhost:8501>.

## Put it online

1. Create a GitHub account and a new **public** repository.
2. Upload everything inside the `fuselink` folder, **except `.venv`**. `README.md` and the `streamlit_cloud` folder must be at the top level of the repository.
3. Sign in at <https://share.streamlit.io> with GitHub and choose to create an app from your repository.
4. Set **Main file path** to `streamlit_cloud/streamlit_app.py`. If you uploaded the whole `fuselink` folder instead of its contents, use `fuselink/streamlit_cloud/streamlit_app.py`.
5. In **Advanced settings**, choose Python **3.13**.
6. In the same settings, add this line under **Secrets**, with your own long random text. It keeps old certificates valid when the app restarts:

   ```
   SIGNING_KEY = "paste-a-long-random-text-here"
   ```

   To make one, run `python -c "import secrets; print(secrets.token_hex(32))"`. Never upload this value to GitHub.
7. Press **Deploy** and wait for the libraries to install.

Then test it: send a file with a 1-minute fuse, open the link on your phone, download the file, and watch the link expire.

## What is different online

| | Laptop | Streamlit |
|---|---|---|
| Most data in one link | 1 GB | 100 MB |
| Share link | `/f/ID#key` | `/?f=ID#key` |
| How files travel | Directly to the storage simulator | Through one-time addresses on the same server |

## Limits to know about

- **Files don't last.** The app goes to sleep when nobody uses it, and restarts after updates. Both erase every file and all statistics. Certificates stay valid if you set `SIGNING_KEY`. Open the app a few minutes before your demo.
- **Keep time capsules short online.** A capsule sealed for days is lost if the app restarts before it opens. Use minutes in a demo.
- **Blowing out the fuse** needs a microphone. The browser asks for permission the first time. Test it on the online version before your demo. The button beside it always works.
- **It is a demonstration.** Anyone with the address can use it, so don't use it for important files.
- It relies on `st.App`, a recent Streamlit feature. It was tested on a local Streamlit server, including inside a frame with a different address, as hosted apps use, so test the online version early and keep the laptop version ready as a backup.

## What to say in the viva

"The website is hosted on Streamlit Community Cloud. The backend is written as AWS Lambda functions, and `template.yaml` describes the real AWS setup. In this online demo, S3 and DynamoDB are simulated with Moto, so it costs nothing."

Don't say that your files are stored in AWS unless you have also followed `DEPLOY_TO_AWS.md`.
