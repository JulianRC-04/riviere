import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { createProduct, productAdminErrorResponse } from "@/src/lib/product-admin";

export const runtime = "nodejs";

// Crea un producto oculto: { estilo, precio, dcto?, caracteristicas?, material?, descripcion?, colores?, mangaCorta? }
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }

  try {
    const product = await createProduct({
      estilo: body.estilo,
      precio: body.precio,
      dcto: body.dcto,
      caracteristicas: body.caracteristicas,
      material: body.material,
      descripcion: body.descripcion,
      colores: body.colores,
      mangaCorta: body.mangaCorta,
    });
    revalidatePath("/admin/productos");
    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    const known = productAdminErrorResponse(err);
    if (known) return NextResponse.json({ error: known.error }, { status: known.status });
    console.error("[admin/productos] POST", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
