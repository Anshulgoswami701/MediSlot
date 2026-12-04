async function requestJson(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { Accept: "application/json", ...options.headers };
  const requestOptions = { ...options, method, headers };

  if (options.body && typeof options.body !== "string") {
    headers["Content-Type"] = "application/json";
    requestOptions.body = JSON.stringify(options.body);
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrfResponse = await fetch("/api/v1/auth/csrf", {
      headers: { Accept: "application/json" },
    });
    const csrfResult = await csrfResponse.json();
    if (!csrfResponse.ok) {
      throw new Error(csrfResult.error?.message || "Could not start a secure request.");
    }
    headers["X-CSRF-Token"] = csrfResult.csrf_token;
  }

  const response = await fetch(url, requestOptions);
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error?.message || "The request could not be completed.");
  }
  return result;
}

function showNotice(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("error-notice", isError);
  element.classList.toggle("success-notice", !isError && Boolean(message));
}
