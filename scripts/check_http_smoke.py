import argparse
import json
import urllib.error
import urllib.request


def check_url(base_url, path):
    url = base_url.rstrip("/") + path
    with urllib.request.urlopen(url, timeout=10) as response:
        content_type = response.headers.get("Content-Type", "")
        body = response.read()
        return response.status, content_type, body


def main():
    parser = argparse.ArgumentParser(
        description="Run basic HTTP smoke checks against a running MediSlot server.",
    )
    parser.add_argument(
        "--base-url",
        default="http://127.0.0.1:8000",
        help="Public or local base URL for the running app.",
    )
    args = parser.parse_args()

    try:
        home_status, home_type, home_body = check_url(args.base_url, "/")
        health_status, health_type, health_body = check_url(
            args.base_url,
            "/api/v1/health",
        )
    except urllib.error.URLError as error:
        print("MediSlot HTTP smoke check failed: {}".format(error))
        raise SystemExit(1)

    if home_status != 200 or "text/html" not in home_type:
        print("MediSlot homepage smoke check failed.")
        raise SystemExit(1)
    if b"MediSlot" not in home_body:
        print("MediSlot homepage content check failed.")
        raise SystemExit(1)
    if health_status != 200 or "application/json" not in health_type:
        print("MediSlot health smoke check failed.")
        raise SystemExit(1)

    health = json.loads(health_body.decode("utf-8"))
    if health != {"status": "ok"}:
        print("MediSlot health response check failed.")
        raise SystemExit(1)

    print("MediSlot HTTP smoke checks passed.")


if __name__ == "__main__":
    main()
