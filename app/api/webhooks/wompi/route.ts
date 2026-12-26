import { NextRequest, NextResponse } from "next/server";
import { getWompiTransaction, validateWebhookSignature } from "@/src/lib/wompi";
import { finalizeCheckout } from "@/src/lib/order-fulfillment";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (
      !body?.signature?.properties ||
      !body?.signature?.checksum ||
      typeof body?.timestamp !== "number"
    ) {
      return NextResponse.json({ error: "Payload inválido" }, { status: 400 });
    }

    if (!validateWebhookSignature(body)) {
      return NextResponse.json({ error: "Firma inválida" }, { status: 401 });
    }

    if (body.event === "transaction.updated") {
      const eventTxn = body.data?.transaction as { id?: unknown } | undefined;
      if (typeof eventTxn?.id !== "string" || !eventTxn.id) {
        return NextResponse.json({ ok: true });
      }

      // Defensa en profundidad: los datos que cuentan vienen de la API de Wompi,
      // no del cuerpo del evento (la firma solo cubre algunos campos)
      const txn = await getWompiTransaction(eventTxn.id);
      if (!txn) {
        // 5xx para que Wompi reintente más tarde
        return NextResponse.json({ error: "Transacción no disponible" }, { status: 503 });
      }
      if (txn.currency !== "COP") {
        console.error(`[webhooks/wompi] moneda inesperada ${txn.currency} en ${txn.id}`);
        return NextResponse.json({ ok: true });
      }

      const {
        reference,
        status,
        id: wompiTransactionId,
        amount_in_cents: amountInCents,
      } = txn;

      if (status === "APPROVED") {
        await finalizeCheckout(
          reference,
          "PAID",
          wompiTransactionId,
          amountInCents,
        ).catch(console.error);
      } else if (
        status === "DECLINED" ||
        status === "ERROR" ||
        status === "VOIDED"
      ) {
        await finalizeCheckout(reference, "FAILED", wompiTransactionId).catch(
          console.error,
        );
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[webhooks/wompi]", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
