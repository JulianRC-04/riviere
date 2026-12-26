import type { DiscountCode, DiscountType } from "@prisma/client";
import { prisma } from "./prisma";

export const MIN_CODE_LENGTH = 5;
export const MAX_CODE_LENGTH = 32;
const CODE_RE = /^[A-Z0-9_-]+$/;

// Mensaje único para el endpoint público: no revela si un código existe
export const PUBLIC_INVALID_CODE_MESSAGE = "Código no válido o no disponible";

// Snapshot del descuento que se guarda en el checkout intent y en la orden
export type DiscountSnapshot = {
  code: string;
  type: DiscountType;
  value: number;
  amount: number;
};

export type CodeRejection =
  | "NOT_FOUND"
  | "INACTIVE"
  | "NOT_STARTED"
  | "EXPIRED"
  | "EXHAUSTED"
  | "NO_ELIGIBLE_ITEMS"
  | "PER_CUSTOMER_LIMIT";

export type CodeStatus = "ACTIVE" | "INACTIVE" | "SCHEDULED" | "EXPIRED" | "EXHAUSTED";

// Mensajes detallados, solo para el admin
export const REJECTION_DETAIL: Record<CodeRejection, string> = {
  NOT_FOUND: "El código no existe",
  INACTIVE: "El código está inactivo",
  NOT_STARTED: "El código aún no está vigente",
  EXPIRED: "El código expiró",
  EXHAUSTED: "El código alcanzó su límite de usos",
  NO_ELIGIBLE_ITEMS: "El carrito solo tiene productos en oferta; los códigos no aplican a ofertas",
  PER_CUSTOMER_LIMIT: "Ese correo o esa dirección ya usaron este código el máximo de veces",
};

