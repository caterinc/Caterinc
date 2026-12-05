import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { OrderStatus } from "@prisma/client";
import { notifyOrderStatusChange } from "@/lib/order-mail";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const order = await prisma.order.findFirst({
    where: {
      OR: [{ id: params.id }, { orderNumber: params.id }],
    },
    include: {
      items: { include: { product: true, variant: true } },
      statusHistory: { orderBy: { createdAt: "asc" } },
      user: { select: { id: true, name: true, email: true, phone: true } },
    },
  });

  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const userId = (session.user as { id: string; role: string }).id;
  const isAdmin = (session.user as { role: string }).role === "ADMIN";

  if (!isAdmin && order.userId !== userId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json(order);
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { status, trackingCode, note, paymentStatus, deliveryProgress, deliveryProgressAuto } = body;

  const current = await prisma.order.findUnique({ where: { id: params.id } });
  if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const updateData: Record<string, unknown> = {};
  if (paymentStatus) updateData.paymentStatus = paymentStatus;
  if (deliveryProgressAuto !== undefined) updateData.deliveryProgressAuto = Boolean(deliveryProgressAuto);
  if (deliveryProgress !== undefined) {
    updateData.deliveryProgress = Math.max(0, Math.min(100, Math.round(Number(deliveryProgress))));
  }

  // When tracking code is set → auto-advance to SHIPPED
  let effectiveStatus: OrderStatus | undefined = status as OrderStatus | undefined;
  if (
    trackingCode !== undefined &&
    trackingCode !== "" &&
    trackingCode !== null &&
    !effectiveStatus &&
    (current.status === "CONFIRMED" || current.status === "PROCESSING")
  ) {
    effectiveStatus = "SHIPPED";
  }
  if (trackingCode !== undefined) updateData.trackingCode = trackingCode;

  // Âncora do progresso automático: grava quando o pedido entrou em cada etapa.
  if (effectiveStatus && effectiveStatus !== current.status) {
    if (effectiveStatus === "CONFIRMED") updateData.confirmedAt = new Date();
    if (effectiveStatus === "PROCESSING") updateData.preparingAt = new Date();
    if (effectiveStatus === "SHIPPED") updateData.shippedAt = new Date();
  }

  const order = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.update({
      where: { id: params.id },
      data: {
        ...updateData,
        ...(effectiveStatus ? { status: effectiveStatus } : {}),
      },
    });

    if (effectiveStatus) {
      await tx.orderStatusHistory.create({
        data: {
          orderId: params.id,
          status: effectiveStatus,
          note: note || (effectiveStatus === "SHIPPED" && trackingCode ? `Código de rastreio adicionado: ${trackingCode}` : null),
        },
      });
    }

    return updated;
  });

  if (effectiveStatus && effectiveStatus !== current.status) {
    notifyOrderStatusChange(order, current.status, effectiveStatus).catch((e) => console.error("[order-mail] pedidos/[id]:", e));
  }

  return NextResponse.json(order);
}
