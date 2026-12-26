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

  // Totales por código y estado. Ventas = pedidos pagados o entregados
  const grouped =
    codes.length > 0
      ? await prisma.order.groupBy({
          by: ["discountCode", "status"],
          where: {
            discountCode: { in: codes.map((c) => c.code) },
            status: { not: "FAILED" },
          },
          _count: { _all: true },
          _sum: { total: true, discountAmount: true },
          _max: { createdAt: true },
        })
      : [];

  type CodeStats = {
    orders: number;
    revenue: number;
    totalDiscount: number;
    cancelled: number;
    lastUsedAt: Date | null;
  };
  const statsMap = new Map<string, CodeStats>();
  for (const g of grouped) {
    if (!g.discountCode) continue;
    const s = statsMap.get(g.discountCode) ?? {
      orders: 0,
      revenue: 0,
      totalDiscount: 0,
      cancelled: 0,
      lastUsedAt: null,
    };
    if (g.status === "CANCELLED") {
      s.cancelled += g._count._all;
    } else {
      s.orders += g._count._all;
      s.revenue += g._sum.total ?? 0;
      s.totalDiscount += g._sum.discountAmount ?? 0;
    }
    const last = g._max.createdAt;
    if (last && (!s.lastUsedAt || last > s.lastUsedAt)) s.lastUsedAt = last;
    statsMap.set(g.discountCode, s);
  }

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
      orders: s?.orders ?? 0,
      revenue: s?.revenue ?? 0,
      totalDiscount: s?.totalDiscount ?? 0,
      cancelled: s?.cancelled ?? 0,
      lastUsedAt: s?.lastUsedAt?.toISOString() ?? null,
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
