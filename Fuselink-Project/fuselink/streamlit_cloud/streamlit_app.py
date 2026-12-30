"""The Streamlit version of Fuselink.

    streamlit run streamlit_cloud/streamlit_app.py

Streamlit owns the page and the server. The website and its API are added
under /site, and this page shows the website across the whole window.
"""

import json
import os
import re
import sys
from pathlib import Path

import streamlit as st

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "Fuselink-Project Final (2)" / "fuselink" / "streamlit_cloud"))

# Optional. Without it, certificates can't be checked after the app restarts.
try:
    os.environ["SIGNING_KEY"] = st.secrets["SIGNING_KEY"]
except (KeyError, FileNotFoundError):
    pass

import hosted  # noqa: E402  (starts the backend once)

FULL_WINDOW = """
<style>
  header[data-testid="stHeader"], footer { display: none; }
  [data-testid="stMainBlockContainer"] { max-width: none; padding: 0; }
  .stApp { background: #ffc629; }
  [data-testid="stIFrame"], .stApp iframe {
    position: fixed; inset: 0; width: 100%; height: 100%; border: 0; z-index: 10;
  }
</style>
"""


def page():
    st.set_page_config(page_title="Fuselink", page_icon="🔥", layout="wide")
    st.html(FULL_WINDOW)

    # A shared link looks like https://your-app.streamlit.app/?f=ID#KEY
    file_id = st.query_params.get("f", "")
    target = "site/home"
    if re.fullmatch(r"[A-Za-z0-9_-]{12}", file_id):
        target = f"site/f/{file_id}"
    elif "certificate" in st.query_params:
        target = "site/certificate"

    # Resolved from the address of this page, so it also works on servers
    # that add their own folder to the address.
    st.iframe(
        f"<script>location.replace(new URL({json.dumps(target)}, "
        "parent.location.href))</script>",
        height=900,
        alt="Fuselink website",
    )


app = st.App(page, routes=hosted.ROUTES)
