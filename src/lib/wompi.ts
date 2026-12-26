import { createHash, timingSafeEqual } from "crypto";

// El ambiente lo define la llave pública: es la que usa el checkout de Wompi
function wompiBaseUrl(): string {
  const key = process.env.NEXT_PUBLIC_WOMPI_PUBLIC_KEY ?? "";
  return key.includes("_test_")
    ? "https://sandbox.wompi.co/v1"
    : "https://production.wompi.co/v1";
}

export type WompiTransaction = {
  id: string;
  reference: string;
  status: "APPROVED" | "DECLINED" | "ERROR" | "VOIDED" | "PENDING";
  amount_in_cents: number;
  currency: string;
};

export async function getWompiTransaction(
  wompiId: string,
): Promise<WompiTransaction | null> {
  try {
    // GET /transactions/:id es público en Wompi: no requiere llave privada
    const res = await fetch(
      `${wompiBaseUrl()}/transactions/${encodeURIComponent(wompiId)}`,
      { cache: "no-store" },
    );
    if (!res.ok) {
      console.error(`[wompi] GET transaction ${wompiId} -> ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { data?: WompiTransaction };
    return body.data ?? null;
  } catch {
    return null;
  }
}

export function generateIntegrityHash(
  reference: string,
  amountInCents: number,
  currency = "COP",
): string {
  const secret = process.env.WOMPI_INTEGRITY_SECRET?.trim();
  if (!secret) throw new Error("Falta WOMPI_INTEGRITY_SECRET");
  const raw = `${reference}${amountInCents}${currency}${secret}`;
  return createHash("sha256").update(raw).digest("hex");
}

type WompiWebhookBody = {
  event: string;
  data: unknown;
  timestamp: number;
  signature: {
    properties: string[];
    checksum: string;
  };
};

function getNestedValue(obj: unknown, path: string): string {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return "";
    current = (current as Record<string, unknown>)[part];
  }
  return String(current ?? "");
}

export function validateWebhookSignature(body: WompiWebhookBody): boolean {
  // Sin secreto la firma sería predecible: se rechaza todo
  const secret = process.env.WOMPI_EVENTS_SECRET?.trim();
  if (!secret) {
    console.error("[wompi] Falta WOMPI_EVENTS_SECRET; webhook rechazado");
    return false;
  }
  const { properties, checksum } = body.signature;
  if (!Array.isArray(properties) || properties.length === 0 || typeof checksum !== "string") {
    return false;
  }

  const values = properties.map((prop) => getNestedValue(body, prop));
  const raw = `${values.join("")}${body.timestamp}${secret}`;
  const computed = createHash("sha256").update(raw).digest("hex");

  if (computed.length !== checksum.length) return false;
  return timingSafeEqual(Buffer.from(computed), Buffer.from(checksum));
}
