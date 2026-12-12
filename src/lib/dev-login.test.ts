import { describe, expect, it } from "vitest";
import { createAuth } from "@/lib/auth";
import { isDevLoginEnabled } from "@/lib/dev-login";

const local = { DEV_LOGIN: "true", NODE_ENV: "development" };

describe("dev login guard (T-30)", () => {
  it("is on only for local development with DEV_LOGIN=true", () => {
    expect(isDevLoginEnabled(local)).toBe(true);
    expect(isDevLoginEnabled({ ...local, NODE_ENV: "test" })).toBe(true);
  });

  it.each([
    ["DEV_LOGIN unset", { NODE_ENV: "development" }],
    ["DEV_LOGIN not exactly true", { ...local, DEV_LOGIN: "1" }],
    ["production build", { ...local, NODE_ENV: "production" }],
    ["on Vercel", { ...local, VERCEL: "1" }],
    ["Vercel preview in development mode", { ...local, VERCEL: "1", NODE_ENV: "development" }],
    ["production on Vercel", { ...local, NODE_ENV: "production", VERCEL: "1" }],
  ])("is off when %s", (_, env) => {
    expect(isDevLoginEnabled(env)).toBe(false);
  });

  const signUp = (env: Record<string, string>) =>
    createAuth(env).handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "a@dev.local", password: "password123", name: "a" }),
      }),
    );

  it.each([
    ["on Vercel", { ...local, VERCEL: "1" }],
    ["in production", { ...local, NODE_ENV: "production" }],
  ])("refuses password sign-up %s", async (_, env) => {
    const response = await signUp(env);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
  });
});
