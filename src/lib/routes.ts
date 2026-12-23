import { and, eq, inArray } from "drizzle-orm";
import type { Route, RouteLookup } from "@/lib/api/schemas";
import { db } from "@/lib/db";
import { routes } from "@/lib/db/schema";
import { report } from "@/lib/report";
import { getProvider } from "@/providers";
import type { RouteSource, Track } from "@/providers/types";

type Row = typeof routes.$inferSelect;

/** Tracks hardly change: a stored route is asked for again upstream after 30 days. */
const FRESH_MS = 30 * 24 * 60 * 60 * 1000;

const toRoute = ({ kind, serviceNumber, data, fetchedAt }: Row): Route => ({
  kind,
  serviceNumber,
  ...((data as Track | null) ?? { path: null, places: [] }),
  fetchedAt: fetchedAt.toISOString(),
});

async function refresh(kind: string, serviceNumber: string, source: RouteSource, stored?: Row) {
  try {
    const values = { data: await source(serviceNumber), fetchedAt: new Date() };
    const [row] = await db
      .insert(routes)
      .values({ kind, serviceNumber, ...values })
      .onConflictDoUpdate({ target: [routes.kind, routes.serviceNumber], set: values })
      .returning();
    return row;
  } catch (error) {
    report(error, `routes ${kind}`);
    return stored; // an older copy beats none while the source is down
  }
}

/** Routes shared by all users, fetched from the provider's source when missing or 30 days old. */
export async function lookupRoutes({ kind, serviceNumbers }: RouteLookup): Promise<Route[]> {
  const source = await getProvider(kind)?.routes?.();
  if (!source) return [];
  const numbers = [...new Set(serviceNumbers)];
  const rows = await db
    .select()
    .from(routes)
    .where(and(eq(routes.kind, kind), inArray(routes.serviceNumber, numbers)));
  const stored = new Map(rows.map((row) => [row.serviceNumber, row]));
  const found = await Promise.all(
    numbers.map((n) => {
      const row = stored.get(n);
      return row && Date.now() - row.fetchedAt.getTime() < FRESH_MS ? row : refresh(kind, n, source, row);
    }),
  );
  return found.filter((row) => row !== undefined).map(toRoute);
}
