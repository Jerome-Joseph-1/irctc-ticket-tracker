import type { BookingInput } from "@/lib/api/schemas";
import { irctc } from "./rail-in-irctc";
import type { Provider, TextItem } from "./types";

export const providers: Provider[] = [irctc];

export const getProvider = (kind: string) => providers.find((p) => p.kind === kind);

/** Reads a ticket with the first provider that recognises it. Every field found is marked `extracted`. */
export function readTicket(items: TextItem[]): BookingInput | null {
  for (const provider of providers) {
    const fields = provider.parse?.(items);
    if (!fields) continue;
    const fieldSources = Object.fromEntries(Object.keys(fields).map((key) => [key, "extracted" as const]));
    return { kind: provider.kind, ...fields, fieldSources };
  }
  return null;
}
