import type { TestProject } from "vitest/node";
import type { testEnv } from "./env";
import { reset } from "./reset";

export default async function setup(project: TestProject) {
  await reset(project.config.env as typeof testEnv);
}
