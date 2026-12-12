import { irctc } from "./rail-in-irctc";
import type { Provider } from "./types";

export const providers: Provider[] = [irctc];

export const getProvider = (kind: string) => providers.find((p) => p.kind === kind);
