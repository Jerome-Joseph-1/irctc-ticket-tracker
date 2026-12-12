import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import nextEnv from "@next/env";

/** Creates the local bucket. Hosted buckets are created in the Cloudflare dashboard. */
nextEnv.loadEnvConfig(process.cwd());
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
});
await s3.send(new CreateBucketCommand({ Bucket: process.env.S3_BUCKET })).catch((error) => {
  if (error.name !== "BucketAlreadyOwnedByYou") throw error;
});
console.log(`Bucket ${process.env.S3_BUCKET} ready`);
