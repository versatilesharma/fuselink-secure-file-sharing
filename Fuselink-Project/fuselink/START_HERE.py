"""Start Fuselink. Open this file in VS Code and press the Run button.

The first time, it creates a private Python environment and installs the
libraries, which takes a few minutes and needs internet. After that it starts
in seconds and opens the website in your browser.
"""

import os
import socket
import subprocess
import sys
import threading
import time
import venv
import webbrowser
from pathlib import Path

PROJECT = Path(__file__).resolve().parent
ENVIRONMENT = PROJECT / ".venv"
PYTHON = ENVIRONMENT / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REQUIREMENTS = PROJECT / "requirements.txt"
INSTALLED = ENVIRONMENT / "installed.txt"  # a copy of what was last installed
PORT = int(os.environ.get("PORT", "8000"))


def works(python):
    """An environment copied from another folder or computer may be broken."""
    try:
        return subprocess.run([python, "-c", ""], capture_output=True).returncode == 0
    except OSError:
        return False


def prepare():
    if not works(PYTHON):
        print("Setting up for the first time...", flush=True)
        venv.create(ENVIRONMENT, clear=True, with_pip=True)
    wanted = REQUIREMENTS.read_text(encoding="utf-8")
    if not INSTALLED.exists() or INSTALLED.read_text(encoding="utf-8") != wanted:
        print("Installing the libraries. This can take a few minutes...", flush=True)
        subprocess.run(
            [PYTHON, "-m", "pip", "install", "-q", "--disable-pip-version-check"]
            + ["-r", REQUIREMENTS],
            check=True,
        )
        INSTALLED.write_text(wanted, encoding="utf-8")


def is_running():
    with socket.socket() as probe:
        probe.settimeout(1)
        return probe.connect_ex(("127.0.0.1", PORT)) == 0


def open_when_ready():
    for _ in range(120):
        if is_running():
            webbrowser.open(f"http://localhost:{PORT}")
            return
        time.sleep(0.5)


def main():
    missing = [f for f in ("requirements.txt", "run_local.py", "backend") if not (PROJECT / f).exists()]
    if missing:
        sys.exit(f"Missing: {', '.join(missing)}. Unzip the whole project again.")
    if sys.version_info < (3, 10):
        sys.exit("Python 3.10 or newer is needed.")
    if not is_running():
        try:
            prepare()
        except subprocess.CalledProcessError:
            sys.exit("The libraries could not be installed. Check the internet and try again.")
        threading.Thread(target=open_when_ready, daemon=True).start()
    try:
        subprocess.run([PYTHON, PROJECT / "run_local.py"], cwd=PROJECT)
    except KeyboardInterrupt:
        print("\nFuselink has stopped.")


if __name__ == "__main__":
    main()
