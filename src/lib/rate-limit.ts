import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { apiLimits } from "@/lib/db/schema";

/** Requests allowed per window, per user. */
export const LIMITS = {
  api: { max: 300, seconds: 60 },
  upload: { max: 60, seconds: 3600 },
} as const;

export type Rule = keyof typeof LIMITS;

/** Counts one request. Returns 0 when allowed, else the seconds until the window resets. */
export async function consume(userId: string, rule: Rule): Promise<number> {
  const { max, seconds } = LIMITS[rule];
  const expired = sql`${apiLimits.resetAt} <= now()`;
  const [row] = await db
    .insert(apiLimits)
    .values({ key: `${rule}:${userId}`, count: 1, resetAt: sql`now() + make_interval(secs => ${seconds})` })
    .onConflictDoUpdate({
      target: apiLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${apiLimits.count} + 1 end`,
        resetAt: sql`case when ${expired} then excluded.reset_at else ${apiLimits.resetAt} end`,
      },
    })
    .returning();
  return row.count > max ? Math.max(1, Math.ceil((row.resetAt.getTime() - Date.now()) / 1000)) : 0;
}
