"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export type AdminDiscountCode = {
  id: string;
  code: string;
  type: "PERCENT" | "FIXED";
  value: number;
  minSubtotal: number;
  maxUses: number | null;
  usedCount: number;
  perEmail: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  active: boolean;
  status: "ACTIVE" | "INACTIVE" | "SCHEDULED" | "EXPIRED" | "EXHAUSTED";
  /** Pedidos pagados o entregados con el código */
  orders: number;
  /** Total cobrado en esos pedidos (incluye envío) */
  revenue: number;
  totalDiscount: number;
  cancelled: number;
  lastUsedAt: string | null;
};

type FormState = {
  code: string;
  type: "PERCENT" | "FIXED";
  value: string;
  minSubtotal: string;
  maxUses: string;
  perEmail: string;
  startsAt: string;
  expiresAt: string;
  active: boolean;
};

const EMPTY_FORM: FormState = {
  code: "",
  type: "PERCENT",
  value: "",
  minSubtotal: "",
  maxUses: "",
  perEmail: "",
  startsAt: "",
  expiresAt: "",
  active: true,
};

const COP = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const DATE_FMT = new Intl.DateTimeFormat("es-CO", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Bogota",
});

const STATUS_LABEL: Record<AdminDiscountCode["status"], string> = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
  SCHEDULED: "Programado",
  EXPIRED: "Expirado",
  EXHAUSTED: "Agotado",
};

const STATUS_STYLE: Record<AdminDiscountCode["status"], string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  INACTIVE: "bg-riviere-stone text-riviere-smoke border-riviere-ink/10",
  SCHEDULED: "bg-sky-50 text-sky-700 border-sky-200",
  EXPIRED: "bg-amber-50 text-amber-700 border-amber-200",
  EXHAUSTED: "bg-red-50 text-red-600 border-red-200",
};

const INPUT_CLS =
  "border border-riviere-ink/15 bg-transparent px-3 py-2 text-sm outline-none transition-colors focus:border-riviere-ink disabled:cursor-not-allowed disabled:opacity-50";
const LABEL_CLS = "text-xs uppercase tracking-[0.18em] text-riviere-smoke";

// ISO -> valor para <input type="datetime-local"> en hora local del navegador
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = Array.from(
    crypto.getRandomValues(new Uint32Array(6)),
    (n) => chars[n % chars.length],
  ).join("");
  return `RIV-${rand}`;
}

function describe(c: Pick<AdminDiscountCode, "type" | "value">): string {
  return c.type === "PERCENT" ? `${c.value}%` : COP.format(c.value);
}

