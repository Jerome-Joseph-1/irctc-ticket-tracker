import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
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
    plugins: [bearer()], // native shells send the session token instead of a cookie
    // Serverless instances share no memory, so sign-in limits are counted in Postgres.
    rateLimit: { storage: "database" },
  });
}

export const auth = createAuth();
