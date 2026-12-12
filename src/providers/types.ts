import type { z } from "zod";

/** One ticket type. Registered in `src/providers/index.ts`. Core code never imports a provider directly. */
export interface Provider {
  kind: string;
  label: string;
  /** Provider-specific fields stored in `details`. */
  details: z.ZodType<Record<string, unknown>>;
}
