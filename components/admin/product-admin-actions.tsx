"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

async function callProductApi(
  productId: string,
  init: RequestInit,
): Promise<string | null> {
  try {
    const res = await fetch(`/api/admin/productos/${encodeURIComponent(productId)}`, {
      ...init,
      headers: { "Content-Type": "application/json" },
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return data.error ?? "No se pudo completar la acción";
  } catch {
    return "No se pudo conectar con el servidor";
  }
}

type LifecycleProps = {
  productId: string;
  estilo: string;
  archived: boolean;
  /** Motivo por el que no se puede borrar (null = se puede). Solo aplica si está oculto. */
  deleteBlocker: string | null;
  missing: string[];
};

/** Publicar / ocultar y borrar definitivamente. */
export function ProductLifecycleActions({
  productId,
  estilo,
  archived,
  deleteBlocker,
  missing,
}: LifecycleProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(init: RequestInit, onDone: () => void) {
    if (pending) return;
    setPending(true);
    setError(null);
    const err = await callProductApi(productId, init);
    setPending(false);
    if (err) setError(err);
    else onDone();
  }

  function toggleArchived() {
    const msg = archived
      ? missing.length > 0
        ? `El producto aún no tiene ${missing.join(" ni ")}. ¿Publicarlo de todas formas?`
        : null
      : "¿Ocultar este producto? Dejará de verse en la tienda y se quitará de los carritos.";
    if (msg && !window.confirm(msg)) return;
    run(
      { method: "PATCH", body: JSON.stringify({ action: archived ? "restore" : "archive" }) },
      () => router.refresh(),
    );
  }

  function remove() {
    const typed = window.prompt(
      `Esto borra el producto y sus imágenes para siempre.\nEscribe ${estilo} para confirmar:`,
    );
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== estilo.toUpperCase()) {
      setError("El estilo escrito no coincide; no se borró nada");
      return;
    }
    run({ method: "DELETE" }, () => {
      router.push("/admin/productos?deleted=1");
      router.refresh();
    });
  }

  return (
    <div className="border border-riviere-ink/10 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-riviere-smoke">Estado</p>
          <p
            className={`mt-1 text-sm font-medium uppercase tracking-[0.14em] ${
              archived ? "text-amber-700" : "text-emerald-700"
            }`}
          >
            {archived ? "Oculto" : "Publicado"}
          </p>
          <p className="mt-1 text-xs text-riviere-smoke">
            {archived
              ? "No aparece en la tienda ni se puede comprar."
              : "Visible en la tienda."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={toggleArchived}
            disabled={pending}
            className={
              archived
                ? "border-riviere-ink bg-riviere-ink text-white hover:bg-riviere-ink/85"
                : ""
            }
            variant={archived ? "default" : "outline"}
          >
            {archived ? "Publicar" : "Ocultar"}
          </Button>
          {archived && (
            <Button
              type="button"
              variant="outline"
              onClick={remove}
              disabled={pending || deleteBlocker !== null}
              title={deleteBlocker ?? undefined}
              className="border-red-300 text-red-700 hover:bg-red-50"
            >
              Borrar
            </Button>
          )}
        </div>
      </div>
      {archived && deleteBlocker && (
        <p className="mt-3 text-[11px] uppercase tracking-[0.12em] text-riviere-smoke/70">
          No se puede borrar: {deleteBlocker}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs uppercase tracking-[0.14em] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

type ColorsProps = {
  productId: string;
  colores: string[];
  stockPorColor: Record<string, number>;
};

/** Agregar o quitar colores (variantes). Solo para productos con colores. */
export function ProductColorsEditor({ productId, colores, stockPorColor }: ColorsProps) {
  const router = useRouter();
  const [nuevo, setNuevo] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(body: object): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    setError(null);
    const err = await callProductApi(productId, { method: "PATCH", body: JSON.stringify(body) });
    setPending(false);
    if (err) {
      setError(err);
      return false;
    }
    router.refresh();
    return true;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevo.trim()) return;
    if (await run({ action: "addColor", color: nuevo })) setNuevo("");
  }

  function remove(color: string) {
    if (!window.confirm(`¿Quitar el color ${color}? Sus imágenes quedarán como generales.`)) return;
    run({ action: "removeColor", color });
  }

  return (
    <div className="border border-riviere-ink/10 bg-white p-6">
      <p className="mb-4 text-xs uppercase tracking-[0.24em] text-riviere-smoke">Colores</p>
      <ul className="mb-4 flex flex-wrap gap-2">
        {colores.map((color) => {
          const stock = stockPorColor[color] ?? 0;
          const removable = colores.length > 1 && stock === 0;
          return (
            <li
              key={color}
              className="flex items-center gap-2 border border-riviere-ink/15 py-1 pl-3 pr-1 text-sm"
            >
              <span>{color}</span>
              <span className="text-xs tabular-nums text-riviere-smoke">({stock})</span>
              <button
                type="button"
                onClick={() => remove(color)}
                disabled={pending || !removable}
                aria-label={`Quitar color ${color}`}
                title={
                  removable
                    ? `Quitar ${color}`
                    : colores.length <= 1
                      ? "Debe quedar al menos un color"
                      : "Deja su stock en 0 para quitarlo"
                }
                className="px-2 text-riviere-smoke transition-colors hover:text-red-600 disabled:opacity-30 disabled:hover:text-riviere-smoke"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <input
          type="text"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          maxLength={30}
          placeholder="Nuevo color"
          aria-label="Nuevo color"
          className="min-w-0 flex-1 border border-riviere-ink/15 bg-transparent px-3 py-2 text-sm outline-none transition-colors focus:border-riviere-ink placeholder:text-riviere-smoke/30"
        />
        <Button type="submit" variant="outline" disabled={pending || !nuevo.trim()}>
          Agregar
        </Button>
      </form>
      <p className="mt-2 text-[10px] uppercase tracking-[0.12em] text-riviere-smoke/60">
        Se agrega con stock 0 en todas las tallas. Guarda tus cambios del formulario antes.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-xs uppercase tracking-[0.14em] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
