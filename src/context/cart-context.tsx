"use client";
import {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";

export type CartItem = {
  cartKey: string;  // `${estilo}-${color}-${talla}` o `${estilo}-${talla}`
  id: string;
  estilo: string;
  talla: string;
  color?: string;
  precio: number;       // precio final (con descuento aplicado)
  precioOriginal: number; // precio sin descuento
  dcto: number | null;  // porcentaje de descuento, ej. 20
  imagen: string;
  stockMax: number; // snapshot de cantidad disponible al agregar
  cantidad: number; // cantidad en el carrito
};

// Datos actuales de un item según la BD (respuesta de /api/cart/sync)
export type SyncedItem = {
  productId: string;
  talla: string;
  color: string;
  found: boolean;
  precio?: number;
  precioOriginal?: number;
  dcto?: number | null;
  stock?: number;
  imagen?: string;
};

const syncKey = (productId: string, talla: string, color?: string) =>
  `${productId}|${talla}|${color ?? ""}`;

// Aplica precios y stock de la BD; descarta items que ya no existen o sin stock
function applySync(items: CartItem[], synced: SyncedItem[]): CartItem[] {
  const map = new Map(synced.map((s) => [syncKey(s.productId, s.talla, s.color), s]));
  return items.flatMap((item) => {
    const s = map.get(syncKey(item.id, item.talla, item.color));
    if (!s) return [item];
    if (!s.found || !s.stock || s.stock < 1) return [];
    return [
      {
        ...item,
        precio: s.precio ?? item.precio,
        precioOriginal: s.precioOriginal ?? item.precioOriginal,
        dcto: s.dcto ?? null,
        stockMax: s.stock,
        imagen: s.imagen ?? item.imagen,
        cantidad: Math.min(item.cantidad, s.stock),
      },
    ];
  });
}

function cartChanged(before: CartItem[], after: CartItem[]): boolean {
  if (before.length !== after.length) return true;
  return before.some((b, idx) => {
    const a = after[idx];
    return (
      a.cartKey !== b.cartKey ||
      a.precio !== b.precio ||
      a.cantidad !== b.cantidad
    );
  });
}

type CartAction =
  | { type: "HYDRATE"; items: CartItem[] }
  | { type: "ADD"; item: Omit<CartItem, "cantidad">; cantidad?: number }
  | { type: "REMOVE"; cartKey: string }
  | { type: "UPDATE_QTY"; cartKey: string; cantidad: number }
  | { type: "SYNC"; synced: SyncedItem[] }
  | { type: "CLEAR" };

function reducer(
  state: { items: CartItem[] },
  action: CartAction,
): { items: CartItem[] } {
  switch (action.type) {
    case "HYDRATE":
      return { items: action.items };
    case "ADD": {
      const qty = action.cantidad ?? 1;
      const exists = state.items.find((i) => i.cartKey === action.item.cartKey);
      if (exists) {
        return {
          items: state.items.map((i) =>
            i.cartKey === action.item.cartKey
              ? { ...i, cantidad: Math.min(i.cantidad + qty, i.stockMax) }
              : i,
          ),
        };
      }
      return {
        items: [
          ...state.items,
          { ...action.item, cantidad: Math.min(qty, action.item.stockMax) },
        ],
      };
    }
    case "REMOVE":
      return { items: state.items.filter((i) => i.cartKey !== action.cartKey) };
    case "UPDATE_QTY":
      return {
        items: state.items.map((i) =>
          i.cartKey === action.cartKey
            ? { ...i, cantidad: Math.min(action.cantidad, i.stockMax) }
            : i,
        ),
      };
    case "SYNC":
      return { items: applySync(state.items, action.synced) };
    case "CLEAR":
      return { items: [] };
    default:
      return state;
  }
}

type CartContextValue = {
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  addItem: (item: Omit<CartItem, "cantidad">, cantidad?: number) => void;
  removeItem: (cartKey: string) => void;
  updateQty: (cartKey: string, cantidad: number) => void;
  clearCart: () => void;
  /** Revalida precios y stock contra la BD. Devuelve true si el carrito cambió. */
  syncCart: () => Promise<boolean>;
  /** Aviso para el usuario cuando la sincronización cambió el carrito */
  syncNotice: string | null;
  dismissSyncNotice: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

const STORAGE_KEY = "riviere_cart";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { items: [] });
  const [hydrated, setHydrated] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const itemsRef = useRef(state.items);
  itemsRef.current = state.items;

  const syncCart = useCallback(async (): Promise<boolean> => {
    const current = itemsRef.current;
    if (current.length === 0) return false;
    try {
      const res = await fetch("/api/cart/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: current.map((i) => ({
            productId: i.id,
            talla: i.talla,
            color: i.color,
          })),
        }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { items?: SyncedItem[] };
      const synced = data.items ?? [];
      const changed = cartChanged(itemsRef.current, applySync(itemsRef.current, synced));
      dispatch({ type: "SYNC", synced });
      if (changed) {
        setSyncNotice(
          "Actualizamos tu carrito: algunos precios o la disponibilidad cambiaron.",
        );
      }
      return changed;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        // Filtra items del formato anterior que no tengan cartKey/talla
        const parsed = (JSON.parse(stored) as CartItem[]).filter(
          (i) => i.cartKey && i.talla,
        );
        if (parsed.length) {
          dispatch({ type: "HYDRATE", items: parsed });
          itemsRef.current = parsed;
          void syncCart();
        }
      }
    } catch {
      // localStorage unavailable or corrupt
    }
    setHydrated(true);
  }, [syncCart]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
  }, [state.items, hydrated]);

  const totalItems = state.items.reduce((s, i) => s + i.cantidad, 0);
  const subtotal = state.items.reduce((s, i) => s + i.precio * i.cantidad, 0);

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        totalItems,
        subtotal,
        addItem: (item, cantidad) => dispatch({ type: "ADD", item, cantidad }),
        removeItem: (cartKey) => dispatch({ type: "REMOVE", cartKey }),
        updateQty: (cartKey, cantidad) =>
          dispatch({ type: "UPDATE_QTY", cartKey, cantidad }),
        clearCart: () => dispatch({ type: "CLEAR" }),
        syncCart,
        syncNotice,
        dismissSyncNotice: () => setSyncNotice(null),
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
