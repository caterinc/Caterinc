// Upload de arquivo enviado pelo cliente (comprovante, anexo de suporte, etc).
// Vercel Blob quando configurado (produção); disco local em dev. Mesmo padrão
// já usado em src/app/api/payments/proof/route.ts, extraído pra reaproveitar.
import { randomUUID } from "crypto";

export const VALID_UPLOAD_EXTS = ["jpg", "jpeg", "png", "webp", "pdf"];
export const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;

const USE_BLOB = Boolean(process.env.BLOB_READ_WRITE_TOKEN);

async function saveLocal(file: File, ext: string, folder: string): Promise<string> {
  const { writeFile, mkdir } = await import("fs/promises");
  const { join } = await import("path");
  const uploadDir = join(process.cwd(), "public", "uploads", folder);
  await mkdir(uploadDir, { recursive: true });
  const filename = `${randomUUID()}.${ext}`;
  const bytes = await file.arrayBuffer();
  await writeFile(join(uploadDir, filename), Buffer.from(bytes));
  return `/uploads/${folder}/${filename}`;
}

async function saveBlob(file: File, ext: string, folder: string): Promise<string> {
  const { put } = await import("@vercel/blob");
  const filename = `${folder}/${randomUUID()}.${ext}`;
  const blob = await put(filename, file, { access: "public" });
  return blob.url;
}

export async function saveUploadedFile(file: File, folder: string): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  return USE_BLOB ? saveBlob(file, ext, folder) : saveLocal(file, ext, folder);
}
