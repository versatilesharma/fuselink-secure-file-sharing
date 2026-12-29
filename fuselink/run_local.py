"""Run the whole project on a laptop. No AWS account needed.

    python run_local.py

Moto imitates S3 and DynamoDB, and Flask takes the place of API Gateway by
passing each request to the same Lambda functions that are deployed to AWS.
Everything is kept in memory, so stopping the program erases all files.
"""

import base64
import logging
import os
import socket
import sys
import threading

import local_aws
from flask import Flask, Response, request
from moto.server import ThreadedMotoServer

WEB_PORT = int(os.environ.get("PORT", "8000"))
AWS_PORT = int(os.environ.get("AWS_PORT", "5001"))

local_aws.configure(AWS_ENDPOINT_URL=f"http://127.0.0.1:{AWS_PORT}")


def create_app():
    app = Flask(__name__, static_folder=None)

    def connect(method, path, module):
        handler = local_aws.load_handler(module)

        def view(**path_parameters):
            event = local_aws.make_event(
                request.path,
                request.headers,
                request.get_data(as_text=True),
                path_parameters,
            )
            result = handler(event, None)
            body = result["body"]
            if result.get("isBase64Encoded"):
                body = base64.b64decode(body)
            return Response(body, result["statusCode"], result["headers"])

        rule = path.replace("{", "<").replace("}", ">")
        app.add_url_rule(rule, f"{method} {path}", view, methods=[method])

    for route in local_aws.ROUTES:
        connect(*route)
    connect("GET", "/", "website")
    connect("GET", "/{path:page}", "website")
    return app


def port_in_use(port):
    with socket.socket() as probe:
        probe.settimeout(1)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def check_ports():
    """Explain the problem clearly if the project is started twice."""
    if port_in_use(WEB_PORT) and port_in_use(AWS_PORT):
        sys.exit(
            f"\n  Fuselink is already running. Open http://localhost:{WEB_PORT}\n"
            "  To restart it, press Ctrl+C in the other terminal first.\n"
        )
    for name, port in (("PORT", WEB_PORT), ("AWS_PORT", AWS_PORT)):
        if port_in_use(port):
            sys.exit(
                f"\n  Another program is using port {port}. Close it, or set the\n"
                f"  {name} environment variable to a free port number.\n"
            )


def main():
    check_ports()
    logging.basicConfig(level=logging.WARNING, format="%(message)s")
    logging.getLogger("fuselink").setLevel(logging.INFO)
    logging.getLogger("werkzeug").setLevel(logging.ERROR)  # hide request logs

    ThreadedMotoServer(ip_address="127.0.0.1", port=AWS_PORT, verbose=False).start()
    local_aws.create_resources()
    threading.Thread(target=local_aws.run_cleanup_forever, daemon=True).start()

    print("\n  Fuselink is running")
    print(f"  Open  http://localhost:{WEB_PORT}  in your browser")
    print("  Press Ctrl+C to stop\n")
    create_app().run(host="127.0.0.1", port=WEB_PORT, threaded=True)


if __name__ == "__main__":
    main()
