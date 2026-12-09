import { describe, expect, it } from "vitest";
import { authLink, getSafeReturnPath } from "./returnUrl";

describe("auth return URLs", () => {
  it("keeps same-origin paths and rejects external or malformed destinations", () => {
    expect(getSafeReturnPath("/dashboard/patient?tab=upcoming#appointments"))
      .toBe("/dashboard/patient?tab=upcoming#appointments");
    expect(getSafeReturnPath("https://example.test/")).toBeNull();
    expect(getSafeReturnPath("//example.test/")).toBeNull();
    expect(getSafeReturnPath("/\\\\example.test/")).toBeNull();
    expect(getSafeReturnPath(undefined)).toBeNull();
  });

  it("encodes only a validated return path into auth links", () => {
    expect(authLink("/login", "/dashboard/patient?tab=upcoming"))
      .toBe("/login?next=%2Fdashboard%2Fpatient%3Ftab%3Dupcoming");
    expect(authLink("/login", "https://example.test/")).toBe("/login");
  });
});
