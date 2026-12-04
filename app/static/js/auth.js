async function fetchCsrfToken() {
  const response = await fetch("/api/v1/auth/csrf", {
    headers: { Accept: "application/json" },
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error?.message || "Could not start a secure request.");
  }
  return result.csrf_token;
}

function getSafeReturnPath() {
  const requestedPath = new URLSearchParams(window.location.search).get("next");
  if (!requestedPath || !requestedPath.startsWith("/") || requestedPath.startsWith("//")) {
    return null;
  }
  try {
    const destination = new URL(requestedPath, window.location.origin);
    if (destination.origin !== window.location.origin) return null;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("[data-auth-form]");
  const notice = document.querySelector("[data-form-notice]");
  const returnPath = getSafeReturnPath();

  if (returnPath) {
    document.querySelectorAll("[data-preserve-next]").forEach((link) => {
      const destination = new URL(link.href, window.location.origin);
      destination.searchParams.set("next", returnPath);
      link.href = destination;
    });
  }

  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      notice.textContent = "";
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true;

      try {
        const csrfToken = await fetchCsrfToken();
        const formData = new FormData(form);
        const payload = Object.fromEntries(formData.entries());
        const response = await fetch(form.dataset.endpoint, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken,
          },
          body: JSON.stringify(payload),
        });
        const result = await response.json();

        if (!response.ok) {
          notice.textContent = result.error?.message || "The request could not be completed.";
          notice.classList.add("error-notice");
          return;
        }

        if (form.dataset.authForm === "register") {
          const loginUrl = new URL("/login", window.location.origin);
          loginUrl.searchParams.set("registered", "1");
          if (returnPath) loginUrl.searchParams.set("next", returnPath);
          window.location.assign(loginUrl);
          return;
        }

        window.location.assign(returnPath || result.redirect_url);
      } catch (error) {
        notice.textContent = error.message || "A network error occurred. Try again.";
        notice.classList.add("error-notice");
      } finally {
        submit.disabled = false;
      }
    });
  }

  const logoutButton = document.querySelector("[data-logout]");
  if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
      const message = document.querySelector("[data-form-notice]");
      logoutButton.disabled = true;
      try {
        const csrfToken = await fetchCsrfToken();
        const response = await fetch("/api/v1/auth/logout", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "X-CSRF-Token": csrfToken,
          },
        });
        if (!response.ok) {
          const result = await response.json();
          throw new Error(result.error?.message || "Could not sign out.");
        }
        window.location.assign("/login");
      } catch (error) {
        message.textContent = error.message || "A network error occurred. Try again.";
        message.classList.add("error-notice");
        logoutButton.disabled = false;
      }
    });
  }
});
