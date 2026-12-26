import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/src/lib/prisma";
import {
  checkDiscountCodeConsistency,
  parseDiscountCodeInput,
} from "@/src/lib/discount-codes";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const parsed = parseDiscountCodeInput(await req.json());
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const { code, type, value } = parsed.data;
    if (!code || !type || value === undefined) {
      return NextResponse.json(
        { error: "Código, tipo y valor son obligatorios" },
        { status: 400 },
      );
    }

    const data = {
      ...parsed.data,
      code,
      type,
      value,
      startsAt: parsed.data.startsAt ?? null,
      expiresAt: parsed.data.expiresAt ?? null,
    };

    const inconsistency = checkDiscountCodeConsistency(data);
    if (inconsistency) {
      return NextResponse.json({ error: inconsistency }, { status: 400 });
    }

    const created = await prisma.discountCode.create({ data });
    return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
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
