import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendUtmifyEvent } from "@/lib/utmify";
import { sendMetaEvent, type PixelSource } from "@/lib/meta-capi";
import { gatewayGetTransaction, activeGatewayName } from "@/lib/payment-gateway";
import { notifyOrderStatusChange, sendPendingReminderMail, sendPendingRecoveryMail } from "@/lib/order-mail";
import { waitUntil } from "@vercel/functions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Avança o pedido sozinho pelo tempo médio de operação (confirmado → 1 dia depois
// em preparação → 1 dia depois enviado), mandando o e-mail de cada etapa. O admin
// pode sempre mexer manualmente depois (PATCH /api/pedidos/[id]) — isso só cobre
// o caso comum. Datas certas é que destravam o próximo cron a pegar; nunca reage
// num pedido já adiantado manualmente.
async function advanceOrderStages() {
  let toProcessing = 0;
  let toShipped = 0;
  const oneDayAgo = new Date(Date.now() - ONE_DAY_MS);

  const confirmedOrders = await prisma.order.findMany({
    where: { status: "CONFIRMED", confirmedAt: { lte: oneDayAgo } },
  });
  for (const order of confirmedOrders) {
    try {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: "PROCESSING", preparingAt: new Date() },
      });
      await prisma.orderStatusHistory.create({
        data: { orderId: order.id, status: "PROCESSING", note: "Avançado automaticamente (1 dia após confirmação)" },
      });
      notifyOrderStatusChange(order, order.status, "PROCESSING").catch((e) => console.error("[order-mail] auto-advance:", e));
      toProcessing++;
    } catch (e) {
      console.error(`[Cron/advance] erro ao avançar ${order.orderNumber} para PROCESSING:`, e);
    }
  }

  const processingOrders = await prisma.order.findMany({
    where: { status: "PROCESSING", preparingAt: { lte: oneDayAgo } },
  });
  for (const order of processingOrders) {
    try {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: "SHIPPED", shippedAt: new Date() },
      });
      await prisma.orderStatusHistory.create({
        data: { orderId: order.id, status: "SHIPPED", note: "Avançado automaticamente (1 dia em preparação)" },
      });
      notifyOrderStatusChange(order, order.status, "SHIPPED").catch((e) => console.error("[order-mail] auto-advance:", e));
      toShipped++;
    } catch (e) {
      console.error(`[Cron/advance] erro ao avançar ${order.orderNumber} para SHIPPED:`, e);
    }
  }

  return { toProcessing, toShipped };
}

const MINUTE_MS = 60 * 1000;

// Lembrete sem cupom aos 20min parado em PENDING, recuperação com cupom de
// 10% 40min depois (1h no total). Cada um dispara uma vez só (campo
// *SentAt). Mesma janela de 3 dias do resto do cron pra não reagir a pedido
// antigo/travado por outro motivo.
async function sendPendingCartEmails(since: Date) {
  let reminders = 0;
  let recoveries = 0;

  const reminderCutoff = new Date(Date.now() - 20 * MINUTE_MS);
  const toRemind = await prisma.order.findMany({
    where: {
      status: "PENDING", paymentStatus: "PENDING", paymentMethod: "pix",
      createdAt: { gte: since, lte: reminderCutoff },
      pendingReminderSentAt: null,
    },
  });
  for (const order of toRemind) {
    try {
      await prisma.order.update({ where: { id: order.id }, data: { pendingReminderSentAt: new Date() } });
      await sendPendingReminderMail(order);
      reminders++;
    } catch (e) {
      console.error(`[Cron/pending-cart] erro no lembrete ${order.orderNumber}:`, e);
    }
  }

  const recoveryCutoff = new Date(Date.now() - 60 * MINUTE_MS);
  const toRecover = await prisma.order.findMany({
    where: {
      status: "PENDING", paymentStatus: "PENDING", paymentMethod: "pix",
      createdAt: { gte: since, lte: recoveryCutoff },
      pendingRecoverySentAt: null,
    },
  });
  for (const order of toRecover) {
    try {
      await prisma.order.update({ where: { id: order.id }, data: { pendingRecoverySentAt: new Date() } });
      await sendPendingRecoveryMail(order, 10);
      recoveries++;
    } catch (e) {
      console.error(`[Cron/pending-cart] erro na recuperação ${order.orderNumber}:`, e);
    }
  }

  return { reminders, recoveries };
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  const isCronSecret = cronSecret && authHeader === `Bearer ${cronSecret}`;

  if (!isVercelCron && !isCronSecret) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const since = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const pendingOrders = await prisma.order.findMany({
    where: {
      paymentStatus: "PENDING",
      paymentMethod: "pix",
      mpPaymentId: { not: null },
      createdAt: { gte: since },
    },
    include: { items: true },
  });

  let confirmed = 0;

  for (const order of pendingOrders) {
    try {
      const status = await gatewayGetTransaction(order.mpPaymentId!);
      if (status !== "APPROVED") continue;

      await prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: "PAID", status: "CONFIRMED", confirmedAt: new Date() },
      });
      await prisma.orderStatusHistory.create({
        data: { orderId: order.id, status: "CONFIRMED", note: `PIX aprovado — detectado via cron (${activeGatewayName})` },
      });

      notifyOrderStatusChange(order, order.status, "CONFIRMED").catch((e) => console.error("[order-mail] cron:", e));

      const addr = order.shippingAddress as Record<string, string> | null;
      const utms = (order as unknown as { utmData: Record<string, string> | null }).utmData;
      const nameParts = (addr?.name || "Cliente").split(" ");
      const fbc = utms?.fbc || null;
      const fbp = utms?.fbp || null;
      const externalId = utms?.externalId || null;
      const pixelSource = (utms?.pixelSource as PixelSource | undefined) || null;

      waitUntil(
        sendUtmifyEvent(
          order.orderNumber, "paid",
          { name: addr?.name || "Cliente", email: order.email, phone: addr?.phone },
          order.items.map((i) => ({ id: i.productId || "item", name: i.name, quantity: i.quantity, priceInCents: Math.round(Number(i.price) * 100) })),
          Math.round(Number(order.total) * 100),
          order.createdAt, utms, "pix"
        ).catch((e) => console.error("[Cron/UTMify]", e))
      );

      waitUntil(
        sendMetaEvent({
          eventName: "Purchase", eventId: `${order.orderNumber}-purchase`,
          email: order.email, phone: addr?.phone || null,
          firstName: nameParts[0] || null, lastName: nameParts.slice(1).join(" ") || null,
          value: Number(order.total), currency: "BRL",
          contents: order.items.map((i) => ({ id: i.productId || "item", quantity: i.quantity })),
          orderId: order.orderNumber, fbc, fbp, externalId, pixelSource,
        }).catch((e) => console.error("[Cron/Meta]", e))
      );

      confirmed++;
      console.log(`[Cron/${activeGatewayName}] ${order.orderNumber} → PAID (R$${order.total})`);
    } catch (e) {
      console.error(`[Cron] erro ao checar ${order.orderNumber}:`, e);
    }
  }

  const { toProcessing, toShipped } = await advanceOrderStages();
  // Desligado em 19/12/2026: 17 lembretes + 17 cupons de 10% enviados, 0 usados,
  // 0 vendas recuperadas — sem retorno nenhum até agora. Função continua pronta
  // em sendPendingCartEmails(), é só chamar de novo se quiser retomar.
  const reminders = 0;
  const recoveries = 0;

  return NextResponse.json({ checked: pendingOrders.length, confirmed, toProcessing, toShipped, reminders, recoveries });
}
