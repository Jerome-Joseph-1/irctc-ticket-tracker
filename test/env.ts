/** Settings for the test runs: a test database and bucket, and username + password sign-in. */
export const testEnv = {
  NODE_ENV: "test" as const,
  DEV_LOGIN: "true",
  BETTER_AUTH_SECRET: "test-secret-at-least-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:3000",
  NEXT_PUBLIC_API_URL: "http://localhost:3000",
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://app:app@localhost:5432/tickets_test",
  S3_ENDPOINT: process.env.TEST_S3_ENDPOINT ?? "http://127.0.0.1:4566",
  S3_REGION: "us-east-1",
  S3_BUCKET: "tickets-test",
  S3_ACCESS_KEY_ID: "test",
  S3_SECRET_ACCESS_KEY: "test",
};
