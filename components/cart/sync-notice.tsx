"use client";
import { X } from "lucide-react";
import { useCart } from "@/src/context/cart-context";

// Aviso cuando la revalidación contra la BD cambió precios o cantidades del carrito
export function SyncNotice() {
  const { syncNotice, dismissSyncNotice } = useCart();
  if (!syncNotice) return null;

  return (
    <div
      role="status"
      className="mb-8 flex items-start justify-between gap-4 border border-amber-200 bg-amber-50 px-4 py-3 text-xs tracking-[0.08em] text-amber-800"
    >
      <p>{syncNotice}</p>
      <button
        type="button"
        onClick={dismissSyncNotice}
        aria-label="Cerrar aviso"
        className="shrink-0 text-amber-700 hover:text-amber-900"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
