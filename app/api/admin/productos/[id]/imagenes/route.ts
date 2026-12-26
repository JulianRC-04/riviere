import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { ImageValidationError, MAX_UPLOAD_BYTES } from "@/src/lib/storage";
import {
  addProductImage,
  galleryErrorResponse,
  reorderProductImages,
  revalidateProductPages,
} from "@/src/lib/product-gallery";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function handleError(err: unknown, scope: string) {
  if (err instanceof ImageValidationError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  const known = galleryErrorResponse(err);
  if (known) return NextResponse.json({ error: known.error }, { status: known.status });
  console.error(`[admin/imagenes] ${scope}`, err);
  return NextResponse.json({ error: "Error interno" }, { status: 500 });
}

// Sube una imagen: multipart con `file` y opcionalmente `color`
export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
      return NextResponse.json({ error: "La imagen supera el máximo de 4 MB" }, { status: 413 });
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Falta el archivo" }, { status: 400 });
    }
    const color = typeof form.get("color") === "string" ? String(form.get("color")) : "";

    const image = await addProductImage(id, Buffer.from(await file.arrayBuffer()), color);
    await revalidateProductPages(id);
    return NextResponse.json({ image }, { status: 201 });
  } catch (err) {
    return handleError(err, "POST");
  }
}

// Reordena la galería: { order: string[] }
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = (await req.json()) as { order?: unknown };
    if (!Array.isArray(body.order) || !body.order.every((v) => typeof v === "string")) {
      return NextResponse.json({ error: "Orden inválido" }, { status: 400 });
    }
    await reorderProductImages(id, body.order as string[]);
    await revalidateProductPages(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err, "PATCH");
  }
}