export function normalizeCode(raw: unknown): string {
  return String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

export function normalizeEmail(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

// Abreviaturas comunes de direcciones colombianas → forma canónica
const ADDRESS_ALIASES: Array<[RegExp, string]> = [
  [/\b(avenida carrera|av carrera|av cra|ak)\b/g, "ak"],
  [/\b(avenida calle|av calle|av cll|ac)\b/g, "ac"],
  [/\b(calle|cll|clle|cl)\b/g, "cl"],
  [/\b(carrera|carera|cra|kra|kr|cr)\b/g, "kr"],
  [/\b(avenida|av)\b/g, "av"],
  [/\b(transversal|trans|tv|tr)\b/g, "tv"],
  [/\b(diagonal|diag|dg)\b/g, "dg"],
  [/\b(autopista|aut)\b/g, "au"],
];
// Palabras que no cambian la vivienda ("No.", "#", "apto"...): se quitan
const ADDRESS_NOISE =
  /\b(no|nro|numero|num|n|apto|apartamento|apt|ap|casa|cs|torre|to|interior|int|bloque|bl|edificio|ed|piso|conjunto|barrio|br)\b/g;

/**
 * Clave de una dirección para contar usos por vivienda: "Calle 100 # 10-20, Apto 301"
 * y "cll 100 No. 10 - 20 apartamento 301" dan la misma clave.
 */
export function normalizeAddressKey(direccion: unknown, ciudad: unknown): string {
  const clean = (v: unknown) =>
    String(v ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  let addr = clean(direccion).replace(/[^a-z0-9]+/g, " ");
  for (const [re, canon] of ADDRESS_ALIASES) addr = addr.replace(re, canon);
  addr = addr
    .replace(ADDRESS_NOISE, " ")
    .replace(/(\d+)\s+([a-z])\b/g, "$1$2") // "100 a" = "100a"
    .replace(/\s+/g, " ")
    .trim();
  const city = clean(ciudad).replace(/[^a-z0-9]+/g, " ").trim();
  return addr ? `${city}|${addr}` : "";
}

export function isValidCodeFormat(code: string): boolean {
  return (
    code.length >= MIN_CODE_LENGTH &&
    code.length <= MAX_CODE_LENGTH &&
    CODE_RE.test(code)
  );
}

// Monto mínimo que Wompi acepta por transacción (COP). Configurable por env.
export function getWompiMinAmount(): number {
  const raw = Number(process.env.WOMPI_MIN_AMOUNT_COP);
  return Number.isInteger(raw) && raw > 0 ? raw : 1500;
}

// El descuento aplica sobre el subtotal (precios ya con dcto de producto), nunca al envío
export function computeDiscount(
  type: DiscountType,
  value: number,
  subtotal: number,
): number {
  if (subtotal <= 0 || value <= 0) return 0;
  const amount =
    type === "PERCENT"
      ? Math.round((subtotal * Math.min(value, 100)) / 100)
      : value;
  return Math.min(amount, subtotal);
}

// Estado del código sin considerar el carrito (para el listado del admin)
export function getCodeStatus(code: DiscountCode, now = new Date()): CodeStatus {
  if (!code.active) return "INACTIVE";
  if (code.expiresAt && code.expiresAt <= now) return "EXPIRED";
  if (code.maxUses !== null && code.usedCount >= code.maxUses) return "EXHAUSTED";
  if (code.startsAt && code.startsAt > now) return "SCHEDULED";
  return "ACTIVE";
}

function statusRejection(status: CodeStatus): CodeRejection | null {
  switch (status) {
    case "INACTIVE":
      return "INACTIVE";
    case "EXPIRED":
      return "EXPIRED";
    case "EXHAUSTED":
      return "EXHAUSTED";
    case "SCHEDULED":
      return "NOT_STARTED";
    default:
      return null;
  }
}

export type ValidateResult =
  | { ok: true; snapshot: DiscountSnapshot }
  | { ok: false; reason: CodeRejection };

/**
 * Subtotal sobre el que se calcula el código: los códigos no se acumulan con
 * ofertas, así que solo cuentan los productos sin descuento propio.
 */
export function discountBase(subtotal: number, saleSubtotal: number): number {
  return Math.max(0, subtotal - saleSubtotal);
}

/**
 * Valida un código contra el subtotal (ya con descuentos de producto) y,
 * si se conoce, el email del cliente. Devuelve el snapshot a guardar.
 * `saleSubtotal` es la parte del subtotal que corresponde a productos en oferta.
 */
export async function validateDiscountCode(params: {
  code: unknown;
  subtotal: number;
  saleSubtotal?: number;
  email?: unknown;
  /** Dirección completa y ciudad de entrega (se conocen al crear el checkout) */
  address?: { direccion: unknown; ciudad: unknown };
}): Promise<ValidateResult> {
  const code = normalizeCode(params.code);
  if (!isValidCodeFormat(code)) return { ok: false, reason: "NOT_FOUND" };

  const record = await prisma.discountCode.findUnique({ where: { code } });
  if (!record) return { ok: false, reason: "NOT_FOUND" };

  const rejection = statusRejection(getCodeStatus(record));
  if (rejection) return { ok: false, reason: rejection };

  // Sin compra mínima: aplica desde una prenda, pero nunca a productos en oferta
  const base = discountBase(params.subtotal, params.saleSubtotal ?? 0);
  if (base <= 0) return { ok: false, reason: "NO_ELIGIBLE_ITEMS" };

  // Límite por cliente: cuenta un uso si coincide el correo O la dirección de entrega
  const email = normalizeEmail(params.email);
  const addressKey = params.address
    ? normalizeAddressKey(params.address.direccion, params.address.ciudad)
    : "";
  if (record.perEmail !== null && (email || addressKey)) {
    // Las órdenes solo existen tras un pago confirmado; las canceladas siguen contando
    const previous = await prisma.order.findMany({
      where: { discountCode: record.code, status: { not: "FAILED" } },
      select: { customerEmail: true, customerAddress: true, customerCity: true },
    });
    const used = previous.filter(
      (o) =>
        (email && normalizeEmail(o.customerEmail) === email) ||
        (addressKey && normalizeAddressKey(o.customerAddress, o.customerCity) === addressKey),
    ).length;
    if (used >= record.perEmail) return { ok: false, reason: "PER_CUSTOMER_LIMIT" };
  }

  return {
    ok: true,
    snapshot: {
      code: record.code,
      type: record.type,
      value: record.value,
      amount: computeDiscount(record.type, record.value, base),
    },
  };
}

// ── Validación de datos del admin ─────────────────────────────────────────

export type DiscountCodeFields = {
  code: string;
  type: DiscountType;
  value: number;
  maxUses: number | null;
  perEmail: number | null;
  startsAt: Date | null;
  expiresAt: Date | null;
  active: boolean;
};

type ParseResult =
  | { ok: true; data: Partial<DiscountCodeFields> }
  | { ok: false; error: string };

function parseOptionalPositiveInt(v: unknown): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : NaN;
}

function parseOptionalDate(v: unknown): Date | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? new Date(NaN) : d;
}

/** Valida campo por campo. Solo incluye en `data` los campos presentes en el body. */
export function parseDiscountCodeInput(body: unknown): ParseResult {
  const b = (body ?? {}) as Record<string, unknown>;
  const data: Partial<DiscountCodeFields> = {};

  if (b.code !== undefined) {
    const code = normalizeCode(b.code);
    if (!isValidCodeFormat(code)) {
      return {
        ok: false,
        error: `El código debe tener entre ${MIN_CODE_LENGTH} y ${MAX_CODE_LENGTH} caracteres: letras, números, guion o guion bajo`,
      };
    }
    data.code = code;
  }

  if (b.type !== undefined) {
    if (b.type !== "PERCENT" && b.type !== "FIXED") {
      return { ok: false, error: "Tipo de descuento inválido" };
    }
    data.type = b.type;
  }

  if (b.value !== undefined) {
    const n = Number(b.value);
    if (!Number.isInteger(n) || n < 1) {
      return { ok: false, error: "El valor del descuento debe ser un entero mayor a 0" };
    }
    data.value = n;
  }

  const maxUses = parseOptionalPositiveInt(b.maxUses);
  if (Number.isNaN(maxUses)) {
    return { ok: false, error: "El límite de usos debe ser un entero mayor a 0 o vacío" };
  }
  if (maxUses !== undefined) data.maxUses = maxUses;

  const perEmail = parseOptionalPositiveInt(b.perEmail);
  if (Number.isNaN(perEmail)) {
    return { ok: false, error: "Los usos por cliente deben ser un entero mayor a 0 o vacío" };
  }
  if (perEmail !== undefined) data.perEmail = perEmail;

  const startsAt = parseOptionalDate(b.startsAt);
  const expiresAt = parseOptionalDate(b.expiresAt);
  if (
    (startsAt && Number.isNaN(startsAt.getTime())) ||
    (expiresAt && Number.isNaN(expiresAt.getTime()))
  ) {
    return { ok: false, error: "Fecha inválida" };
  }
  if (startsAt !== undefined) data.startsAt = startsAt;
  if (expiresAt !== undefined) data.expiresAt = expiresAt;

  if (b.active !== undefined) {
    if (typeof b.active !== "boolean") return { ok: false, error: "Estado inválido" };
    data.active = b.active;
  }

  return { ok: true, data };
}

/** Reglas que dependen de varios campos; se aplican sobre el registro final. */
export function checkDiscountCodeConsistency(
  fields: Pick<DiscountCodeFields, "type" | "value" | "startsAt" | "expiresAt">,
): string | null {
  if (fields.type === "PERCENT" && fields.value > 100) {
    return "El porcentaje no puede ser mayor a 100";
  }
  if (fields.startsAt && fields.expiresAt && fields.expiresAt <= fields.startsAt) {
    return "La fecha de fin debe ser posterior a la de inicio";
  }
  return null;
}
