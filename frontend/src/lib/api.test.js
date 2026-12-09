import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_EXPIRED_EVENT, ApiError, requestJson } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => typeof payload === "string" ? payload : JSON.stringify(payload),
  };
}

describe("requestJson", () => {
  it("sends same-origin GET requests with JSON accept headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ status: "ok" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("/api/v1/health")).resolves.toEqual({ status: "ok" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toEqual(expect.objectContaining({
      method: "GET",
      credentials: "same-origin",
    }));
    expect(fetchMock.mock.calls[0][1].headers.get("Accept")).toBe("application/json");
  });

  it("fetches a CSRF token and serializes mutation bodies", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ csrf_token: "csrf-value" }))
      .mockResolvedValueOnce(response({ message: "ok" }));
    vi.stubGlobal("fetch", fetchMock);

    await requestJson("/api/v1/auth/logout", {
      method: "POST",
      body: { reason: "user_action" },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/csrf");
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toBe("/api/v1/auth/logout");
    expect(options.headers.get("X-CSRF-Token")).toBe("csrf-value");
    expect(options.headers.get("Content-Type")).toBe("application/json");
    expect(options.body).toBe(JSON.stringify({ reason: "user_action" }));
  });

  it("normalizes the server error payload and keeps field errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      response({
        error: {
          code: "validation_error",
          message: "Correct the highlighted fields.",
          fields: { email: "Enter a valid email address." },
        },
      }, 400),
    ));

    await expect(requestJson("/api/v1/auth/me")).rejects.toMatchObject({
      name: "ApiError",
      status: 400,
      code: "validation_error",
      message: "Correct the highlighted fields.",
      fields: { email: "Enter a valid email address." },
    });
  });

  it("announces expired sessions but ignores expected unauthenticated responses", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ error: { code: "unauthorized" } }, 401))
      .mockResolvedValueOnce(response({ csrf_token: "csrf-value" }))
      .mockResolvedValueOnce(response({ error: { code: "invalid_credentials" } }, 401))
      .mockResolvedValueOnce(response({ error: { code: "unauthorized" } }, 401));
    const expiredHandler = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, expiredHandler);
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("/api/v1/appointments")).rejects.toBeInstanceOf(ApiError);
    await expect(requestJson("/api/v1/auth/login", { method: "POST" })).rejects.toBeInstanceOf(ApiError);
    await expect(requestJson("/api/v1/auth/me")).rejects.toBeInstanceOf(ApiError);

    expect(expiredHandler).toHaveBeenCalledTimes(1);
    window.removeEventListener(AUTH_EXPIRED_EVENT, expiredHandler);
  });

  it("does not send a mutation when the CSRF request fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({ error: { code: "unavailable", message: "CSRF unavailable." } }, 503),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("/api/v1/appointments", {
      method: "POST",
      body: { doctor_id: 1 },
    })).rejects.toBeInstanceOf(ApiError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/csrf");
  });

  it("reports invalid JSON instead of returning a success-shaped fallback", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response("not-json")));

    await expect(requestJson("/api/v1/health")).rejects.toMatchObject({
      code: "invalid_json_response",
      status: 200,
    });
  });

  it("rejects cross-origin and non-API paths before sending a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestJson("https://example.test/api/v1/auth/logout", {
      method: "POST",
    })).rejects.toThrow("same-origin /api/v1/");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
