type ImageLike = { color: string };

/** La imagen principal es la primera de la galería. */
export function getMainImage<T extends ImageLike>(images: T[]): T | null {
  return images[0] ?? null;
}

/** Primera imagen asignada al color; si no hay, la principal. */
export function getImageForColor<T extends ImageLike>(
  images: T[],
  color: string,
): T | null {
  return (color && images.find((i) => i.color === color)) || getMainImage(images);
}
