import { prisma } from "./prisma";

export type RateLimitResult = { ok: boolean; retryAfterSec: number };

/**
 * Suma un intento a `key` en una ventana fija y dice si sigue dentro del límite.
 * Atómico en Postgres: sirve con varias instancias serverless a la vez.
 */
export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const windowSec = Math.ceil(windowMs / 1000);
  const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "rate_limits" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "rate_limits"."resetAt" <= now() THEN 1 ELSE "rate_limits"."count" + 1 END,
      "resetAt" = CASE WHEN "rate_limits"."resetAt" <= now()
        THEN now() + make_interval(secs => ${windowSec}) ELSE "rate_limits"."resetAt" END
    RETURNING "count", "resetAt"`;

  // Limpieza ocasional de ventanas vencidas
  if (Math.random() < 0.01) {
    prisma.rateLimit
      .deleteMany({ where: { resetAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } })
      .catch(() => {});
  }

  const { count, resetAt } = rows[0];
  return {
    ok: count <= limit,
    retryAfterSec: Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)),
  };
}

/** Devuelve un intento (p. ej. cuando el código era válido): solo cuentan los fallos. */
export async function refundRateLimit(key: string): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "rate_limits" SET "count" = GREATEST("count" - 1, 0)
    WHERE "key" = ${key} AND "resetAt" > now()`;
}

export async function resetRateLimit(key: string): Promise<void> {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

/** IP del cliente. En Vercel, x-forwarded-for lo fija la plataforma (no el cliente). */
export function getClientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export const LIMITS = {
  /** Intentos de login por IP */
  loginIp: { limit: 5, windowMs: 15 * 60 * 1000 },
  /** Intentos de login por IP al día (evita goteo lento) */
  loginIpDaily: { limit: 20, windowMs: 24 * 60 * 60 * 1000 },
  /** Códigos de descuento inválidos por IP (vista previa + checkout) */
  discountIp: { limit: 10, windowMs: 10 * 60 * 1000 },
  /** Checkouts creados por IP */
  checkoutIp: { limit: 20, windowMs: 10 * 60 * 1000 },
} as const;
