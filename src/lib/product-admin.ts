import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { TALLA_ORDER } from "./products-store";
import { generateProductName } from "./product-name";
import { deleteProductImageFiles } from "./storage";

export class ProductAdminError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export const MAX_COLORS = 10;
// "nuevo" es la ruta de creación en el admin
const RESERVED_ESTILOS = new Set(["NUEVO"]);
const ESTILO_RE = /^[A-Z0-9][A-Z0-9-]{1,29}$/;

/** Estilo en mayúsculas; solo letras, números y guiones (2–30). */
export function normalizeEstilo(raw: unknown): string {
  const estilo = String(raw ?? "").trim().toUpperCase();
  if (!ESTILO_RE.test(estilo) || estilo.endsWith("-")) {
    throw new ProductAdminError(
      "El estilo debe tener de 2 a 30 caracteres: letras, números y guiones",
      400,
    );
  }
  if (RESERVED_ESTILOS.has(estilo)) {
    throw new ProductAdminError("Ese estilo no está permitido", 400);
  }
  return estilo;
}

/** "azul  CLARO" → "Azul claro". */
export function normalizeColor(raw: unknown): string {
  const color = String(raw ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  if (!color || color.length > 30 || /[|,]/.test(color)) {
    throw new ProductAdminError("Color inválido (máx. 30 caracteres, sin comas)", 400);
  }
  return color.charAt(0).toUpperCase() + color.slice(1);
}

/** Lista de colores separada por comas, sin repetidos. Vacía = producto de un solo color. */
export function parseColores(raw: unknown): string[] {
  const parts = String(raw ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const colores: string[] = [];
  for (const part of parts) {
    const color = normalizeColor(part);
    const key = color.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    colores.push(color);
  }
  if (colores.length > MAX_COLORS) {
    throw new ProductAdminError(`Máximo ${MAX_COLORS} colores`, 400);
  }
  return colores;
}

function parsePrecio(raw: unknown): number {
  const precio = Number(raw);
  if (!Number.isInteger(precio) || precio < 1000 || precio > 100_000_000) {
    throw new ProductAdminError("El precio debe ser un entero entre 1.000 y 100.000.000", 400);
  }
  return precio;
}

function parseDcto(raw: unknown): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const dcto = Number(raw);
  if (!Number.isInteger(dcto) || dcto < 0 || dcto > 100) {
    throw new ProductAdminError("El descuento debe ser un entero entre 0 y 100", 400);
  }
  return dcto;
}

function parseText(raw: unknown, max: number, label: string): string {
  const text = String(raw ?? "").trim();
  if (text.length > max) {
    throw new ProductAdminError(`${label}: máximo ${max} caracteres`, 400);
  }
  return text;
}

export type CreateProductInput = {
  estilo: unknown;
  precio: unknown;
  dcto?: unknown;
  caracteristicas?: unknown;
  material?: unknown;
  descripcion?: unknown;
  colores?: unknown;
  mangaCorta?: unknown;
};

/**
 * Crea el producto oculto (archivado) con una variante en stock 0 por talla y color.
 * Se publica desde la edición, después de cargar imágenes y stock.
 */
export async function createProduct(input: CreateProductInput) {
  const estilo = normalizeEstilo(input.estilo);
  const precio = parsePrecio(input.precio);
  const dcto = parseDcto(input.dcto);
  const caracteristicas = parseText(input.caracteristicas, 60, "Características");
  const material = parseText(input.material, 80, "Material");
  const descripcion = parseText(input.descripcion, 2000, "Descripción");
  const colores = parseColores(input.colores);
  const mangaCorta = input.mangaCorta === true;

  const existing = await prisma.product.findFirst({
    where: { estilo: { equals: estilo, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing) throw new ProductAdminError("Ya existe un producto con ese estilo", 409);

  try {
    return await prisma.$transaction(async (tx) => {
      // Ids con el formato existente: product-NNN-ESTILO
      const ids = await tx.product.findMany({ select: { id: true } });
      const maxNum = ids.reduce((max, { id }) => {
        const n = Number(/^product-(\d+)-/.exec(id)?.[1] ?? 0);
        return Math.max(max, n);
      }, 0);
      const id = `product-${String(maxNum + 1).padStart(3, "0")}-${estilo}`;

      // Los nuevos aparecen de primeros en el catálogo
      const first = await tx.product.aggregate({ _min: { sortOrder: true } });
      const sortOrder = (first._min.sortOrder ?? 0) - 1;

      const colorList = colores.length > 0 ? colores : [""];
      return tx.product.create({
        data: {
          id,
          estilo,
          precio,
          dcto,
          caracteristicas,
          material: material || null,
          descripcion: descripcion || null,
          mangaCorta,
          nombre: generateProductName(caracteristicas, colores, mangaCorta),
          sortOrder,
          archivedAt: new Date(),
          variantes: {
            create: TALLA_ORDER.flatMap((talla) =>
              colorList.map((color) => ({ talla, color, cantidad: 0 })),
            ),
          },
        },
        select: { id: true, estilo: true },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new ProductAdminError("Ya existe un producto con ese estilo", 409);
    }
    throw err;
  }
}

async function getProductOrThrow(id: string) {
  const product = await prisma.product.findUnique({
    where: { id },
    include: { variantes: true },
  });
  if (!product) throw new ProductAdminError("Producto no encontrado", 404);
  return product;
}

function namedColors(variantes: Array<{ color: string }>): string[] {
  return [...new Set(variantes.map((v) => v.color).filter(Boolean))];
}

/** Oculta (archivado) o publica el producto. */
export async function setProductArchived(id: string, archived: boolean) {
  await getProductOrThrow(id);
  return prisma.product.update({
    where: { id },
    data: { archivedAt: archived ? new Date() : null },
    select: { id: true, estilo: true, archivedAt: true },
  });
}

/** Agrega un color con stock 0 en todas las tallas. Solo para productos con colores. */
export async function addProductColor(id: string, rawColor: unknown) {
  const product = await getProductOrThrow(id);
  const color = normalizeColor(rawColor);
  const colores = namedColors(product.variantes);

  if (colores.length === 0) {
    throw new ProductAdminError("Este producto es de un solo color; no admite colores", 409);
  }
  if (colores.some((c) => c.toLowerCase() === color.toLowerCase())) {
    throw new ProductAdminError("Ese color ya existe", 409);
  }
  if (colores.length >= MAX_COLORS) {
    throw new ProductAdminError(`Máximo ${MAX_COLORS} colores`, 409);
  }

  const next = [...colores, color];
  await prisma.$transaction([
    prisma.productVariant.createMany({
      data: TALLA_ORDER.map((talla) => ({ productId: id, talla, color, cantidad: 0 })),
      skipDuplicates: true,
    }),
    prisma.product.update({
      where: { id },
      data: {
        nombre: generateProductName(product.caracteristicas, next, product.mangaCorta),
      },
    }),
  ]);
  return color;
}

/** Quita un color sin stock. Sus imágenes pasan a "general". */
export async function removeProductColor(id: string, color: string) {
  const product = await getProductOrThrow(id);
  const colores = namedColors(product.variantes);

  if (!color || !colores.includes(color)) {
    throw new ProductAdminError("Color no encontrado", 404);
  }
  if (colores.length <= 1) {
    throw new ProductAdminError("El producto debe conservar al menos un color", 409);
  }
  const stock = product.variantes
    .filter((v) => v.color === color)
    .reduce((sum, v) => sum + v.cantidad, 0);
  if (stock > 0) {
    throw new ProductAdminError("Deja el stock de ese color en 0 antes de quitarlo", 409);
  }

  const next = colores.filter((c) => c !== color);
  await prisma.$transaction([
    prisma.productVariant.deleteMany({ where: { productId: id, color } }),
    prisma.productImage.updateMany({ where: { productId: id, color }, data: { color: "" } }),
    prisma.product.update({
      where: { id },
      data: {
        nombre: generateProductName(product.caracteristicas, next, product.mangaCorta),
      },
    }),
  ]);
}

const PENDING_CHECKOUT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Motivo por el que no se puede borrar, o null si se puede. */
export async function getDeleteBlocker(id: string): Promise<string | null> {
  const sold = await prisma.orderItem.count({ where: { productId: id } });
  if (sold > 0) return "Tiene pedidos registrados; solo se puede ocultar";

  // Un pago en curso podría completarse después del borrado
  const pending = await prisma.checkoutIntent.findMany({
    where: {
      status: "PENDING",
      createdAt: { gte: new Date(Date.now() - PENDING_CHECKOUT_WINDOW_MS) },
    },
    select: { payload: true },
  });
  const needle = JSON.stringify(id);
  if (pending.some((p) => JSON.stringify(p.payload).includes(needle))) {
    return "Hay un pago en curso con este producto; intenta más tarde";
  }
  return null;
}

/** Borra definitivamente un producto oculto que nunca se vendió, con sus imágenes. */
export async function deleteProduct(id: string) {
  const product = await prisma.product.findUnique({
    where: { id },
    select: { id: true, estilo: true, archivedAt: true },
  });
  if (!product) throw new ProductAdminError("Producto no encontrado", 404);
  if (!product.archivedAt) {
    throw new ProductAdminError("Oculta el producto antes de borrarlo", 409);
  }
  const blocker = await getDeleteBlocker(id);
  if (blocker) throw new ProductAdminError(blocker, 409);

  const images = await prisma.productImage.findMany({
    where: { productId: id },
    select: { path: true, thumbPath: true },
  });
  // Variantes e imágenes se borran en cascada
  await prisma.product.delete({ where: { id } });

  const paths = images.flatMap((i) => [i.path, i.thumbPath]);
  const filesRemoved = paths.length === 0 || (await deleteProductImageFiles(paths));
  if (!filesRemoved) {
    console.error(`[product-admin] archivos huérfanos de ${product.estilo}`, paths);
  }
  return product;
}

export function productAdminErrorResponse(
  err: unknown,
): { status: number; error: string } | null {
  if (err instanceof ProductAdminError) return { status: err.status, error: err.message };
  return null;
}
