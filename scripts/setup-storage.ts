// Crea o actualiza el bucket público de imágenes de producto en Supabase Storage.
// Uso: npx tsx --env-file=.env scripts/setup-storage.ts
import { PRODUCT_IMAGES_BUCKET, getStorageClient } from "../src/lib/storage";

const BUCKET_OPTIONS = {
  public: true,
  fileSizeLimit: "5MB",
  allowedMimeTypes: ["image/webp"],
};

async function main() {
  const client = getStorageClient();
  const { data: existing, error: getError } = await client.storage.getBucket(
    PRODUCT_IMAGES_BUCKET,
  );

  if (getError && !/not found/i.test(getError.message)) {
    throw new Error(`No se pudo consultar el bucket: ${getError.message}`);
  }

  if (existing) {
    const { error } = await client.storage.updateBucket(PRODUCT_IMAGES_BUCKET, BUCKET_OPTIONS);
    if (error) throw new Error(`No se pudo actualizar el bucket: ${error.message}`);
    console.log(`Bucket "${PRODUCT_IMAGES_BUCKET}" actualizado (público, solo WebP, máx. 5 MB).`);
    return;
  }

  const { error } = await client.storage.createBucket(PRODUCT_IMAGES_BUCKET, BUCKET_OPTIONS);
  if (error) throw new Error(`No se pudo crear el bucket: ${error.message}`);
  console.log(`Bucket "${PRODUCT_IMAGES_BUCKET}" creado (público, solo WebP, máx. 5 MB).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
