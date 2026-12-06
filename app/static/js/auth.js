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

function getSecureRandomIndex(length) {
  if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
    throw new Error("Secure password suggestions are not supported by this browser.");
  }

  const range = 0x100000000;
  const limit = Math.floor(range / length) * length;
  const value = new Uint32Array(1);
  do {
    window.crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % length;
}

function createSuggestedPassword() {
  const uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lowercase = "abcdefghijklmnopqrstuvwxyz";
  const digits = "0123456789";
  const alphabet = uppercase + lowercase + digits;
  const password = [
    uppercase[getSecureRandomIndex(uppercase.length)],
    lowercase[getSecureRandomIndex(lowercase.length)],
    digits[getSecureRandomIndex(digits.length)],
  ];

  while (password.length < 16) {
    password.push(alphabet[getSecureRandomIndex(alphabet.length)]);
  }

  for (let index = password.length - 1; index > 0; index -= 1) {
    const swapIndex = getSecureRandomIndex(index + 1);
    [password[index], password[swapIndex]] = [password[swapIndex], password[index]];
  }

  return password.join("");
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("[data-auth-form]");
  const notice = document.querySelector("[data-form-notice]");
  const returnPath = getSafeReturnPath();

  document.querySelectorAll("[data-password-field]").forEach((field) => {
    const passwordInput = field.querySelector('input[name="password"]');
    const suggestButton = field.querySelector("[data-suggest-password]");
    const toggleButton = field.querySelector("[data-toggle-password]");
    const status = field.querySelector("[data-password-suggestion-status]");
    const passwordForm = field.closest("form");

    suggestButton.addEventListener("click", () => {
      status.classList.remove("error-notice");
      try {
        passwordInput.value = createSuggestedPassword();
        passwordInput.type = "text";
        toggleButton.textContent = "Hide password";
        toggleButton.setAttribute("aria-pressed", "true");
        status.textContent = "Suggested password shown. Copy or save it before continuing.";
        passwordInput.focus();
        passwordInput.select();
      } catch (error) {
        status.textContent = error.message;
        status.classList.add("error-notice");
      }
    });

    toggleButton.addEventListener("click", () => {
      const isVisible = passwordInput.type === "text";
      passwordInput.type = isVisible ? "password" : "text";
      toggleButton.textContent = isVisible ? "Show password" : "Hide password";
      toggleButton.setAttribute("aria-pressed", String(!isVisible));
      passwordInput.focus();
    });

    passwordInput.addEventListener("input", () => {
      status.textContent = "";
      status.classList.remove("error-notice");
    });

    passwordForm.addEventListener("reset", () => {
      passwordInput.type = "password";
      toggleButton.textContent = "Show password";
      toggleButton.setAttribute("aria-pressed", "false");
      status.textContent = "";
      status.classList.remove("error-notice");
    });
  });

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
      notice.classList.remove("error-notice");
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

        if (form.dataset.authForm === "password-reset-request") {
          notice.textContent = result.message;
          return;
        }

        if (form.dataset.authForm === "password-reset-confirm") {
          notice.textContent = result.message;
          form.hidden = true;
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
