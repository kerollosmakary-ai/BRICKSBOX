import fs from "fs";
import { objectStorageClient } from "./replit_integrations/object_storage/objectStorage";

function getPublicAudioBucketAndPrefix(): { bucketName: string; prefix: string } | null {
  const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
  const paths = pathsStr.split(",").map((p) => p.trim()).filter(Boolean);
  if (!paths.length) return null;

  const searchPath = paths[0];
  const parts = searchPath.replace(/^\//, "").split("/");
  if (parts.length < 1) return null;

  const bucketName = parts[0];
  const prefix = parts.slice(1).join("/");
  return { bucketName, prefix };
}

function getObjectName(prefix: string, filename: string): string {
  return prefix ? `${prefix}/audio/${filename}` : `audio/${filename}`;
}

/**
 * Uploads an audio file to cloud storage and returns the persistent URL for the file.
 * Tries to make the object publicly accessible via GCS ACL so the URL works directly
 * in the browser. Falls back to the app-proxy URL if the bucket uses uniform access.
 * Throws on upload failure.
 */
export async function uploadAudioToCloud(localFilePath: string, filename: string): Promise<string> {
  const info = getPublicAudioBucketAndPrefix();
  if (!info) throw new Error("Object storage not configured (PUBLIC_OBJECT_SEARCH_PATHS not set)");

  const { bucketName, prefix } = info;
  const objectName = getObjectName(prefix, filename);
  const contentType = filename.endsWith(".mp3") ? "audio/mpeg" : "audio/wav";

  const bucket = objectStorageClient.bucket(bucketName);
  const file = bucket.file(objectName);

  await file.save(fs.readFileSync(localFilePath), {
    contentType,
    metadata: { cacheControl: "public, max-age=31536000" },
  });

  // Try to make the file publicly readable so the GCS URL works directly in browsers
  try {
    await file.makePublic();
    return `https://storage.googleapis.com/${bucketName}/${objectName}`;
  } catch {
    // Bucket uses uniform access or other restriction — serve through app proxy instead
    console.log(`[cloud] makePublic failed for ${filename}, using app proxy URL`);
    return `/audio/${filename}`;
  }
}

export async function getAudioFromCloud(filename: string): Promise<{
  stream: NodeJS.ReadableStream;
  contentType: string;
} | null> {
  const info = getPublicAudioBucketAndPrefix();
  if (!info) return null;

  const { bucketName, prefix } = info;
  const objectName = getObjectName(prefix, filename);

  const bucket = objectStorageClient.bucket(bucketName);
  const file = bucket.file(objectName);

  const [exists] = await file.exists();
  if (!exists) return null;

  const [metadata] = await file.getMetadata();
  const contentType = (metadata.contentType as string) || (filename.endsWith(".mp3") ? "audio/mpeg" : "audio/wav");
  const stream = file.createReadStream();
  return { stream, contentType };
}

export async function deleteAudioFromCloud(audioUrl: string): Promise<void> {
  const info = getPublicAudioBucketAndPrefix();
  if (!info) return;

  const { bucketName, prefix } = info;

  // Extract filename from either a GCS URL or an app proxy URL
  let filename: string;
  if (audioUrl.startsWith("https://storage.googleapis.com/")) {
    const gcsPrefix = `https://storage.googleapis.com/${bucketName}/`;
    const objectName = audioUrl.startsWith(gcsPrefix) ? audioUrl.slice(gcsPrefix.length) : null;
    if (!objectName) return;
    filename = objectName.split("/").pop() ?? "";
  } else {
    filename = audioUrl.split("/").pop() ?? "";
  }

  if (!filename) return;

  const objectName = getObjectName(prefix, filename);

  try {
    const bucket = objectStorageClient.bucket(bucketName);
    await bucket.file(objectName).delete({ ignoreNotFound: true });
  } catch (err) {
    console.error(`[cloud] Failed to delete ${filename}:`, err);
  }
}

export async function downloadAudioFromCloudByUrl(audioUrl: string): Promise<{ buffer: Buffer; filename: string } | null> {
  const info = getPublicAudioBucketAndPrefix();
  if (!info) return null;

  const { bucketName, prefix } = info;

  // Extract filename from either a GCS URL or an app proxy URL
  let filename: string;
  if (audioUrl.startsWith("https://storage.googleapis.com/")) {
    filename = audioUrl.split("/").pop() ?? "";
  } else {
    filename = audioUrl.split("/").pop() ?? "";
  }

  if (!filename) return null;

  const objectName = getObjectName(prefix, filename);

  const bucket = objectStorageClient.bucket(bucketName);
  const file = bucket.file(objectName);

  const [exists] = await file.exists();
  if (!exists) return null;

  const [contents] = await file.download();
  return { buffer: contents, filename };
}

export function isCloudStorageConfigured(): boolean {
  const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
  return pathsStr.trim().length > 0;
}
