import { randomUUID } from "crypto";
import sharp from "sharp";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Solo para el servidor: usa la llave secreta de Supabase

export const PRODUCT_IMAGES_BUCKET =
  process.env.SUPABASE_PRODUCTS_BUCKET?.trim() || "products";

// Las funciones de Vercel aceptan peticiones de hasta 4,5 MB
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const MAIN_SIZE = 1600;
const THUMB_SIZE = 600;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "avif"]);
const CACHE_SECONDS = "31536000"; // cada archivo tiene nombre único, se puede cachear un año

export class ImageValidationError extends Error {}

export type ProcessedImage = {
  main: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
};

export type StoredImage = {
  url: string;
  thumbUrl: string;
  path: string;
  thumbPath: string;
  width: number;
  height: number;
};

/**
 * Valida que el archivo sea una imagen y genera la versión grande y la miniatura
 * en WebP. Volver a codificar aplica la orientación EXIF y elimina los metadatos.
 */
export async function processProductImage(input: Buffer): Promise<ProcessedImage> {
  if (input.length === 0) throw new ImageValidationError("El archivo está vacío");
  if (input.length > MAX_UPLOAD_BYTES) {
    throw new ImageValidationError("La imagen supera el máximo de 4 MB");
  }

  let format: string | undefined;
  try {
    ({ format } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata());
  } catch {
    throw new ImageValidationError("El archivo no es una imagen válida");
  }
  if (!format || !ALLOWED_FORMATS.has(format)) {
    throw new ImageValidationError("Formato no permitido. Usa JPG, PNG, WebP o AVIF");
  }

  const resize = (size: number, quality: number) =>
    sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });

  try {
    const [main, thumb] = await Promise.all([
      resize(MAIN_SIZE, 82),
      resize(THUMB_SIZE, 76),
    ]);
    return {
      main: main.data,
      thumb: thumb.data,
      width: main.info.width,
      height: main.info.height,
    };
  } catch {
    throw new ImageValidationError("No se pudo procesar la imagen");
  }
}

let cachedClient: SupabaseClient | null = null;

export function getStorageClient(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY para Supabase Storage",
    );
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

function folderFor(productId: string): string {
  return productId.replace(/[^A-Za-z0-9_-]/g, "_");
}

/** Procesa y sube la imagen (versión grande + miniatura) al bucket de productos. */
export async function uploadProductImage(
  productId: string,
  input: Buffer,
  client: SupabaseClient = getStorageClient(),
): Promise<StoredImage> {
  const processed = await processProductImage(input);
  const bucket = client.storage.from(PRODUCT_IMAGES_BUCKET);

  const base = `${folderFor(productId)}/${randomUUID()}`;
  const path = `${base}.webp`;
  const thumbPath = `${base}-thumb.webp`;
  const options = { contentType: "image/webp", cacheControl: CACHE_SECONDS, upsert: false };

  const mainResult = await bucket.upload(path, processed.main, options);
  if (mainResult.error) {
    throw new Error(`No se pudo subir la imagen: ${mainResult.error.message}`);
  }

  const thumbResult = await bucket.upload(thumbPath, processed.thumb, options);
  if (thumbResult.error) {
    // No dejar la versión grande huérfana
    await bucket.remove([path]);
    throw new Error(`No se pudo subir la miniatura: ${thumbResult.error.message}`);
  }

  return {
    url: bucket.getPublicUrl(path).data.publicUrl,
    thumbUrl: bucket.getPublicUrl(thumbPath).data.publicUrl,
    path,
    thumbPath,
    width: processed.width,
    height: processed.height,
  };
}

/** Borra archivos del bucket. Devuelve false si Supabase reportó un error. */
export async function deleteProductImageFiles(
  paths: string[],
  client: SupabaseClient = getStorageClient(),
): Promise<boolean> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return true;
  const { error } = await client.storage.from(PRODUCT_IMAGES_BUCKET).remove(unique);
  if (error) {
    console.error("[storage] remove failed:", error.message, unique);
    return false;
  }
  return true;
}
