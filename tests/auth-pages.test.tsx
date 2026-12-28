import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand", () => ({ Brand: () => <span>Gymora</span> }));
import { LoginForm } from "@/components/auth/login-form";
import { RegisterScreen } from "@/components/auth/register-screen";
import { authContext, authLink } from "@/lib/auth-context";

describe("Why somebody is on the account pages", () => {
  it("recognises studios and scanned check-in codes, and keeps the target", () => {
    expect(authContext({ next: "/partners/onboarding" })).toMatchObject({ purpose: "studio", next: "/partners/onboarding" });
    expect(authContext({ next: "/member/activity?code=abc" })).toMatchObject({ purpose: "checkin" });
    expect(authContext({ next: "/member/activity" })).toMatchObject({ purpose: "member" });
    expect(authContext({ mode: "reset", error: "callback" })).toEqual({ next: "", purpose: "member", reset: true, linkFailed: true });
    expect(authLink("/registrieren", "/member/activity?code=a b")).toBe("/registrieren?next=%2Fmember%2Factivity%3Fcode%3Da%20b");
    expect(authLink("/login", "")).toBe("/login");
  });
  it("never leads to another site", () => {
    for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", ["/a", "/b"], undefined]) expect(authContext({ next }).next).toBe("");
  });
});

describe("Account pages", () => {
  const login = (props = {}) => renderToStaticMarkup(<LoginForm next="" purpose="member" reset={false} linkFailed={false} configured {...props} />);
  const register = (props = {}) => renderToStaticMarkup(<RegisterScreen next="" purpose="member" configured salesOpen={false} {...props} />);
  it("offers the other page with the same target", () => {
    expect(login({ next: "/partners/onboarding", purpose: "studio" })).toContain('href="/registrieren?next=%2Fpartners%2Fonboarding"');
    expect(register({ next: "/partners/onboarding", purpose: "studio" })).toContain('href="/login?next=%2Fpartners%2Fonboarding"');
  });
  it("explains a failed link and asks only for the address when resetting", () => {
    expect(login({ linkFailed: true })).toMatch(/schon benutzt/);
    const reset = login({ reset: true, linkFailed: true });
    expect(reset).toMatch(/im selben Browser/);
    expect(reset).not.toContain('type="password"');
  });
  it("says that nothing can be booked yet, except to studios", () => {
    expect(register()).toMatch(/noch nicht buchbar/);
    expect(register({ salesOpen: true })).not.toMatch(/noch nicht buchbar/);
    expect(register({ purpose: "studio" })).not.toMatch(/noch nicht buchbar/);
  });
  it("lets password managers and the browser help", () => {
    expect(login()).toContain('autoComplete="current-password"');
    expect(register()).toMatch(/autoComplete="new-password"[^>]*minLength="12"/);
  });
});
