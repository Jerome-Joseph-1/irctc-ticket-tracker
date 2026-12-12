import { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand, S3Client } from "@aws-sdk/client-s3";
import nextEnv from "@next/env";

/**
 * Creates the local bucket if it is missing and lets the app's origin (BETTER_AUTH_URL) upload and
 * download PDFs with presigned URLs. For R2, set the same CORS rule in the dashboard (README).
 */
nextEnv.loadEnvConfig(process.cwd());
const Bucket = process.env.S3_BUCKET;
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
});
await s3.send(new HeadBucketCommand({ Bucket })).catch(() => s3.send(new CreateBucketCommand({ Bucket })));
await s3.send(
  new PutBucketCorsCommand({
    Bucket,
    CORSConfiguration: {
      CORSRules: [
        {
          AllowedOrigins: [new URL(process.env.BETTER_AUTH_URL!).origin],
          AllowedMethods: ["GET", "PUT"],
          AllowedHeaders: ["content-type"],
          MaxAgeSeconds: 86400,
        },
      ],
    },
  }),
);
console.log(`Bucket ${Bucket} ready for ${new URL(process.env.BETTER_AUTH_URL!).origin}`);
