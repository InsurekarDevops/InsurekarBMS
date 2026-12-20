import "server-only";
import crypto from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const ALLOWED_FOLDERS = [
  "deals",
  "underwriting",
  "tickets",
  "refunds",
  "expenses",
  "employees",
  "reimbursements",
  "general",
  "attendance",
] as const;

export type R2Folder = (typeof ALLOWED_FOLDERS)[number];

/** 4.5 MB limit for server-proxied multipart uploads (fits Vercel serverless body limit). */
export const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/plain",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".csv",
  ".txt",
]);

let cachedClient: S3Client | null = null;

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new Error("Document storage is not configured. Please contact support.");
  }

  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

function getR2Client(): { client: S3Client; bucket: string } {
  const { accountId, accessKeyId, secretAccessKey, bucketName } = getR2Config();
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }
  return { client: cachedClient, bucket: bucketName };
}

export function getR2BucketName(): string {
  return getR2Config().bucketName;
}

/**
 * Strips directory components and unsafe characters so filenames cannot
 * perform path traversal or header injection.
 */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "document";
  const cleaned = base
    .replace(/\.\./g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 120);
  return cleaned || "document";
}

export function isAllowedFolder(value: string): value is R2Folder {
  return (ALLOWED_FOLDERS as readonly string[]).includes(value);
}

export function isAllowedContentType(mime: string, fileName: string): boolean {
  const normalizedMime = mime.trim().toLowerCase().split(";")[0];
  const extMatch = fileName
    .trim()
    .toLowerCase()
    .match(/\.[a-z0-9]+$/);
  const ext = extMatch ? extMatch[0] : "";

  if (normalizedMime && ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return true;
  }
  if ((!normalizedMime || normalizedMime === "application/octet-stream") && ext) {
    return ALLOWED_EXTENSIONS.has(ext);
  }
  return false;
}

export function buildR2ObjectKey(folder: R2Folder, entityId: string, fileName: string): string {
  const safeEntity = entityId.replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeEntity) {
    throw new Error("Validation: Invalid entity identifier for storage key.");
  }
  const safeName = sanitizeFileName(fileName);
  const unique = crypto.randomUUID().slice(0, 8);
  return `${folder}/${safeEntity}/${Date.now()}-${unique}-${safeName}`;
}

export function isValidR2Key(key: string): boolean {
  if (!key || key.includes("..") || key.startsWith("/")) return false;
  const prefix = key.split("/")[0] ?? "";
  return isAllowedFolder(prefix) && key.split("/").length >= 3;
}

export async function uploadObjectToR2(params: {
  key: string;
  body: Buffer | Uint8Array;
  contentType: string;
}): Promise<{ bucket: string; key: string }> {
  const { client, bucket } = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.body,
      ContentType: params.contentType || "application/octet-stream",
    }),
  );
  return { bucket, key: params.key };
}

export async function getPresignedUploadUrl(params: {
  key: string;
  contentType: string;
  expiresIn?: number;
}): Promise<{ url: string; bucket: string; key: string }> {
  const { client, bucket } = getR2Client();
  const cmd = new PutObjectCommand({
    Bucket: bucket,
    Key: params.key,
    ContentType: params.contentType || "application/octet-stream",
  });
  const url = await getSignedUrl(client, cmd, {
    expiresIn: params.expiresIn ?? 300,
  });
  return { url, bucket, key: params.key };
}

const INLINE_CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};

/** Infers an inline browser-safe Content-Type from a file extension. */
export function inferInlineContentType(fileName?: string): string | undefined {
  if (!fileName) return undefined;
  const match = fileName
    .trim()
    .toLowerCase()
    .match(/\.[a-z0-9]+$/);
  return match ? INLINE_CONTENT_TYPES[match[0]] : undefined;
}

export async function getPresignedDownloadUrl(params: {
  key: string;
  fileName?: string;
  inline?: boolean;
  expiresIn?: number;
}): Promise<string> {
  const { client, bucket } = getR2Client();
  const safeName = params.fileName ? sanitizeFileName(params.fileName) : undefined;
  const disposition = safeName
    ? `${params.inline ? "inline" : "attachment"}; filename="${safeName}"`
    : undefined;
  const responseContentType = params.inline ? inferInlineContentType(safeName) : undefined;

  const cmd = new GetObjectCommand({
    Bucket: bucket,
    Key: params.key,
    ...(disposition ? { ResponseContentDisposition: disposition } : {}),
    ...(responseContentType ? { ResponseContentType: responseContentType } : {}),
  });

  return getSignedUrl(client, cmd, {
    expiresIn: params.expiresIn ?? 300,
  });
}

export async function getObjectFromR2(key: string): Promise<{
  buffer: Buffer;
  contentType: string | undefined;
}> {
  const { client, bucket } = getR2Client();
  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
  if (!res.Body) {
    throw new Error("Not found: Document file is unavailable.");
  }
  const bytes = await res.Body.transformToByteArray();
  return {
    buffer: Buffer.from(bytes),
    contentType: res.ContentType,
  };
}

export async function getObjectBufferFromR2(key: string): Promise<Buffer> {
  const { buffer } = await getObjectFromR2(key);
  return buffer;
}

export async function deleteObjectFromR2(key: string): Promise<void> {
  const { client, bucket } = getR2Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}
