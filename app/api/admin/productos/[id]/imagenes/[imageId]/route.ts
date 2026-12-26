import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  deleteProductImage,
  galleryErrorResponse,
  revalidateProductPages,
  updateProductImageColor,
} from "@/src/lib/product-gallery";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; imageId: string }> };

function handleError(err: unknown, scope: string) {
  const known = galleryErrorResponse(err);
  if (known) return NextResponse.json({ error: known.error }, { status: known.status });
  console.error(`[admin/imagenes] ${scope}`, err);
  return NextResponse.json({ error: "Error interno" }, { status: 500 });
}

// Cambia el color asignado: { color: string } ("" = general)
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id, imageId } = await params;
    const body = (await req.json()) as { color?: unknown };
    if (typeof body.color !== "string") {
      return NextResponse.json({ error: "Color inválido" }, { status: 400 });
    }
    const image = await updateProductImageColor(id, imageId, body.color);
    await revalidateProductPages(id);
    return NextResponse.json({ image });
  } catch (err) {
    return handleError(err, "PATCH");
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id, imageId } = await params;
    await deleteProductImage(id, imageId);
    await revalidateProductPages(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err, "DELETE");
  }
}
