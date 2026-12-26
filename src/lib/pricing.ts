export function precioConDcto(precio: number, dcto: number | null): number {
  if (!dcto) return precio;
  return Math.round(precio * (1 - dcto / 100));
}
