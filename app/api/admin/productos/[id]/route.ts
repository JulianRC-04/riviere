import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  addProductColor,
  deleteProduct,
  productAdminErrorResponse,
  removeProductColor,
  setProductArchived,
} from "@/src/lib/product-admin";
import { revalidateProductPages } from "@/src/lib/product-gallery";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function handleError(err: unknown, scope: string) {
  const known = productAdminErrorResponse(err);
  if (known) return NextResponse.json({ error: known.error }, { status: known.status });
  console.error(`[admin/productos] ${scope}`, err);
  return NextResponse.json({ error: "Error interno" }, { status: 500 });
}

// { action: "archive" | "restore" | "addColor" | "removeColor", color? }
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as { action?: unknown; color?: unknown };

    switch (body.action) {
      case "archive":
      case "restore":
        await setProductArchived(id, body.action === "archive");
        break;
      case "addColor":
        await addProductColor(id, body.color);
        break;
      case "removeColor":
        await removeProductColor(id, String(body.color ?? ""));
        break;
      default:
        return NextResponse.json({ error: "Acción inválida" }, { status: 400 });
    }

    await revalidateProductPages(id);
    revalidatePath("/admin");
    revalidatePath("/admin/orden");
    return NextResponse.json({ ok: true });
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
    const { id } = await params;
    const product = await deleteProduct(id);
    revalidatePath("/admin/productos");
    revalidatePath(`/producto/${product.estilo}`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleError(err, "DELETE");
  }
}
