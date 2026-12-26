import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { generateIntegrityHash } from "@/src/lib/wompi";
import { saveCheckoutIntent } from "@/src/lib/checkout-intents";
import { precioConDcto } from "@/src/lib/pricing";
import {
  PUBLIC_INVALID_CODE_MESSAGE,
  getWompiMinAmount,
  validateDiscountCode,
  type DiscountSnapshot,
} from "@/src/lib/discount-codes";
import { consumeRateLimit, getClientIp, LIMITS, refundRateLimit } from "@/src/lib/rate-limit";
import path from "path";
import fs from "fs";

const COSTO_ENVIO = 15_000;

const COP = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const MAX_ITEMS = 50;
const MAX_QTY_PER_ITEM = 20;

type ColombiaEntry = { id: number; departamento: string; ciudades: string[] };
let colombiaCache: ColombiaEntry[] | null = null;

function loadColombia(): ColombiaEntry[] {
  if (!colombiaCache) {
    const file = path.join(process.cwd(), "data", "colombia.min.txt");
    colombiaCache = JSON.parse(fs.readFileSync(file, "utf-8")) as ColombiaEntry[];
  }
  return colombiaCache;
}

/** Valida departamento + ciudad contra la lista oficial (el envío depende de esto). */
function resolveLocation(departamentoId: unknown, ciudad: string) {
  const dept = loadColombia().find((d) => String(d.id) === String(departamentoId ?? ""));
  if (!dept || !dept.ciudades.includes(ciudad)) return null;
  return {
    departamento: dept.departamento,
    esBogota: dept.departamento === "Cundinamarca" && ciudad === "Bogotá",
  };
}

type CheckoutItem = {
  productId: string;
  talla: string;
  color?: string;
  cantidad: number;
};

