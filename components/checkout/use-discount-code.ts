"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CartItem } from "@/src/context/cart-context";

export type AppliedDiscount = {
  code: string;
  type: "PERCENT" | "FIXED";
  value: number;
  amount: number;
  /** El código no se aplicó a los productos en oferta del carrito */
  excludesSaleItems?: boolean;
};

const STORAGE_KEY = "riviere_discount_code";
const GENERIC_ERROR = "Código no válido o no disponible";

function readStored(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(code: string | null) {
  try {
    if (code) sessionStorage.setItem(STORAGE_KEY, code);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // sessionStorage no disponible
  }
}

/**
 * Código de descuento del checkout. El monto viene del servidor (precios de la BD)
 * y se revalida cada vez que cambia el carrito. El cobro real lo recalcula
 * /api/checkout/create.
 */
export function useDiscountCode(items: CartItem[]) {
  const [applied, setApplied] = useState<AppliedDiscount | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  const appliedRef = useRef<AppliedDiscount | null>(null);
  appliedRef.current = applied;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const preview = useCallback(
    async (code: string, opts: { silent?: boolean } = {}): Promise<boolean> => {
      const current = itemsRef.current;
      if (!code.trim() || current.length === 0) return false;

      const id = ++requestId.current;
      setLoading(true);
      if (!opts.silent) setError(null);
      try {
        const res = await fetch("/api/checkout/discount", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code,
            items: current.map((i) => ({
              productId: i.id,
              talla: i.talla,
              color: i.color,
              cantidad: i.cantidad,
            })),
          }),
        });
        const data = (await res.json()) as Partial<AppliedDiscount> & { error?: string };
        if (id !== requestId.current) return false; // respuesta vieja

        // Límite de intentos: no se descarta el código ya aplicado
        if (res.status === 429) {
          if (!opts.silent) setError(data.error ?? GENERIC_ERROR);
          return false;
        }

        if (!res.ok || !data.code || typeof data.amount !== "number") {
          setApplied(null);
          writeStored(null);
          if (!opts.silent) setError(data.error ?? GENERIC_ERROR);
          return false;
        }

        setApplied({
          code: data.code,
          type: data.type ?? "PERCENT",
          value: data.value ?? 0,
          amount: data.amount,
          excludesSaleItems: data.excludesSaleItems === true,
        });
        writeStored(data.code);
        setInput("");
        setError(null);
        return true;
      } catch {
        if (id === requestId.current && !opts.silent) {
          setError("Error de conexión. Intenta de nuevo.");
        }
        return false;
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [],
  );

  const apply = useCallback(() => preview(input), [input, preview]);

  const remove = useCallback(() => {
    requestId.current++;
    setApplied(null);
    setError(null);
    setLoading(false);
    writeStored(null);
  }, []);

  /** Recalcula el código aplicado; si ya no es válido lo quita y muestra el error. */
  const revalidate = useCallback(async () => {
    const code = appliedRef.current?.code;
    if (code) await preview(code);
  }, [preview]);

  /** Quita el código tras un rechazo del servidor al crear el pago. */
  const reject = useCallback(
    (message?: string) => {
      remove();
      setError(message ?? GENERIC_ERROR);
    },
    [remove],
  );

  // Revalida cuando cambia el carrito (cantidades o precios sincronizados).
  // Al cargar, recupera el código guardado en la sesión.
  const itemsKey = items
    .map((i) => `${i.cartKey}:${i.cantidad}:${i.precio}`)
    .join("|");
  useEffect(() => {
    if (!itemsKey) return;
    const code = appliedRef.current?.code ?? readStored();
    if (!code) return;
    // Tras recargar la página, un código que ya no aplica se descarta en silencio
    void preview(code, { silent: !appliedRef.current });
  }, [itemsKey, preview]);

  return { applied, input, setInput, error, loading, apply, remove, revalidate, reject };
}

/** Se llama cuando el pago se confirma, para no reutilizar el código en otra compra. */
export function clearStoredDiscountCode() {
  writeStored(null);
}
