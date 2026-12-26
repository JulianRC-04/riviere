// Migra las imágenes de producto de public/images a Supabase Storage.
//   {estilo}.png          -> imagen principal (color "")
//   {estilo}-{COLOR}.png  -> imagen del color (COLOR en mayúsculas, espacios = "-")
// Idempotente: omite los productos que ya tienen imágenes en la BD.
//
// Simulación (no escribe nada):  npx tsx --env-file=.env scripts/migrate-images.ts
// Ejecutar:                      npx tsx --env-file=.env scripts/migrate-images.ts --apply
import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";
import { prisma } from "../src/lib/prisma";
import { addProductImage } from "../src/lib/product-gallery";

const IMAGES_DIR = path.join(process.cwd(), "public", "images");
const EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp"];
const apply = process.argv.includes("--apply");

function findFile(base: string): string | null {
  for (const ext of EXTENSIONS) {
    const file = path.join(IMAGES_DIR, `${base}${ext}`);
    if (existsSync(file)) return file;
  }
  return null;
}

const colorFileName = (color: string) => color.trim().toUpperCase().replace(/\s+/g, "-");

async function main() {
  console.log(apply ? "== MIGRANDO ==" : "== SIMULACIÓN (usa --apply para migrar) ==");

  const products = await prisma.product.findMany({
    orderBy: [{ sortOrder: "asc" }, { estilo: "asc" }],
    include: {
      variantes: { select: { color: true } },
      _count: { select: { images: true } },
    },
  });

  const used = new Set<string>();
  let uploaded = 0;
  let skipped = 0;
  const missing: string[] = [];
  const failed: string[] = [];

  for (const product of products) {
    const colors = [...new Set(product.variantes.map((v) => v.color).filter(Boolean))];
    const plan: Array<{ file: string; color: string }> = [];

    const main = findFile(product.estilo);
    if (main) plan.push({ file: main, color: "" });
    else missing.push(product.estilo);

    for (const color of colors) {
      const file = findFile(`${product.estilo}-${colorFileName(color)}`);
      if (file) plan.push({ file, color });
    }
    plan.forEach((p) => used.add(path.basename(p.file)));

    if (product._count.images > 0) {
      skipped++;
      console.log(`${product.estilo}: ya tiene ${product._count.images} imágenes, se omite`);
      continue;
    }
    if (plan.length === 0) continue;

    const label = plan.map((p) => `${path.basename(p.file)}${p.color ? ` [${p.color}]` : ""}`).join(", ");
    if (!apply) {
      console.log(`${product.estilo}: ${label}`);
      uploaded += plan.length;
      continue;
    }

    for (const item of plan) {
      try {
        await addProductImage(product.id, readFileSync(item.file), item.color);
        uploaded++;
      } catch (err) {
        failed.push(`${path.basename(item.file)}: ${err instanceof Error ? err.message : err}`);
      }
    }
    console.log(`${product.estilo}: ${label}`);
  }

  const unused = readdirSync(IMAGES_DIR).filter(
    (f) => EXTENSIONS.includes(path.extname(f).toLowerCase()) && !used.has(f),
  );

  console.log("\n== RESUMEN ==");
  console.log(`Productos: ${products.length}`);
  console.log(`${apply ? "Imágenes subidas" : "Imágenes a subir"}: ${uploaded}`);
  console.log(`Productos omitidos (ya migrados): ${skipped}`);
  console.log(`Productos sin imagen principal: ${missing.length ? missing.join(", ") : "ninguno"}`);
  if (failed.length) console.log(`Errores (${failed.length}):\n  ${failed.join("\n  ")}`);
  console.log(`Archivos de public/images que no son de ningún producto (${unused.length}):\n  ${unused.join("\n  ")}`);

  await prisma.$disconnect();
  process.exit(failed.length ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
