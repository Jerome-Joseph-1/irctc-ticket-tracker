type Env = Record<string, string | undefined>;

/**
 * Username + password sign-in exists only for local development and tests.
 * It can never be enabled on Vercel or in a production build.
 */
export function isDevLoginEnabled(env: Env = process.env): boolean {
  return env.DEV_LOGIN === "true" && env.NODE_ENV !== "production" && !env.VERCEL;
}

/** Dev usernames sign in as `<username>@dev.local`. */
export const devEmail = (username: string) => `${username.trim().toLowerCase()}@dev.local`;
