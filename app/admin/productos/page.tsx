import { auth } from "@/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { getAllProducts } from "@/src/lib/products-store";
import { Button } from "@/components/ui/button";
import { BulkDiscountControls } from "@/components/admin/bulk-discount-controls";

export const dynamic = "force-dynamic";

const fmt = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

function Thumb({ src, alt, className }: { src?: string; alt: string; className: string }) {
  return src ? (
    <div className={`relative shrink-0 overflow-hidden bg-riviere-stone ${className}`}>
      <Image src={src} alt={alt} fill unoptimized sizes="48px" className="object-cover" />
    </div>
  ) : (
    <div className={`shrink-0 bg-riviere-stone/50 ${className}`} />
  );
}

function StatusLabel({ archived, cantidad }: { archived: boolean; cantidad: number }) {
  const [label, color] = archived
    ? ["Oculto", "text-amber-700"]
    : cantidad > 0
      ? ["Disponible", "text-emerald-700"]
      : ["Agotado", "text-riviere-smoke/60"];
  return (
    <span className={`text-xs font-medium uppercase tracking-[0.12em] ${color}`}>{label}</span>
  );
}

export default async function AdminProductosPage({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>;
}) {
  const session = await auth();
  if (!session) redirect("/login");
  const { deleted } = await searchParams;

  const products = await getAllProducts({ includeArchived: true });
  const publicados = products.filter((p) => !p.archived);
  const disponibles = publicados.filter((p) => p.cantidad > 0).length;
  const ocultos = products.length - publicados.length;

  return (
    <main className="min-h-screen bg-riviere-bone pt-20 text-[#111]">
      <div className="container py-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-1 text-xs uppercase tracking-[0.28em] text-riviere-smoke">
              Admin
            </p>
            <h1 className="text-2xl font-light uppercase tracking-[0.15em]">Productos</h1>
            <p className="mt-1 text-sm text-riviere-smoke">
              {disponibles}/{publicados.length} disponibles
              {ocultos > 0 ? ` · ${ocultos} oculto${ocultos !== 1 ? "s" : ""}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              asChild
              className="border-riviere-ink bg-riviere-ink text-white hover:bg-riviere-ink/85"
            >
              <Link href="/admin/productos/nuevo">+ Nuevo producto</Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="border-riviere-ink/30 text-riviere-ink hover:bg-riviere-ink hover:text-white"
            >
              <Link href="/admin">← Dashboard</Link>
            </Button>
          </div>
        </div>

        {deleted && (
          <div className="mb-6 border-l-2 border-emerald-600 bg-white px-4 py-3">
            <p className="text-xs uppercase tracking-[0.16em] text-emerald-700">
              Producto borrado
            </p>
          </div>
        )}

        <div className="mb-6">
          <BulkDiscountControls productCount={publicados.length} />
        </div>

        {/* Móvil: tarjetas */}
        <ul className="divide-y divide-riviere-ink/5 border border-riviere-ink/10 bg-white md:hidden">
          {products.map((p) => (
            <li key={p.id} className={p.archived ? "bg-riviere-bone/40" : ""}>
              <Link
                href={`/admin/productos/${p.estilo}`}
                className="flex items-center gap-3 px-4 py-3"
              >
                <Thumb src={p.images[0]?.thumbUrl} alt={p.estilo} className="h-14 w-11" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium tracking-wide">{p.estilo}</p>
                  <p className="truncate text-xs text-riviere-smoke">
                    {fmt.format(p.precio)} · {p.cantidad} uds
                    {p.colores.length > 0 ? ` · ${p.colores.length} color${p.colores.length !== 1 ? "es" : ""}` : ""}
                  </p>
                </div>
                <StatusLabel archived={p.archived} cantidad={p.cantidad} />
              </Link>
            </li>
          ))}
        </ul>

        {/* Escritorio: tabla */}
        <div className="hidden overflow-x-auto border border-riviere-ink/10 bg-white md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-riviere-ink/10 text-xs uppercase tracking-[0.16em] text-riviere-smoke">
                <th className="px-4 py-3 text-left">Img</th>
                <th className="px-4 py-3 text-left">Estilo</th>
                <th className="px-4 py-3 text-right">Precio</th>
                <th className="px-4 py-3 text-left">Color</th>
                <th className="px-4 py-3 text-left">Tallas</th>
                <th className="px-4 py-3 text-right">Cant.</th>
                <th className="px-4 py-3 text-left">Estado</th>
                <th className="px-4 py-3 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-riviere-ink/5">
              {products.map((p) => (
                <tr
                  key={p.id}
                  className={`transition-colors hover:bg-riviere-bone/40 ${
                    p.archived ? "bg-riviere-bone/40 text-riviere-smoke" : ""
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <Thumb src={p.images[0]?.thumbUrl} alt={p.estilo} className="h-10 w-8" />
                  </td>
                  <td className="px-4 py-2.5 font-medium tracking-wide">
                    {p.estilo}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {fmt.format(p.precio)}
                  </td>
                  <td className="px-4 py-2.5 text-riviere-smoke">
                    {p.colores.length > 0 ? p.colores[0] : "—"}
                    {p.colores.length > 1 ? ` +${p.colores.length - 1}` : ""}
                  </td>
                  <td className="px-4 py-2.5 text-riviere-smoke">
                    {p.tallas.slice(0, 3).join(", ")}
                    {p.tallas.length > 3 ? "…" : ""}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {p.cantidad}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusLabel archived={p.archived} cantidad={p.cantidad} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button asChild variant="ghost" size="sm" className="h-7 px-3 text-xs">
                      <Link href={`/admin/productos/${p.estilo}`}>Editar</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
