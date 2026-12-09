import argparse
import json
import re
import urllib.error
import urllib.request


def check_url(base_url, path):
    url = base_url.rstrip("/") + path
    try:
        response = urllib.request.urlopen(url, timeout=10)
    except urllib.error.HTTPError as response:
        with response:
            content_type = response.headers.get("Content-Type", "")
            body = response.read()
            headers = dict(response.headers.items())
            return response.code, content_type, body, headers
    with response:
        content_type = response.headers.get("Content-Type", "")
        body = response.read()
        headers = dict(response.headers.items())
        return response.status, content_type, body, headers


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
        home_status, home_type, home_body, home_headers = check_url(args.base_url, "/")
        route_status, route_type, route_body, _ = check_url(args.base_url, "/doctors/1")
        health_status, health_type, health_body, _ = check_url(
            args.base_url,
            "/api/v1/health",
        )
        csrf_status, csrf_type, csrf_body, csrf_headers = check_url(
            args.base_url,
            "/api/v1/auth/csrf",
        )
        missing_api_status, missing_api_type, missing_api_body, _ = check_url(
            args.base_url,
            "/api/v1/__missing__",
        )
        missing_asset_status, _, missing_asset_body, _ = check_url(
            args.base_url,
            "/static/react/assets/__missing__.js",
        )
    except urllib.error.URLError as error:
        print("MediSlot HTTP smoke check failed: {}".format(error))
        raise SystemExit(1)

    if home_status != 200 or "text/html" not in home_type:
        print("MediSlot homepage smoke check failed.")
        raise SystemExit(1)
    if b'<div id="root"></div>' not in home_body:
        print("MediSlot React shell check failed.")
        raise SystemExit(1)
    if route_status != 200 or "text/html" not in route_type:
        print("MediSlot client-route refresh check failed.")
        raise SystemExit(1)
    if b'<div id="root"></div>' not in route_body:
        print("MediSlot client-route shell check failed.")
        raise SystemExit(1)
    if "script-src 'self'" not in home_headers.get("Content-Security-Policy", ""):
        print("MediSlot content security policy check failed.")
        raise SystemExit(1)
    if health_status != 200 or "application/json" not in health_type:
        print("MediSlot health smoke check failed.")
        raise SystemExit(1)
    if csrf_status != 200 or "application/json" not in csrf_type:
        print("MediSlot CSRF endpoint smoke check failed.")
        raise SystemExit(1)
    csrf = json.loads(csrf_body.decode("utf-8"))
    session_cookie = next(
        (
            value
            for name, value in csrf_headers.items()
            if name.lower() == "set-cookie"
        ),
        "",
    )
    if (
        not isinstance(csrf.get("csrf_token"), str)
        or not csrf["csrf_token"]
        or "httponly" not in session_cookie.lower()
        or "samesite=lax" not in session_cookie.lower()
    ):
        print("MediSlot session and CSRF smoke check failed.")
        raise SystemExit(1)
    if missing_api_status != 404 or "application/json" not in missing_api_type:
        print("MediSlot unknown API route check failed.")
        raise SystemExit(1)
    missing_api = json.loads(missing_api_body.decode("utf-8"))
    if missing_api.get("error", {}).get("code") != "not_found":
        print("MediSlot unknown API error check failed.")
        raise SystemExit(1)
    if missing_asset_status != 404 or b'<div id="root"></div>' in missing_asset_body:
        print("MediSlot missing asset fallback check failed.")
        raise SystemExit(1)

    asset_paths = re.findall(
        rb'(?:src|href)="(/static/react/assets/[^"]+)"',
        home_body,
    )
    if not any(path.endswith(b".js") for path in asset_paths):
        print("MediSlot React JavaScript asset reference is missing.")
        raise SystemExit(1)
    if not any(path.endswith(b".css") for path in asset_paths):
        print("MediSlot React stylesheet reference is missing.")
        raise SystemExit(1)
    for asset_path in asset_paths:
        asset_status, asset_type, _, _ = check_url(
            args.base_url,
            asset_path.decode("utf-8"),
        )
        if asset_status != 200 or "text/html" in asset_type:
            print("MediSlot React asset check failed: {}".format(asset_path.decode("utf-8")))
            raise SystemExit(1)

    health = json.loads(health_body.decode("utf-8"))
    if health != {"status": "ok"}:
        print("MediSlot health response check failed.")
        raise SystemExit(1)

    print("MediSlot HTTP smoke checks passed.")


if __name__ == "__main__":
    main()
