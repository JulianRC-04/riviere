import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { precioConDcto } from "@/src/lib/pricing";
import { getImageForColor } from "@/src/lib/product-images";

export const dynamic = "force-dynamic";

type SyncItem = {
  productId: string;
  talla: string;
  color?: string;
};

// Devuelve precio, descuento y stock actuales de cada item del carrito
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { items?: SyncItem[] };
    const items = Array.isArray(body?.items) ? body.items.slice(0, 100) : [];

    if (items.length === 0) {
      return NextResponse.json({ items: [] });
    }

    const productIds = [...new Set(items.map((i) => String(i.productId)))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, archivedAt: null },
      include: {
        variantes: true,
        images: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { color: true, thumbUrl: true },
        },
      },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    const result = items.map((item) => {
      const color = item.color ?? "";
      const product = productMap.get(item.productId);
      const variante = product?.variantes.find(
        (v) => v.talla === item.talla && v.color === color,
      );

      if (!product || !variante) {
        return { productId: item.productId, talla: item.talla, color, found: false };
      }

      return {
        productId: item.productId,
        talla: item.talla,
        color,
        found: true,
        precio: precioConDcto(product.precio, product.dcto),
        precioOriginal: product.precio,
        dcto: product.dcto,
        stock: variante.cantidad,
        imagen: getImageForColor(product.images, color)?.thumbUrl ?? "",
      };
    });

    return NextResponse.json({ items: result });
  } catch (err) {
    console.error("[cart/sync]", err);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