type CheckoutCustomer = {
  nombre: string;
  email: string;
  telefono?: string;
  ciudad: string;
  departamentoId?: string;
  direccion: string;
  detallesDir?: string;
};

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await consumeRateLimit(
      `checkout:${ip}`,
      LIMITS.checkoutIp.limit,
      LIMITS.checkoutIp.windowMs,
    );
    if (!rate.ok) {
      return NextResponse.json(
        { error: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } },
      );
    }

    const body = (await req.json()) as {
      items: CheckoutItem[];
      customer: CheckoutCustomer;
      expectedTotal?: number;
      discountCode?: string;
    };

    const { items, customer, expectedTotal, discountCode } = body;

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > MAX_ITEMS ||
      !customer?.nombre?.trim() ||
      !customer?.email?.trim() ||
      !customer?.ciudad?.trim() ||
      !customer?.direccion?.trim()
    ) {
      return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });
    }

    const tooLong =
      typeof customer.nombre !== "string" || customer.nombre.length > 100 ||
      typeof customer.email !== "string" || customer.email.length > 254 ||
      typeof customer.ciudad !== "string" || customer.ciudad.length > 100 ||
      typeof customer.direccion !== "string" || customer.direccion.length > 200 ||
      (customer.telefono !== undefined &&
        (typeof customer.telefono !== "string" || customer.telefono.length > 30)) ||
      (customer.detallesDir !== undefined &&
        (typeof customer.detallesDir !== "string" || customer.detallesDir.length > 200));
    if (tooLong) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
      return NextResponse.json({ error: "Email inválido" }, { status: 400 });
    }

    // Validación básica de dirección colombiana
    const ADDR_RE =
      /^(calle|carrera|cra\.?|cll\.?|avenida|av\.?|transversal|tv\.?|diagonal|dg\.?|autopista|ak\.?)\s+\d/i;
    if (!ADDR_RE.test(customer.direccion.trim())) {
      return NextResponse.json(
        { error: "Formato de dirección inválido" },
        { status: 400 },
      );
    }

    const location = resolveLocation(customer.departamentoId, customer.ciudad.trim());
    if (!location) {
      return NextResponse.json(
        { error: "Selecciona un departamento y una ciudad válidos" },
        { status: 400 },
      );
    }

    // Cantidades enteras y la misma variante sumada una sola vez (el stock se valida por total)
    const merged = new Map<string, CheckoutItem>();
    for (const item of items) {
      if (
        typeof item?.productId !== "string" ||
        typeof item.talla !== "string" ||
        (item.color !== undefined && typeof item.color !== "string") ||
        !Number.isInteger(item.cantidad) ||
        item.cantidad < 1 ||
        item.cantidad > MAX_QTY_PER_ITEM
      ) {
        return NextResponse.json(
          { error: "Item inválido en el pedido" },
          { status: 400 },
        );
      }
      const key = `${item.productId}|${item.talla}|${item.color ?? ""}`;
      const prev = merged.get(key);
      merged.set(key, prev ? { ...prev, cantidad: prev.cantidad + item.cantidad } : { ...item });
    }
    const lineItems = [...merged.values()];

    // Fetch products + variants from DB — backend es la única fuente de precios y stock
    const productIds = [...new Set(lineItems.map((i) => i.productId))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, archivedAt: null },
      include: { variantes: true },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let subtotal = 0;
    let saleSubtotal = 0; // parte del subtotal con descuento de producto
    const orderItems: {
      productId: string;
      estilo: string;
      nombre: string;
      talla: string;
      color: string;
      precio: number;
      cantidad: number;
    }[] = [];

    for (const item of lineItems) {
      const product = productMap.get(item.productId);
      if (!product) {
        return NextResponse.json(
          { error: "Un producto de tu carrito ya no está disponible" },
          { status: 400 },
        );
      }

      const color = item.color ?? "";

      const variante = product.variantes.find(
        (v) => v.talla === item.talla && v.color === color,
      );

      if (!variante) {
        return NextResponse.json(
          {
            error: `Talla ${item.talla} no disponible para ${product.nombre || product.estilo}`,
          },
          { status: 400 },
        );
      }

      if (variante.cantidad < item.cantidad) {
        return NextResponse.json(
          {
            error: `Stock insuficiente para ${product.nombre || product.estilo} — talla ${item.talla}`,
          },
          { status: 400 },
        );
      }

      const precioFinal = precioConDcto(product.precio, product.dcto);
      subtotal += precioFinal * item.cantidad;
      if (precioFinal < product.precio) saleSubtotal += precioFinal * item.cantidad;
      orderItems.push({
        productId: product.id,
        estilo: product.estilo,
        nombre: product.nombre || product.estilo,
        talla: item.talla,
        color,
        precio: precioFinal,
        cantidad: item.cantidad,
      });
    }

    // Costo de envío: gratis en Bogotá, $15.000 en el resto del país
    const ciudad = customer.ciudad.trim();
    const direccionCompleta = customer.detallesDir?.trim()
      ? `${customer.direccion.trim()}, ${customer.detallesDir.trim()}`
      : customer.direccion.trim();
    const envio = location.esBogota ? 0 : COSTO_ENVIO;

    // Código de descuento: se valida en el servidor y aplica solo al subtotal
    let discount: DiscountSnapshot | undefined;
    if (typeof discountCode === "string" && discountCode.trim()) {
      // Mismo presupuesto que la vista previa: evita adivinar códigos por aquí
      const discountKey = `discount:${ip}`;
      const discountRate = await consumeRateLimit(
        discountKey,
        LIMITS.discountIp.limit,
        LIMITS.discountIp.windowMs,
      );
      if (!discountRate.ok) {
        return NextResponse.json(
          { error: "Demasiados intentos con códigos. Espera unos minutos." },
          { status: 429, headers: { "Retry-After": String(discountRate.retryAfterSec) } },
        );
      }
      const validation = await validateDiscountCode({
        code: discountCode,
        subtotal,
        saleSubtotal,
        email: customer.email,
        address: { direccion: direccionCompleta, ciudad },
      });
      if (!validation.ok) {
        return NextResponse.json(
          { error: PUBLIC_INVALID_CODE_MESSAGE, code: "INVALID_DISCOUNT" },
          { status: 400 },
        );
      }
      await refundRateLimit(discountKey);
      discount = validation.snapshot;
    }

    const total = subtotal - (discount?.amount ?? 0) + envio;

    // El cliente envía el total que mostró; si los precios cambiaron, no se cobra
    if (typeof expectedTotal === "number" && expectedTotal !== total) {
      return NextResponse.json(
        {
          error:
            "Los precios de tu carrito cambiaron. Revisa el nuevo total antes de pagar.",
          code: "PRICE_CHANGED",
        },
        { status: 409 },
      );
    }

    const minAmount = getWompiMinAmount();
    if (total < minAmount) {
      return NextResponse.json(
        {
          error: `El total a pagar debe ser de al menos ${COP.format(minAmount)}`,
          code: "BELOW_MINIMUM",
        },
        { status: 400 },
      );
    }

    const reference = `RIVIERE-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

    await saveCheckoutIntent(reference, {
      items: orderItems,
      customer: {
        nombre: customer.nombre.trim(),
        email: customer.email.trim().toLowerCase(),
        telefono: customer.telefono?.trim() ?? "",
        ciudad,
        departamento: customer.departamentoId
          ? location.departamento
          : "",
        direccion: direccionCompleta,
      },
      total,
      envio,
      ...(discount ? { discount } : {}),
    });

    const amountInCents = total * 100;
    const integrityHash = generateIntegrityHash(reference, amountInCents);

    const origin = (
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      req.headers.get("origin") ||
      "http://localhost:3000"
    ).replace(/\/+$/, "");

    const redirectUrl = `${origin}/checkout/resultado?ref=${reference}`;

    const wompiParams = new URLSearchParams({
      "public-key": process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY!,
      currency: "COP",
      "amount-in-cents": String(amountInCents),
      reference,
      "redirect-url": redirectUrl,
      "signature:integrity": integrityHash,
    });

    return NextResponse.json({
      wompiUrl: `https://checkout.wompi.co/p/?${wompiParams}`,
    });
  } catch (err) {
    console.error("[checkout/create]", err);
    return NextResponse.json(
      { error: "Error interno del servidor" },
      { status: 500 },
    );
  }
}
