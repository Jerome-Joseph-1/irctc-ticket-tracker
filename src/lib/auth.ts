import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { isDevLoginEnabled } from "@/lib/dev-login";

export function createAuth(env: Record<string, string | undefined> = process.env) {
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
    : undefined;

  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    socialProviders: google,
    emailAndPassword: { enabled: isDevLoginEnabled(env) },
  });
}

export const auth = createAuth();
