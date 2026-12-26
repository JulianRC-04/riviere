import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { precioConDcto } from "@/src/lib/pricing";
import {
  PUBLIC_INVALID_CODE_MESSAGE,
  validateDiscountCode,
} from "@/src/lib/discount-codes";
import { consumeRateLimit, getClientIp, LIMITS, refundRateLimit } from "@/src/lib/rate-limit";

export const dynamic = "force-dynamic";

type PreviewItem = {
  productId: string;
  talla: string;
  color?: string;
  cantidad: number;
};

function invalid() {
  return NextResponse.json(
    { error: PUBLIC_INVALID_CODE_MESSAGE, code: "INVALID_DISCOUNT" },
    { status: 400 },
  );
}

// Vista previa del descuento. El cobro real se recalcula en /api/checkout/create.
export async function POST(req: NextRequest) {
  try {
    const rateKey = `discount:${getClientIp(req.headers)}`;
    const rate = await consumeRateLimit(
      rateKey,
      LIMITS.discountIp.limit,
      LIMITS.discountIp.windowMs,
    );
    if (!rate.ok) {
      return NextResponse.json(
        { error: "Demasiados intentos con códigos. Espera unos minutos.", code: "RATE_LIMITED" },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
      );
    }

    const body = (await req.json()) as {
      code?: string;
      items?: PreviewItem[];
      email?: string;
    };

    const items = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];
    if (typeof body?.code !== "string" || items.length === 0) return invalid();

    // Subtotal con precios de la BD (ya con descuento de producto)
    const productIds = [...new Set(items.map((i) => String(i.productId)))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, archivedAt: null },
      include: { variantes: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let subtotal = 0;
    let saleSubtotal = 0; // parte del subtotal con descuento de producto
    for (const item of items) {
      const cantidad = Number(item.cantidad);
      const product = productMap.get(item.productId);
      const existe = product?.variantes.some(
        (v) => v.talla === item.talla && v.color === (item.color ?? ""),
      );
      if (!product || !existe || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) {
        return invalid();
      }
      const precioFinal = precioConDcto(product.precio, product.dcto);
      subtotal += precioFinal * cantidad;
      if (precioFinal < product.precio) saleSubtotal += precioFinal * cantidad;
    }

    const validation = await validateDiscountCode({
      code: body.code,
      subtotal,
      saleSubtotal,
      email: body.email,
    });
    if (!validation.ok) return invalid();
    await refundRateLimit(rateKey);

    const { code, type, value, amount } = validation.snapshot;
    return NextResponse.json({
      code,
      type,
      value,
      amount,
      subtotal,
      // Hay productos en oferta a los que el código no se aplicó
      excludesSaleItems: saleSubtotal > 0,
    });
  } catch (err) {
    console.error("[checkout/discount]", err);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
