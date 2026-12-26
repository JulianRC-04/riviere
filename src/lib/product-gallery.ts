import type { ProductImage } from "@prisma/client";
import { prisma } from "./prisma";
import { deleteProductImageFiles, uploadProductImage } from "./storage";

export const MAX_IMAGES_PER_PRODUCT = 12;

export class GalleryError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export type GalleryImage = Pick<
  ProductImage,
  "id" | "color" | "url" | "thumbUrl" | "width" | "height" | "sortOrder"
>;

const PUBLIC_FIELDS = {
  id: true,
  color: true,
  url: true,
  thumbUrl: true,
  width: true,
  height: true,
  sortOrder: true,
} as const;

export async function listProductImages(productId: string): Promise<GalleryImage[]> {
  return prisma.productImage.findMany({
    where: { productId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: PUBLIC_FIELDS,
  });
}

// Colores válidos para una imagen: "" (general) o un color de las variantes
async function productColors(productId: string): Promise<Set<string>> {
  const variants = await prisma.productVariant.findMany({
    where: { productId },
    select: { color: true },
  });
  return new Set(["", ...variants.map((v) => v.color)]);
}

async function assertColor(productId: string, color: string) {
  if (!(await productColors(productId)).has(color)) {
    throw new GalleryError("El color no corresponde a una variante del producto", 400);
  }
}

/** Sube la imagen a Storage y la agrega al final de la galería. */
export async function addProductImage(
  productId: string,
  file: Buffer,
  color = "",
): Promise<GalleryImage> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) throw new GalleryError("Producto no encontrado", 404);

  await assertColor(productId, color);

  const count = await prisma.productImage.count({ where: { productId } });
  if (count >= MAX_IMAGES_PER_PRODUCT) {
    throw new GalleryError(
      `El producto ya tiene el máximo de ${MAX_IMAGES_PER_PRODUCT} imágenes`,
      409,
    );
  }

  const stored = await uploadProductImage(productId, file);

  try {
    const last = await prisma.productImage.aggregate({
      where: { productId },
      _max: { sortOrder: true },
    });
    return await prisma.productImage.create({
      data: {
        productId,
        color,
        ...stored,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
      select: PUBLIC_FIELDS,
    });
  } catch (err) {
    // Sin registro en la BD, los archivos quedarían huérfanos
    await deleteProductImageFiles([stored.path, stored.thumbPath]);
    throw err;
  }
}

/** Reordena la galería. `ids` debe contener exactamente las imágenes del producto. */
export async function reorderProductImages(productId: string, ids: string[]) {
  const current = await prisma.productImage.findMany({
    where: { productId },
    select: { id: true },
  });
  const currentIds = new Set(current.map((i) => i.id));
  const unique = new Set(ids);

  if (
    unique.size !== ids.length ||
    ids.length !== currentIds.size ||
    ids.some((id) => !currentIds.has(id))
  ) {
    throw new GalleryError("El orden no coincide con las imágenes del producto", 409);
  }

  await prisma.$transaction(
    ids.map((id, index) =>
      prisma.productImage.update({ where: { id }, data: { sortOrder: index } }),
    ),
  );
}

export async function updateProductImageColor(
  productId: string,
  imageId: string,
  color: string,
): Promise<GalleryImage> {
  await assertColor(productId, color);
  const result = await prisma.productImage.updateMany({
    where: { id: imageId, productId },
    data: { color },
  });
  if (result.count === 0) throw new GalleryError("Imagen no encontrada", 404);
  return prisma.productImage.findUniqueOrThrow({
    where: { id: imageId },
    select: PUBLIC_FIELDS,
  });
}

/** Borra el registro y luego los archivos. Un archivo huérfano no rompe la tienda. */
export async function deleteProductImage(productId: string, imageId: string) {
  const image = await prisma.productImage.findFirst({
    where: { id: imageId, productId },
    select: { id: true, path: true, thumbPath: true },
  });
  if (!image) throw new GalleryError("Imagen no encontrada", 404);

  await prisma.productImage.delete({ where: { id: image.id } });
  await deleteProductImageFiles([image.path, image.thumbPath]);
}

/** Refresca las páginas que muestran imágenes del producto. */
export async function revalidateProductPages(productId: string) {
  const { revalidatePath } = await import("next/cache");
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { estilo: true },
  });
  revalidatePath("/");
  revalidatePath("/catalogo");
  revalidatePath("/admin/productos");
  if (product) {
    revalidatePath(`/producto/${product.estilo}`);
    revalidatePath(`/admin/productos/${product.estilo}`);
  }
}

/** Convierte errores conocidos en una respuesta { status, error } para las rutas. */
export function galleryErrorResponse(err: unknown): { status: number; error: string } | null {
  if (err instanceof GalleryError) return { status: err.status, error: err.message };
  return null;
}
