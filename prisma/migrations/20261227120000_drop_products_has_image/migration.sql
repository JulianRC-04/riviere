-- Las imágenes ahora viven en product_images (Supabase Storage)
ALTER TABLE "products" DROP COLUMN "hasImage";
