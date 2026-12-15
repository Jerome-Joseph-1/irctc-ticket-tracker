import { e2eEnv } from "../playwright.config";
import { reset } from "../test/reset";

export default async function setup() {
  await reset(e2eEnv, e2eEnv.BETTER_AUTH_URL);
}
