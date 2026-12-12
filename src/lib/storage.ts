import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let client: S3Client | undefined;

/** R2 in production, any S3-compatible server locally. */
function s3() {
  client ??= new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "auto",
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
    // R2 and presigned browser uploads do not use the SDK's default request checksums.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

const Bucket = () => process.env.S3_BUCKET!;

/** Every object lives under its owner's id. */
export const documentKey = (userId: string, sha256: string) => `users/${userId}/${sha256}.pdf`;

export const UPLOAD_SECONDS = 600;
export const DOWNLOAD_SECONDS = 60;

export const presignUpload = (key: string, sizeBytes: number) =>
  getSignedUrl(s3(), new PutObjectCommand({ Bucket: Bucket(), Key: key, ContentType: "application/pdf", ContentLength: sizeBytes }), {
    expiresIn: UPLOAD_SECONDS,
  });

export const presignDownload = (key: string) =>
  getSignedUrl(s3(), new GetObjectCommand({ Bucket: Bucket(), Key: key, ResponseContentType: "application/pdf" }), {
    expiresIn: DOWNLOAD_SECONDS,
  });

export async function readObject(key: string): Promise<Uint8Array | null> {
  try {
    const result = await s3().send(new GetObjectCommand({ Bucket: Bucket(), Key: key }));
    return await result.Body!.transformToByteArray();
  } catch (error) {
    if (error instanceof NoSuchKey) return null;
    throw error;
  }
}

export const deleteObject = (key: string) => s3().send(new DeleteObjectCommand({ Bucket: Bucket(), Key: key }));
