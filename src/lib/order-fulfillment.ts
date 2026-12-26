import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { sendOrderConfirmedEmail, sendOrderFailedEmail } from "./email";
import {
  getCheckoutIntent,
  markCheckoutIntent,
  type IntentPayload,
} from "./checkout-intents";

type FulfillStatus = "updated" | "already_processed" | "not_found" | "amount_mismatch";

const TX_OPTIONS = { maxWait: 5_000, timeout: 10_000 };

export async function fulfillOrder(
  reference: string,
  newStatus: "PAID" | "FAILED",
  wompiTransactionId?: string,
): Promise<FulfillStatus> {
  const order = await prisma.order.findUnique({
    where: { reference },
    include: { items: true },
  });

  if (!order) return "not_found";

  if (newStatus === "PAID") {
    // Cambio de estado y descuento de stock en una sola transacción: si falla,
    // la orden sigue PENDING_PAYMENT y un reintento la procesa completa
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: { reference, status: "PENDING_PAYMENT" },
        data: {
          status: "PAID",
          ...(wompiTransactionId ? { wompiTransactionId } : {}),
        },
      });
      if (result.count === 0) return false;

      for (const item of order.items) {
        await tx.productVariant.updateMany({
          where: {
            productId: item.productId,
            talla: item.talla,
            color: item.color,
            cantidad: { gte: item.cantidad },
          },
          data: { cantidad: { decrement: item.cantidad } },
        });
      }
      return true;
    }, TX_OPTIONS);

    if (!updated) return "already_processed";

    // Solo la ejecución que hizo la transición envía el correo
    try {
      await sendOrderConfirmedEmail({
        reference: order.reference,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        customerCity: order.customerCity,
        customerDepartment: order.customerDepartment,
        customerAddress: order.customerAddress,
        total: order.total,
        envio: order.envio,
        items: order.items,
        discountCode: order.discountCode,
        discountAmount: order.discountAmount,
        createdAt: order.createdAt,
      });
    } catch (err) {
      console.error("[fulfillOrder] email (confirmed) failed:", err);
    }

    return "updated";
  }

  const result = await prisma.order.updateMany({
    where: { reference, status: "PENDING_PAYMENT" },
    data: {
      status: newStatus,
      ...(wompiTransactionId ? { wompiTransactionId } : {}),
    },
  });

  if (result.count === 0) return "already_processed";

  try {
    await sendOrderFailedEmail({
      reference: order.reference,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      customerCity: order.customerCity,
      customerDepartment: order.customerDepartment,
      customerAddress: order.customerAddress,
      total: order.total,
      envio: order.envio,
      items: order.items,
      discountCode: order.discountCode,
      discountAmount: order.discountAmount,
    });
  } catch (err) {
    console.error("[fulfillOrder] email (failed) failed:", err);
  }

  return "updated";
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export async function finalizeCheckout(
  reference: string,
  newStatus: "PAID" | "FAILED",
  wompiTransactionId?: string,
  paidAmountInCents?: number,
): Promise<FulfillStatus> {
  const intent = await getCheckoutIntent(reference);
  if (!intent) {
    const existing = await prisma.order.findUnique({
      where: { reference },
      select: { id: true },
    });
    return existing ? "already_processed" : "not_found";
  }

  if (newStatus === "FAILED") {
    await markCheckoutIntent(reference, {
      status: "FAILED",
      wompiTransactionId,
    });
    return "updated";
  }

  const payload = intent.payload as IntentPayload;

  // El monto cobrado debe ser exactamente el total firmado al crear el checkout
  if (
    typeof paidAmountInCents === "number" &&
    paidAmountInCents !== payload.total * 100
  ) {
    console.error(
      `[finalizeCheckout] ${reference} amount mismatch: paid ${paidAmountInCents}, expected ${payload.total * 100}`,
    );
    return "amount_mismatch";
  }

  const orderExists = await prisma.order.findUnique({
    where: { reference },
    select: { id: true },
  });

  if (!orderExists) {
    // Crear la orden, consumir el intent y contar el uso del código es atómico.
    // La unicidad de orders.reference garantiza una sola orden: una ejecución
    // concurrente falla con P2002, su transacción se revierte y no cuenta el uso.
    try {
      await prisma.$transaction(async (tx) => {
        await tx.order.create({
          data: {
            reference,
            status: "PENDING_PAYMENT",
            total: payload.total,
            envio: payload.envio,
            customerName: payload.customer.nombre,
            customerEmail: payload.customer.email,
            customerPhone: payload.customer.telefono,
            customerCity: payload.customer.ciudad,
            customerDepartment: payload.customer.departamento,
            customerAddress: payload.customer.direccion,
            wompiTransactionId,
            // Snapshot guardado al crear el checkout; nunca se recalcula
            discountCode: payload.discount?.code ?? null,
            discountType: payload.discount?.type ?? null,
            discountValue: payload.discount?.value ?? null,
            discountAmount: payload.discount?.amount ?? 0,
            items: {
              create: payload.items,
            },
          },
        });

        await tx.checkoutIntent.update({
          where: { reference },
          data: {
            status: "PAID",
            consumedAt: new Date(),
            ...(wompiTransactionId ? { wompiTransactionId } : {}),
          },
        });

        if (payload.discount) {
          // updateMany no falla si el código fue eliminado: la orden conserva el snapshot
          await tx.discountCode.updateMany({
            where: { code: payload.discount.code },
            data: { usedCount: { increment: 1 } },
          });
        }
      }, TX_OPTIONS);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      // Otra ejecución creó la orden primero; se continúa con fulfillOrder
    }
  }

  // Reintentable: solo procesa si la orden sigue PENDING_PAYMENT
  return fulfillOrder(reference, "PAID", wompiTransactionId);
}
