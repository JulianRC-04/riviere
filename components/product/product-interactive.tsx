"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCart } from "@/src/context/cart-context";
import type { ProductImageView, ProductVariant } from "@/src/lib/products-store";
import { getImageForColor, getMainImage } from "@/src/lib/product-images";
import { Button } from "@/components/ui/button";

const currencyFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

interface Props {
  id: string;
  estilo: string;
  nombre: string;
  precio: number;
  dcto: number | null;
  images: ProductImageView[];
  variantes: ProductVariant[];
  tallas: string[];   // ya ordenadas (vienen de products-store)
  colores: string[];  // colores únicos (excluyen "")
  caracteristicas: string;
  categoria: string;
  mangaCorta: boolean;
  disponible: boolean;
}

export function ProductInteractive({
  id,
  estilo,
  nombre,
  precio,
  dcto,
  images,
  variantes,
  tallas,
  colores,
  caracteristicas,
  categoria,
  mangaCorta,
  disponible,
}: Props) {
  const precioFinal = dcto ? Math.round(precio * (1 - dcto / 100)) : precio;
  const { addItem, items } = useCart();

  const tieneColores = colores.length > 1;
  // Si hay un solo color con nombre, es automático; si es "", no se muestra
  const colorAuto = !tieneColores && colores.length === 1 ? colores[0] : "";

  const [colorSeleccionado, setColorSeleccionado] = useState<string>(
    tieneColores ? "" : colorAuto,
  );
  const [imagenActivaId, setImagenActivaId] = useState<string | null>(
    getMainImage(images)?.id ?? null,
  );
  const imagenActiva =
    images.find((i) => i.id === imagenActivaId) ?? getMainImage(images);
  const [tallaSeleccionada, setTallaSeleccionada] = useState<string>("");
  const [cantidad, setCantidad] = useState(1);
  const [added, setAdded] = useState(false);

  // Variante activa según selección actual
  const varianteActiva = tallaSeleccionada
    ? variantes.find(
        (v) => v.talla === tallaSeleccionada && v.color === colorSeleccionado,
      ) ?? null
    : null;

  const variantStock = varianteActiva?.cantidad ?? 0;

  // Descuenta lo que ya está en el carrito para esta variante exacta
  const currentCartKey =
    tallaSeleccionada
      ? colorSeleccionado
        ? `${estilo}-${colorSeleccionado}-${tallaSeleccionada}`
        : `${estilo}-${tallaSeleccionada}`
      : null;

  const cantidadEnCarrito =
    currentCartKey == null
      ? 0
      : (items.find((i) => i.cartKey === currentCartKey)?.cantidad ?? 0);

  const disponibleParaAgregar = Math.max(0, variantStock - cantidadEnCarrito);

  function stockDe(talla: string, color: string): number {
    return (
      variantes.find((v) => v.talla === talla && v.color === color)?.cantidad ?? 0
    );
  }

  // Talla disponible = al menos un color con stock en esa talla
  function tallaDisponible(talla: string): boolean {
    return tieneColores
      ? colores.some((c) => stockDe(talla, c) > 0)
      : stockDe(talla, colorAuto) > 0;
  }

  // Colores con stock para la talla elegida
  const coloresDisponibles = tallaSeleccionada
    ? colores.filter((c) => stockDe(tallaSeleccionada, c) > 0)
    : [];

  function handleColorChange(color: string) {
    if (color === colorSeleccionado) return;
    setColorSeleccionado(color);
    setAdded(false);
    setCantidad(1);
    // Salta a la foto de ese color si existe; si no, se queda la actual
    const deColor = images.find((i) => i.color === color);
    if (deColor) setImagenActivaId(deColor.id);
  }

  function handleTallaChange(talla: string) {
    setTallaSeleccionada(talla);
    setAdded(false);
    setCantidad(1);
    if (!tieneColores) return;

    const disponibles = colores.filter((c) => stockDe(talla, c) > 0);
    if (disponibles.length === 1) {
      // Un solo color en esta talla: se selecciona solo
      handleColorChange(disponibles[0]);
    } else if (!disponibles.includes(colorSeleccionado)) {
      // El color elegido no existe en la nueva talla
      setColorSeleccionado("");
    }
  }

  function handleAdd() {
    if (!tallaSeleccionada || !currentCartKey) return;
    if (tieneColores && !colorSeleccionado) return;
    if (disponibleParaAgregar <= 0) return;

    addItem(
      {
        cartKey: currentCartKey,
        id,
        estilo,
        talla: tallaSeleccionada,
        color: colorSeleccionado || undefined,
        precio: precioFinal,
        precioOriginal: precio,
        dcto: dcto ?? null,
        imagen: getImageForColor(images, colorSeleccionado)?.thumbUrl ?? "",
        stockMax: variantStock,
      },
      cantidad,
    );
    setAdded(true);
  }

  const seleccionCompleta =
    tallaSeleccionada !== "" && (!tieneColores || colorSeleccionado !== "");
  const canAdd = seleccionCompleta && disponibleParaAgregar > 0;

  // El botón indica el siguiente paso pendiente
  const addLabel = added
    ? "Agregado al carrito ✓"
    : !tallaSeleccionada
      ? "Selecciona una talla"
      : tieneColores && !colorSeleccionado
        ? "Selecciona un color"
        : disponibleParaAgregar <= 0
          ? "Sin unidades disponibles"
          : "Agregar al carrito";

  return (
    <div className="grid gap-12 md:grid-cols-2 md:gap-20">
      {/* Galería */}
      <div className="flex flex-col gap-3">
        <div className="relative aspect-[4/5] overflow-hidden bg-riviere-stone">
          {imagenActiva ? (
            <Image
              key={imagenActiva.id}
              src={imagenActiva.url}
              alt={`Camisa RIVIERE estilo ${estilo}`}
              fill
              priority
              unoptimized
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs uppercase tracking-[0.3em] text-riviere-smoke/60">
              Imagen no disponible
            </div>
          )}
        </div>
        {images.length > 1 && (
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
            {images.map((img, i) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setImagenActivaId(img.id)}
                aria-label={`Ver imagen ${i + 1}`}
                aria-current={img.id === imagenActiva?.id}
                className={`relative aspect-[4/5] overflow-hidden bg-riviere-stone transition ${
                  img.id === imagenActiva?.id
                    ? "ring-1 ring-riviere-ink"
                    : "opacity-70 hover:opacity-100"
                }`}
              >
                <Image
                  src={img.thumbUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="80px"
                  className="object-cover"
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Información + controles */}
      <div className="flex flex-col justify-center">
        <p className="mb-4 text-xs uppercase tracking-[0.3em] text-riviere-smoke">
          {categoria}
        </p>

        <h1 className="text-3xl font-light uppercase tracking-[0.2em] md:text-4xl">
          {nombre || estilo}
        </h1>
        <p className="mt-2 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
          {estilo}
        </p>

        <div className="mt-5 flex items-baseline gap-3">
          <p className="text-2xl font-light">
            {currencyFormatter.format(precioFinal)}
          </p>
          {dcto ? (
            <>
              <p className="text-sm text-riviere-smoke line-through">
                {currencyFormatter.format(precio)}
              </p>
              <span className="text-xs uppercase tracking-[0.1em] text-red-600">
                -{dcto}%
              </span>
            </>
          ) : null}
        </div>

        <div className="mt-8 space-y-7 border-t border-riviere-ink/10 pt-8">
          <div>
            <p className="mb-3 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
              Características
            </p>
            <p className="text-sm tracking-wide text-riviere-smoke">
              {caracteristicas || "Diseño clásico"}
              {" · "}
              {mangaCorta ? "Manga corta" : "Manga larga"}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`h-2 w-2 rounded-full ${
                disponible ? "bg-emerald-600" : "bg-riviere-smoke/50"
              }`}
            />
            <span className="text-xs uppercase tracking-[0.2em] text-riviere-smoke">
              {disponible ? "Disponible" : "Agotado"}
            </span>
          </div>
        </div>

        {disponible && (
          <div className="mt-12 flex flex-col gap-5">
            {/* Paso 1: Talla */}
            <div>
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <p className="text-xs uppercase tracking-[0.2em] text-riviere-smoke">
                  {tieneColores && "1. "}Talla
                  {tallaSeleccionada && (
                    <span className="text-riviere-ink"> — {tallaSeleccionada}</span>
                  )}
                </p>
                <Link
                  href="/guia-de-tallas"
                  className="text-[11px] uppercase tracking-[0.14em] text-riviere-smoke/60 transition-colors hover:text-riviere-ink"
                >
                  Guía de tallas →
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                {tallas.map((t) => {
                  const hayStock = tallaDisponible(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => hayStock && handleTallaChange(t)}
                      disabled={!hayStock}
                      aria-pressed={tallaSeleccionada === t}
                      title={hayStock ? undefined : "Agotada"}
                      className={`min-w-[3rem] border px-4 py-2.5 text-xs uppercase tracking-[0.14em] transition-colors ${
                        tallaSeleccionada === t
                          ? "border-riviere-ink bg-riviere-ink text-white"
                          : hayStock
                            ? "border-riviere-ink/15 hover:border-riviere-ink"
                            : "cursor-not-allowed border-riviere-ink/8 text-riviere-smoke/30 line-through"
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paso 2: Color — solo si hay varios */}
            {tieneColores && (
              <div>
                <p className="mb-3 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
                  2. Color
                  {colorSeleccionado && (
                    <span className="text-riviere-ink"> — {colorSeleccionado}</span>
                  )}
                </p>
                {!tallaSeleccionada ? (
                  <p className="text-xs tracking-wide text-riviere-smoke/70">
                    Elige una talla para ver los colores disponibles ({colores.join(", ")}).
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {colores.map((c) => {
                      const hayStock = coloresDisponibles.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => hayStock && handleColorChange(c)}
                          disabled={!hayStock}
                          aria-pressed={colorSeleccionado === c}
                          title={hayStock ? undefined : `Agotado en talla ${tallaSeleccionada}`}
                          className={`border px-4 py-2.5 text-xs uppercase tracking-[0.14em] transition-colors ${
                            colorSeleccionado === c
                              ? "border-riviere-ink bg-riviere-ink text-white"
                              : hayStock
                                ? "border-riviere-ink/15 hover:border-riviere-ink"
                                : "cursor-not-allowed border-riviere-ink/8 text-riviere-smoke/30 line-through"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Aviso de pocas unidades */}
            {seleccionCompleta && variantStock > 0 && variantStock <= 3 && (
              <p className="text-xs uppercase tracking-[0.14em] text-amber-700">
                {variantStock === 1
                  ? "¡Última unidad disponible!"
                  : `¡Solo quedan ${variantStock} unidades!`}
              </p>
            )}

            {/* Cantidad */}
            <div>
              <p className="mb-3 text-xs uppercase tracking-[0.2em] text-riviere-smoke">
                Cantidad
                {cantidadEnCarrito > 0 && (
                  <span className="ml-2 normal-case tracking-normal text-riviere-smoke/60">
                    ({cantidadEnCarrito} en carrito · {disponibleParaAgregar} disponible
                    {disponibleParaAgregar !== 1 ? "s" : ""})
                  </span>
                )}
              </p>
              <div className="flex w-fit items-center border border-riviere-ink/15">
                <button
                  type="button"
                  onClick={() => setCantidad((q) => Math.max(1, q - 1))}
                  disabled={cantidad <= 1}
                  className="px-4 py-2 text-sm transition-colors hover:bg-riviere-stone disabled:opacity-30"
                >
                  −
                </button>
                <span className="w-10 select-none text-center text-sm tabular-nums">
                  {cantidad}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCantidad((q) => Math.min(disponibleParaAgregar, q + 1))
                  }
                  disabled={cantidad >= disponibleParaAgregar || !seleccionCompleta}
                  className="px-4 py-2 text-sm transition-colors hover:bg-riviere-stone disabled:opacity-30"
                >
                  +
                </button>
              </div>
            </div>

            {/* Acciones */}
            <div className="flex flex-col gap-3">
              <Button
                onClick={handleAdd}
                disabled={!canAdd}
                size="lg"
                className={`w-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  added
                    ? "border-emerald-700 bg-emerald-700 hover:bg-emerald-700"
                    : "border-riviere-ink bg-riviere-ink hover:bg-riviere-ink/85"
                } text-white`}
              >
                {addLabel}
              </Button>

              {added && (
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="w-full border-riviere-ink text-riviere-ink hover:bg-riviere-ink hover:text-white"
                >
                  <Link href="/carrito">Ver carrito →</Link>
                </Button>
              )}
            </div>
          </div>
        )}

        <div className={disponible ? "mt-4" : "mt-12"}>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="border-riviere-ink/30 text-riviere-ink hover:bg-riviere-ink hover:text-white"
          >
            <Link href="/catalogo">← Volver al catálogo</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
