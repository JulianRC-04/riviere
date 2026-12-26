import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/src/lib/prisma";
import { getCodeStatus } from "@/src/lib/discount-codes";
import {
  DiscountCodesManager,
  type AdminDiscountCode,
} from "@/components/admin/discount-codes-manager";

export const dynamic = "force-dynamic";

export default async function AdminCodigosPage() {
  const session = await auth();
  if (!session) redirect("/login");

  const codes = await prisma.discountCode.findMany({
    orderBy: { createdAt: "desc" },
  });

  // Totales por código a partir de las órdenes pagadas (las canceladas siguen contando)
  const stats =
    codes.length > 0
      ? await prisma.order.groupBy({
          by: ["discountCode"],
          where: {
            discountCode: { in: codes.map((c) => c.code) },
            status: { not: "FAILED" },
          },
          _sum: { discountAmount: true },
          _max: { createdAt: true },
        })
      : [];
  const statsMap = new Map(stats.map((s) => [s.discountCode, s]));

  const now = new Date();
  const rows: AdminDiscountCode[] = codes.map((c) => {
    const s = statsMap.get(c.code);
    return {
      id: c.id,
      code: c.code,
      type: c.type,
      value: c.value,
      minSubtotal: c.minSubtotal,
      maxUses: c.maxUses,
      usedCount: c.usedCount,
      perEmail: c.perEmail,
      startsAt: c.startsAt?.toISOString() ?? null,
      expiresAt: c.expiresAt?.toISOString() ?? null,
      active: c.active,
      status: getCodeStatus(c, now),
      totalDiscount: s?._sum.discountAmount ?? 0,
      lastUsedAt: s?._max.createdAt?.toISOString() ?? null,
    };
  });

  return (
    <main className="min-h-screen bg-riviere-bone pt-20 text-[#111]">
      <div className="container max-w-5xl py-10">
        <nav className="mb-8 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
          <Link href="/admin" className="transition-colors hover:text-riviere-ink">
            Admin
          </Link>
          <span className="mx-2">/</span>
          <span className="text-riviere-ink">Códigos de descuento</span>
        </nav>

        <DiscountCodesManager codes={rows} />
      </div>
    </main>
  );
}
