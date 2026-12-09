const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
export const AUTH_EXPIRED_EVENT = "medislot:auth-expired";

export class ApiError extends Error {
  constructor(message, { status = 0, code = "request_failed", fields = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function readJsonResponse(response) {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    if (!response.ok) {
      throw new ApiError(`The request failed (${response.status}).`, {
        status: response.status,
        code: "request_failed",
      });
    }

    throw new ApiError("The server returned an invalid JSON response.", {
      status: response.status,
      code: "invalid_json_response",
    });
  }
}

function throwResponseError(response, payload) {
  const error = payload?.error;
  throw new ApiError(
    typeof error?.message === "string"
      ? error.message
      : `The request failed (${response.status}).`,
    {
      status: response.status,
      code: typeof error?.code === "string" ? error.code : "request_failed",
      fields: error?.fields ?? null,
    },
  );
}

export async function fetchCsrfToken({ signal } = {}) {
  const response = await fetch("/api/v1/auth/csrf", {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    signal,
  });
  const payload = await readJsonResponse(response);

  if (!response.ok) {
    throwResponseError(response, payload);
  }
  if (typeof payload?.csrf_token !== "string" || !payload.csrf_token) {
    throw new ApiError("The server did not provide a CSRF token.", {
      status: response.status,
      code: "invalid_csrf_response",
    });
  }

  return payload.csrf_token;
}

export async function requestJson(url, options = {}) {
  if (typeof url !== "string" || !url.startsWith("/api/v1/") || url.startsWith("//")) {
    throw new TypeError("API requests must use a same-origin /api/v1/ path.");
  }

  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");

  let body = options.body;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const isBlob = typeof Blob !== "undefined" && body instanceof Blob;
  if (body && typeof body === "object" && !isFormData && !isBlob) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  if (MUTATING_METHODS.has(method)) {
    headers.set("X-CSRF-Token", await fetchCsrfToken({ signal: options.signal }));
  }

  const response = await fetch(url, {
    ...options,
    method,
    headers,
    body,
    credentials: options.credentials || "same-origin",
  });
  const payload = await readJsonResponse(response);

  if (!response.ok) {
    const requestPath = url.split("?")[0];
    if (
      response.status === 401
      && !["/api/v1/auth/me", "/api/v1/auth/login"].includes(requestPath)
      && typeof window !== "undefined"
    ) {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
    throwResponseError(response, payload);
  }

  return payload;
}
