import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/src/lib/prisma";
import {
  checkDiscountCodeConsistency,
  parseDiscountCodeInput,
} from "@/src/lib/discount-codes";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const parsed = parseDiscountCodeInput(await req.json());
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const current = await prisma.discountCode.findUnique({ where: { id } });
    if (!current) {
      return NextResponse.json({ error: "Código no encontrado" }, { status: 404 });
    }

    const changes = parsed.data;

    // Un código usado conserva su configuración original (código, tipo y valor)
    if (current.usedCount > 0) {
      const locked =
        (changes.code !== undefined && changes.code !== current.code) ||
        (changes.type !== undefined && changes.type !== current.type) ||
        (changes.value !== undefined && changes.value !== current.value);
      if (locked) {
        return NextResponse.json(
          {
            error:
              "Este código ya fue usado: no se puede cambiar el código, el tipo ni el valor. Puedes desactivarlo o ajustar vigencia y límites.",
          },
          { status: 409 },
        );
      }
    }

    const inconsistency = checkDiscountCodeConsistency({
      type: changes.type ?? current.type,
      value: changes.value ?? current.value,
      startsAt: changes.startsAt !== undefined ? changes.startsAt : current.startsAt,
      expiresAt: changes.expiresAt !== undefined ? changes.expiresAt : current.expiresAt,
    });
    if (inconsistency) {
      return NextResponse.json({ error: inconsistency }, { status: 400 });
    }

    // Filtra por usedCount para que no se cambie la configuración si se usó mientras tanto
    const result = await prisma.discountCode.updateMany({
      where: current.usedCount > 0 ? { id } : { id, usedCount: 0 },
      data: changes,
    });
    if (result.count === 0) {
      return NextResponse.json(
        { error: "El código fue usado mientras lo editabas. Recarga e intenta de nuevo." },
        { status: 409 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "Ya existe un código con ese nombre" },
        { status: 409 },
      );
    }
    console.error("[admin/codigos]", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const { id } = await params;
    // Solo se eliminan códigos nunca usados; los usados se desactivan
    const result = await prisma.discountCode.deleteMany({
      where: { id, usedCount: 0 },
    });

    if (result.count === 0) {
      const exists = await prisma.discountCode.findUnique({
        where: { id },
        select: { id: true },
      });
      return exists
        ? NextResponse.json(
            { error: "Este código ya fue usado: desactívalo en lugar de eliminarlo." },
            { status: 409 },
          )
        : NextResponse.json({ error: "Código no encontrado" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[admin/codigos]", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
