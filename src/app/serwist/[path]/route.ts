import { randomUUID } from "node:crypto";
import { createSerwistRoute } from "@serwist/turbopack";

const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
  // The default list leaves out .mjs, which is how the PDF reader's worker is bundled.
  globPatterns: [".next/static/**/*.{js,mjs,css,png,svg,webp,ico,json,woff2}", "public/**/*"],
  globIgnores: ["**/maplibre-gl-worker-dev.*"], // bundled with the map library, never used
  additionalPrecacheEntries: ["/", "/sign-in"].map((url) => ({ url, revision })),
});
