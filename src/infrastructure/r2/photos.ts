import {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requiredEnv } from "@/infrastructure/config";
import { getR2Client } from "./client";
import type { PhotoRecord } from "@/modules/photos/types";

function client() {
  const r2 = getR2Client();
  if (!r2) throw Error("Storage unavailable");
  return r2;
}
function object(Key: string) {
  return { Bucket: requiredEnv("R2_BUCKET_NAME"), Key };
}
export function signUpload(
  p: PhotoRecord,
  expiresIn: number,
  contentMD5: string,
) {
  return getSignedUrl(
    client(),
    new PutObjectCommand({
      ...object(p.originalKey),
      ContentLength: p.byteSize,
      ContentType: p.mediaType,
      ContentMD5: contentMD5,
    }),
    {
      expiresIn,
      signableHeaders: new Set([
        "content-type",
        "content-length",
        "content-md5",
      ]),
    },
  );
}
export function signView(key: string, expiresIn: number) {
  return getSignedUrl(client(), new GetObjectCommand(object(key)), {
    expiresIn,
  });
}
export async function uploaded(p: PhotoRecord) {
  const h = await client().send(new HeadObjectCommand(object(p.originalKey)));
  return h.ContentLength === p.byteSize && h.ContentType === p.mediaType;
}
export async function original(p: PhotoRecord) {
  const r = await client().send(new GetObjectCommand(object(p.originalKey)), {
    abortSignal: AbortSignal.timeout(20000),
  });
  if (!r.Body || r.ContentLength !== p.byteSize) {
    if (r.Body && "destroy" in r.Body) r.Body.destroy();
    throw Error("Invalid object");
  }
  return Buffer.from(await r.Body.transformToByteArray());
}
export async function putImage(key: string, Body: Buffer) {
  await client().send(
    new PutObjectCommand({
      ...object(key),
      Body,
      ContentType: "image/webp",
      CacheControl: "private, no-store",
    }),
    { abortSignal: AbortSignal.timeout(20000) },
  );
}
export async function removeImage(key: string) {
  await client().send(new DeleteObjectCommand(object(key)), {
    abortSignal: AbortSignal.timeout(20000),
  });
}
