from flask import request

from app.api.responses import api_error


def json_object():
    if not request.is_json:
        return None, api_error(400, "invalid_json", "Send the request body as JSON.")
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return None, api_error(400, "invalid_json", "The JSON body must be an object.")
    return data, None