export function DiscountCodesManager({ codes }: { codes: AdminDiscountCode[] }) {
  const router = useRouter();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminDiscountCode | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const locked = editing !== null && editing.usedCount > 0;

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(c: AdminDiscountCode) {
    setEditing(c);
    setForm({
      code: c.code,
      type: c.type,
      value: String(c.value),
      minSubtotal: c.minSubtotal ? String(c.minSubtotal) : "",
      maxUses: c.maxUses !== null ? String(c.maxUses) : "",
      perEmail: c.perEmail !== null ? String(c.perEmail) : "",
      startsAt: toLocalInput(c.startsAt),
      expiresAt: toLocalInput(c.expiresAt),
      active: c.active,
    });
    setFormError(null);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    setFormError(null);
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);

    const body: Record<string, unknown> = {
      minSubtotal: form.minSubtotal,
      maxUses: form.maxUses,
      perEmail: form.perEmail,
      startsAt: fromLocalInput(form.startsAt),
      expiresAt: fromLocalInput(form.expiresAt),
      active: form.active,
    };
    // Código, tipo y valor no se envían si el código ya fue usado
    if (!locked) {
      body.code = form.code;
      body.type = form.type;
      body.value = form.value;
    }

    try {
      const res = await fetch(
        editing ? `/api/admin/codigos/${editing.id}` : "/api/admin/codigos",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar el código");
      closeForm();
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(c: AdminDiscountCode) {
    setBusyId(c.id);
    setRowError(null);
    try {
      const res = await fetch(`/api/admin/codigos/${c.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !c.active }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "No se pudo actualizar el código");
      router.refresh();
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(c: AdminDiscountCode) {
    if (!window.confirm(`¿Eliminar el código ${c.code}? Esta acción no se puede deshacer.`)) {
      return;
    }
    setBusyId(c.id);
    setRowError(null);
    try {
      const res = await fetch(`/api/admin/codigos/${c.id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "No se pudo eliminar el código");
      router.refresh();
    } catch (err) {
      setRowError(err instanceof Error ? err.message : "Error inesperado");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-light uppercase tracking-[0.18em]">
            Códigos de descuento
          </h1>
          <p className="mt-1 text-xs uppercase tracking-[0.14em] text-riviere-smoke">
            {codes.length} códigos · {codes.filter((c) => c.status === "ACTIVE").length} activos
          </p>
        </div>
        {!formOpen && (
          <Button
            onClick={openCreate}
            className="bg-riviere-ink text-white hover:bg-riviere-ink/90"
          >
            Nuevo código
          </Button>
        )}
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mb-8 border border-riviere-ink/10 bg-white p-6"
        >
          <h2 className="mb-6 text-xs uppercase tracking-[0.22em] text-riviere-smoke">
            {editing ? `Editar ${editing.code}` : "Nuevo código"}
          </h2>

          <p className="mb-6 text-[11px] tracking-[0.06em] text-riviere-smoke">
            Los códigos nunca aplican a productos que ya están en oferta: el descuento y la
            compra mínima solo cuentan los productos sin descuento propio.
          </p>

          {locked && (
            <p className="mb-6 border border-amber-200 bg-amber-50 px-4 py-3 text-xs tracking-[0.06em] text-amber-800">
              Este código ya se usó {editing?.usedCount} {editing?.usedCount === 1 ? "vez" : "veces"}.
              El código, el tipo y el valor no se pueden cambiar; sí la vigencia, los límites y el estado.
            </p>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className={LABEL_CLS}>Código</span>
              <div className="flex gap-2">
                <input
                  value={form.code}
                  onChange={(e) => set("code", e.target.value.toUpperCase())}
                  disabled={locked}
                  required
                  minLength={5}
                  maxLength={32}
                  pattern="[A-Za-z0-9_\-]+"
                  placeholder="RIV-VERANO"
                  className={`${INPUT_CLS} flex-1 font-mono uppercase`}
                />
                {!locked && (
                  <button
                    type="button"
                    onClick={() => set("code", generateCode())}
                    className="border border-riviere-ink/15 px-3 text-xs uppercase tracking-[0.14em] hover:border-riviere-ink"
                  >
                    Generar
                  </button>
                )}
              </div>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-2">
                <span className={LABEL_CLS}>Tipo</span>
                <select
                  value={form.type}
                  onChange={(e) => set("type", e.target.value as FormState["type"])}
                  disabled={locked}
                  className={INPUT_CLS}
                >
                  <option value="PERCENT">Porcentaje (%)</option>
                  <option value="FIXED">Monto fijo (COP)</option>
                </select>
              </label>
              <label className="flex flex-col gap-2">
                <span className={LABEL_CLS}>
                  Valor {form.type === "PERCENT" ? "(%)" : "(COP)"}
                </span>
                <input
                  type="number"
                  value={form.value}
                  onChange={(e) => set("value", e.target.value)}
                  disabled={locked}
                  required
                  min={1}
                  max={form.type === "PERCENT" ? 100 : undefined}
                  step={1}
                  className={INPUT_CLS}
                />
              </label>
            </div>

            <label className="flex flex-col gap-2">
              <span className={LABEL_CLS}>Compra mínima (COP, sin contar ofertas)</span>
              <input
                type="number"
                value={form.minSubtotal}
                onChange={(e) => set("minSubtotal", e.target.value)}
                min={0}
                step={1}
                className={INPUT_CLS}
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-2">
                <span className={LABEL_CLS}>Usos totales</span>
                <input
                  type="number"
                  value={form.maxUses}
                  onChange={(e) => set("maxUses", e.target.value)}
                  min={1}
                  step={1}
                  placeholder="Ilimitado"
                  className={INPUT_CLS}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className={LABEL_CLS}>Usos por cliente</span>
                <input
                  type="number"
                  value={form.perEmail}
                  onChange={(e) => set("perEmail", e.target.value)}
                  min={1}
                  step={1}
                  placeholder="Ilimitado"
                  className={INPUT_CLS}
                />
              </label>
            </div>

            <label className="flex flex-col gap-2">
              <span className={LABEL_CLS}>Inicio (opcional)</span>
              <input
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => set("startsAt", e.target.value)}
                className={INPUT_CLS}
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className={LABEL_CLS}>Fin (opcional)</span>
              <input
                type="datetime-local"
                value={form.expiresAt}
                onChange={(e) => set("expiresAt", e.target.value)}
                className={INPUT_CLS}
              />
            </label>

            <label className="flex items-center gap-3 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => set("active", e.target.checked)}
                className="h-4 w-4 accent-riviere-ink"
              />
              <span className={LABEL_CLS}>Activo</span>
            </label>
          </div>

          {formError && (
            <p className="mt-5 text-xs uppercase tracking-[0.12em] text-red-600">{formError}</p>
          )}

          <div className="mt-6 flex gap-3">
            <Button
              type="submit"
              disabled={saving}
              className="bg-riviere-ink text-white hover:bg-riviere-ink/90 disabled:opacity-50"
            >
              {saving ? "Guardando..." : editing ? "Guardar cambios" : "Crear código"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={closeForm}
              className="border-riviere-ink/30 text-riviere-ink hover:bg-riviere-ink hover:text-white"
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {rowError && (
        <p className="mb-4 text-xs uppercase tracking-[0.12em] text-red-600">{rowError}</p>
      )}

      {codes.length === 0 ? (
        <div className="border border-riviere-ink/10 bg-white px-8 py-16 text-center">
          <p className="text-sm uppercase tracking-[0.18em] text-riviere-smoke">
            Sin códigos aún
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {codes.map((c) => (
            <div key={c.id} className="border border-riviere-ink/10 bg-white px-6 py-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`border px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] ${STATUS_STYLE[c.status]}`}
                  >
                    {STATUS_LABEL[c.status]}
                  </span>
                  <span className="font-mono text-sm">{c.code}</span>
                  <span className="text-sm text-riviere-smoke">−{describe(c)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    disabled={busyId === c.id}
                    className="border border-riviere-ink/15 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] hover:border-riviere-ink disabled:opacity-40"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleActive(c)}
                    disabled={busyId === c.id}
                    className="border border-riviere-ink/15 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] hover:border-riviere-ink disabled:opacity-40"
                  >
                    {c.active ? "Desactivar" : "Activar"}
                  </button>
                  {c.usedCount === 0 && (
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      disabled={busyId === c.id}
                      className="border border-red-200 px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] text-red-600 hover:border-red-500 disabled:opacity-40"
                    >
                      Eliminar
                    </button>
                  )}
                </div>
              </div>

              <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
                <div>
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Usos</dt>
                  <dd className="mt-0.5 tabular-nums">
                    {c.usedCount}
                    {c.maxUses !== null ? ` / ${c.maxUses}` : " (ilimitado)"}
                    {c.perEmail !== null && ` · ${c.perEmail} por cliente`}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Ventas</dt>
                  <dd className="mt-0.5 tabular-nums">
                    {COP.format(c.revenue)}
                    <span className="text-riviere-smoke">
                      {" "}· {c.orders} pedido{c.orders !== 1 ? "s" : ""}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Descuento dado</dt>
                  <dd className="mt-0.5 tabular-nums">{COP.format(c.totalDiscount)}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Ticket promedio</dt>
                  <dd className="mt-0.5 tabular-nums">
                    {c.orders > 0 ? COP.format(Math.round(c.revenue / c.orders)) : "—"}
                    {c.cancelled > 0 && (
                      <span className="text-riviere-smoke">
                        {" "}· {c.cancelled} cancelado{c.cancelled !== 1 ? "s" : ""}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Último uso</dt>
                  <dd className="mt-0.5">
                    {c.lastUsedAt ? DATE_FMT.format(new Date(c.lastUsedAt)) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Compra mínima</dt>
                  <dd className="mt-0.5 tabular-nums">
                    {c.minSubtotal ? COP.format(c.minSubtotal) : "Sin mínimo"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="uppercase tracking-[0.14em] text-riviere-smoke">Vigencia</dt>
                  <dd className="mt-0.5">
                    {c.startsAt ? DATE_FMT.format(new Date(c.startsAt)) : "Desde ya"}
                    {" → "}
                    {c.expiresAt ? DATE_FMT.format(new Date(c.expiresAt)) : "Sin fecha de fin"}
                  </dd>
                </div>
              </dl>

              {c.orders + c.cancelled > 0 && (
                <Link
                  href={`/admin/pedidos?codigo=${encodeURIComponent(c.code)}`}
                  className="mt-4 inline-block text-[11px] uppercase tracking-[0.14em] text-riviere-smoke underline-offset-4 transition-colors hover:text-riviere-ink hover:underline"
                >
                  Ver pedidos con este código →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
