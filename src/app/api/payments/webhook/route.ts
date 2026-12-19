import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendUtmifyEvent } from "@/lib/utmify";
import { sendMetaEvent, type PixelSource } from "@/lib/meta-capi";
import { notifyOrderStatusChange } from "@/lib/order-mail";
import { activeGatewayName } from "@/lib/payment-gateway";
import { mercadopagoGetTransaction } from "@/lib/mercadopago";
import { WebhookSignatureValidator } from "mercadopago";
import { waitUntil } from "@vercel/functions";
import type { Order, OrderItem } from "@prisma/client";

export const dynamic = "force-dynamic";

type OrderWithItems = Order & { items: OrderItem[] };

async function firePostPaymentEvents(order: OrderWithItems) {
  const addr  = order.shippingAddress as Record<string, string> | null;
  const utms  = (order as unknown as { utmData: Record<string, string> | null }).utmData;
  const nameParts = (addr?.name || "Cliente").split(" ");
  const fbc   = utms?.fbc || null;
  const fbp   = utms?.fbp || null;
  const externalId = utms?.externalId || null;
  const pixelSource = (utms?.pixelSource as PixelSource | undefined) || null;

  waitUntil(
    sendUtmifyEvent(
      order.orderNumber, "paid",
      { name: addr?.name || "Cliente", email: order.email, phone: addr?.phone },
      order.items.map((i) => ({ id: i.productId || "item", name: i.name, quantity: i.quantity, priceInCents: Math.round(Number(i.price) * 100) })),
      Math.round(Number(order.total) * 100),
      order.createdAt, utms, order.paymentMethod || "pix"
    ).catch((e) => console.error("[UTMify] webhook paid error:", e))
  );

  waitUntil(
    sendMetaEvent({
      eventName: "Purchase", eventId: `${order.orderNumber}-purchase`,
      email: order.email, phone: addr?.phone || null,
      firstName: nameParts[0] || null, lastName: nameParts.slice(1).join(" ") || null,
      value: Number(order.total), currency: "BRL",
      contents: order.items.map((i) => ({ id: i.productId || "item", quantity: i.quantity })),
      orderId: order.orderNumber, fbc, fbp, externalId, pixelSource,
    }).catch((e) => console.error("[Meta CAPI] webhook error:", e))
  );
}

async function log(paymentId: string, action: string, result: string) {
  try {
    await prisma.webhookLog.create({ data: { source: activeGatewayName, paymentId, action, mpStatus: action, result } });
  } catch { /* não bloqueia */ }
}

// Acha o pedido (por id do pagamento no gateway, com fallback pro número do
// pedido quando o gateway manda) e confirma, disparando e-mail + CAPI + UTMify.
// Compartilhado entre o formato antigo (Flevo/Paradise, status já vem no body)
// e o novo (Mercado Pago, precisa buscar o status na API deles).
async function confirmPaidOrder(gatewayPaymentId: string, gatewayStatus: string, orderNumberHint?: string) {
  const order = await prisma.order.findFirst({
    where: {
      OR: [
        { mpPaymentId: gatewayPaymentId },
        ...(orderNumberHint ? [{ orderNumber: orderNumberHint }] : []),
      ],
    },
    include: { items: true },
  });

  if (!order) {
    await log(gatewayPaymentId, gatewayStatus, "pedido não encontrado");
    return { ok: false as const, notFound: true as const };
  }

  if (order.paymentStatus === "PAID") {
    await log(gatewayPaymentId, gatewayStatus, `já estava PAID: ${order.orderNumber}`);
    return { ok: true as const, alreadyPaid: true as const, orderNumber: order.orderNumber };
  }

  await prisma.order.update({
    where: { id: order.id },
    data: { paymentStatus: "PAID", status: "CONFIRMED", confirmedAt: new Date() },
  });
  await prisma.orderStatusHistory.create({
    data: { orderId: order.id, status: "CONFIRMED", note: `PIX aprovado via webhook ${activeGatewayName} (${gatewayPaymentId})` },
  });

  await log(gatewayPaymentId, gatewayStatus, `confirmado: ${order.orderNumber} R$${order.total}`);
  notifyOrderStatusChange(order, order.status, "CONFIRMED").catch((e) => console.error("[order-mail] webhook:", e));
  await firePostPaymentEvents(order);
  console.log(`[Webhook/${activeGatewayName}] confirmado:`, order.orderNumber);
  return { ok: true as const, confirmed: true as const, orderNumber: order.orderNumber };
}

// Mercado Pago manda só { type: "payment", data: { id } } (ou merchant_order,
// que a gente ignora) — tem que buscar o status real na API deles. O corpo vem
// assinado em x-signature; validar evita que alguém forje "aprovado" direto.
async function handleMercadopagoWebhook(req: NextRequest, body: Record<string, unknown>) {
  const data = body.data as { id?: string | number } | undefined;
  const paymentId = data?.id ? String(data.id) : "";
  const type = String(body.type || body.topic || "");

  if (type !== "payment" || !paymentId) {
    return NextResponse.json({ received: true, ignored: true, type });
  }

  const secret = process.env.MP_WEBHOOK_SECRET;
  if (secret) {
    try {
      WebhookSignatureValidator.validate({
        xSignature: req.headers.get("x-signature") || "",
        xRequestId: req.headers.get("x-request-id") || "",
        dataId: paymentId,
        secret,
      });
    } catch (e) {
      await log(paymentId, "signature", `assinatura inválida: ${String(e)}`);
      return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
    }
  }

  const status = await mercadopagoGetTransaction(paymentId);
  console.log(`[Webhook/mercadopago] id:`, paymentId, "| status:", status);
  await log(paymentId, status || "UNKNOWN", "received");

  if (status !== "APPROVED") {
    await log(paymentId, status || "UNKNOWN", `ignorado: status=${status}`);
    return NextResponse.json({ received: true, status });
  }

  try {
    const result = await confirmPaidOrder(paymentId, status);
    return NextResponse.json({ received: true, ...result });
  } catch (err) {
    await log(paymentId, status, `exceção: ${String(err)}`).catch(() => {});
    console.error(`[Webhook/mercadopago] Erro:`, err);
    return NextResponse.json({ received: true });
  }
}

export async function POST(req: NextRequest) {
  let rawBody = "";
  try { rawBody = await req.text(); }
  catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }

  let body: Record<string, unknown>;
  try { body = JSON.parse(rawBody) as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (activeGatewayName === "mercadopago") {
    return handleMercadopagoWebhook(req, body);
  }

  // Formato compartilhado por FlevoPay e Paradise: { transaction_id, external_id: orderNumber, status: "approved"|"pending"|"failed"|..., ... }
  const gatewayId     = String(body.transaction_id ?? "");
  const gatewayStatus = ((body.status as string) || "").toUpperCase();

  console.log(`[Webhook/${activeGatewayName}] id:`, gatewayId, "| status:", gatewayStatus);
  await log(gatewayId, gatewayStatus, "received");

  if (gatewayStatus !== "APPROVED") {
    await log(gatewayId, gatewayStatus, `ignorado: status=${gatewayStatus}`);
    return NextResponse.json({ received: true, status: gatewayStatus });
  }

  try {
    const result = await confirmPaidOrder(gatewayId, gatewayStatus, (body.external_id as string) || undefined);
    return NextResponse.json({ received: true, ...result });
  } catch (err) {
    await log(gatewayId, gatewayStatus, `exceção: ${String(err)}`).catch(() => {});
    console.error(`[Webhook/${activeGatewayName}] Erro:`, err);
    return NextResponse.json({ received: true });
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", webhook: activeGatewayName });
}
