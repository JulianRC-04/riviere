"use client";

const MAX_SIDE = 2000;
// El servidor acepta hasta 4 MB; se deja margen para el multipart
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 - 64 * 1024;

/**
 * Reduce la imagen en el navegador antes de subirla (máx. 2000 px, WebP), para
 * no superar el límite de 4,5 MB de las funciones de Vercel. Si el navegador no
 * puede decodificarla, devuelve el archivo original y el servidor lo valida.
 */
export async function compressForUpload(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }

  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    for (const quality of [0.9, 0.8, 0.7]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality),
      );
      // Safari antiguo puede devolver PNG en lugar de WebP; se acepta igual
      if (blob && blob.size <= MAX_UPLOAD_BYTES) return blob;
    }
    return file;
  } finally {
    bitmap.close();
  }
}
