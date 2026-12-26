"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { generateProductName } from "@/src/lib/product-name";

const inputClass =
  "border border-riviere-ink/15 bg-transparent px-3 py-2 text-sm outline-none transition-colors focus:border-riviere-ink placeholder:text-riviere-smoke/30";
const labelClass = "text-xs uppercase tracking-[0.18em] text-riviere-smoke";

function splitColores(raw: string): string[] {
  return raw
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
}

export function ProductCreateForm() {
  const router = useRouter();
  const [caracteristicas, setCaracteristicas] = useState("");
  const [colores, setColores] = useState("");
  const [mangaCorta, setMangaCorta] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/productos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          estilo: form.get("estilo"),
          precio: Number(form.get("precio")),
          dcto: form.get("dcto"),
          caracteristicas,
          material: form.get("material"),
          descripcion: form.get("descripcion"),
          colores,
          mangaCorta,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        product?: { estilo: string };
      };
      if (!res.ok || !data.product) {
        setError(data.error ?? "No se pudo crear el producto");
        setPending(false);
        return;
      }
      router.push(`/admin/productos/${encodeURIComponent(data.product.estilo)}?created=1`);
    } catch {
      setError("No se pudo conectar con el servidor");
      setPending(false);
    }
  }

  const nombre = generateProductName(caracteristicas, splitColores(colores), mangaCorta);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="border border-riviere-ink/10 bg-white p-6">
        <p className="mb-6 text-xs uppercase tracking-[0.24em] text-riviere-smoke">
          Información general
        </p>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label htmlFor="estilo" className={labelClass}>
              Estilo (referencia)
            </label>
            <input
              id="estilo"
              name="estilo"
              type="text"
              required
              maxLength={30}
              pattern="[A-Za-z0-9][A-Za-z0-9\-]*[A-Za-z0-9]"
              title="Letras, números y guiones"
              placeholder="Ej: S13-120A"
              autoComplete="off"
              className={`${inputClass} uppercase`}
            />
            <p className="text-[10px] uppercase tracking-[0.12em] text-riviere-smoke/60">
              No se puede cambiar después: se usa en la URL y en los carritos
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="precio" className={labelClass}>
              Precio (COP)
            </label>
            <input
              id="precio"
              name="precio"
              type="number"
              min="1000"
              step="100"
              required
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="dcto" className={labelClass}>
              Descuento % (opcional)
            </label>
            <input
              id="dcto"
              name="dcto"
              type="number"
              min="0"
              max="100"
              step="1"
              placeholder="Ej: 20"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="caracteristicas" className={labelClass}>
              Características
            </label>
            <input
              id="caracteristicas"
              type="text"
              maxLength={60}
              value={caracteristicas}
              onChange={(e) => setCaracteristicas(e.target.value)}
              placeholder="Ej: Oxford"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="material" className={labelClass}>
              Material
            </label>
            <input
              id="material"
              name="material"
              type="text"
              maxLength={80}
              placeholder="Ej: Algodón 100%"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2 sm:col-span-2">
            <label htmlFor="colores" className={labelClass}>
              Colores (separados por coma)
            </label>
            <input
              id="colores"
              type="text"
              value={colores}
              onChange={(e) => setColores(e.target.value)}
              placeholder="Ej: Azul, Blanco, Gris claro"
              className={inputClass}
            />
            <p className="text-[10px] uppercase tracking-[0.12em] text-riviere-smoke/60">
              Vacío = un solo color, sin selector en la tienda
            </p>
          </div>

          <label className="flex items-center gap-3 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={mangaCorta}
              onChange={(e) => setMangaCorta(e.target.checked)}
              className="h-4 w-4 accent-riviere-ink"
            />
            Manga corta
          </label>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <p className={labelClass}>Nombre generado</p>
          <p className="border border-riviere-ink/8 bg-riviere-bone/50 px-3 py-2 text-sm text-riviere-smoke">
            {nombre}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <label htmlFor="descripcion" className={labelClass}>
            Descripción
          </label>
          <textarea
            id="descripcion"
            name="descripcion"
            rows={3}
            maxLength={2000}
            placeholder="Descripción del producto..."
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>

      <p className="text-xs text-riviere-smoke">
        El producto se crea oculto. Después podrás subir las imágenes, cargar el stock y
        publicarlo.
      </p>

      {error && (
        <div role="alert" className="border-l-2 border-red-500 bg-white px-4 py-3">
          <p className="text-xs uppercase tracking-[0.16em] text-red-600">{error}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          size="lg"
          disabled={pending}
          className="border-riviere-ink bg-riviere-ink text-white hover:bg-riviere-ink/85"
        >
          {pending ? "Creando..." : "Crear producto"}
        </Button>
        <Button asChild variant="ghost" className="text-riviere-smoke hover:text-riviere-ink">
          <Link href="/admin/productos">Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
