// E-mails automáticos do ciclo do pedido: confirmado → em preparação → enviado.
// Mesma ideia do app de membros: uma função só (sendMail), nunca lança erro,
// cada chamada decide se manda com base na transição de status (sem fila).
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mailer";
import type { OrderStatus } from "@prisma/client";

const SITE_URL = (process.env.NEXTAUTH_URL || "https://loja-caterpillar.com").replace(/\/$/, "");

// Nome fixo nos e-mails — não usa o "storeName" das configurações de propósito.
const STORE_NAME = "Cat";

let cachedFaviconUrl: string | null | undefined;

async function getFaviconUrl(): Promise<string | null> {
  if (cachedFaviconUrl !== undefined) return cachedFaviconUrl;
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: "favicon" } });
    const raw = row ? (() => { try { return JSON.parse(row.value); } catch { return row.value; } })() : null;
    cachedFaviconUrl = (typeof raw === "string" && /^https?:\/\//.test(raw)) ? raw : null;
  } catch {
    cachedFaviconUrl = null;
  }
  return cachedFaviconUrl;
}

function wrapHtml(storeName: string, faviconUrl: string | null, title: string, bodyHtml: string, cta?: { label: string; href: string }) {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0;">
    <tr><td align="center">
      <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;">
        <tr><td style="background:#111111;padding:16px 28px;">
          <table cellpadding="0" cellspacing="0"><tr>
            ${faviconUrl ? `<td style="padding-right:10px;"><img src="${faviconUrl}" width="32" height="32" style="display:block;border-radius:50%;background:#ffffff;object-fit:contain;" alt="" /></td>` : ""}
            <td><span style="color:#FFCD11;font-weight:900;font-size:18px;letter-spacing:0.5px;">${storeName}</span></td>
          </tr></table>
        </td></tr>
        <tr><td style="padding:28px;">
          <h1 style="font-size:20px;margin:0 0 12px;color:#111111;">${title}</h1>
          <div style="font-size:14px;line-height:1.6;color:#444444;">${bodyHtml}</div>
          ${cta ? `<div style="margin-top:24px;"><a href="${cta.href}" style="display:inline-block;background:#FFCD11;color:#111111;font-weight:900;font-size:14px;padding:12px 24px;border-radius:10px;text-decoration:none;">${cta.label}</a></div>` : ""}
        </td></tr>
        <tr><td style="padding:16px 28px;background:#fafafa;font-size:11px;color:#999999;">
          Este é um e-mail automático sobre o seu pedido na ${storeName}.
        </td></tr>
      </table>
    </td></tr>
  </table>
  </body></html>`;
}

interface OrderForMail {
  orderNumber: string;
  email: string;
  shippingAddress: unknown;
  trackingCode?: string | null;
}

function firstNameOf(order: OrderForMail): string {
  const addr = order.shippingAddress as Record<string, string> | null;
  return (addr?.name || "Cliente").split(" ")[0] || "Cliente";
}

async function sendConfirmed(order: OrderForMail) {
  const faviconUrl = await getFaviconUrl();
  const name = firstNameOf(order);
  const trackUrl = `${SITE_URL}/rastreio?numero=${encodeURIComponent(order.orderNumber)}`;
  const subject = `Pedido ${order.orderNumber} confirmado — ${STORE_NAME}`;
  const text = `Oi, ${name}! Seu pedido ${order.orderNumber} foi confirmado e já está sendo preparado. Você vai receber novos e-mails conforme ele avançar, e o código de rastreio assim que for enviado. Acompanhe em: ${trackUrl}`;
  const html = wrapHtml(STORE_NAME, faviconUrl, `Pedido confirmado, ${name}! 🎉`, `
    <p>Recebemos o pagamento do seu pedido <b>${order.orderNumber}</b> e ele já está sendo preparado.</p>
    <p>Você vai receber um novo e-mail quando o pedido entrar em preparação, e outro com o <b>código de rastreio</b> assim que ele for enviado.</p>
  `, { label: "Acompanhar meu pedido", href: trackUrl });
  return sendMail({ to: order.email, subject, text, html });
}

async function sendPreparing(order: OrderForMail) {
  const faviconUrl = await getFaviconUrl();
  const name = firstNameOf(order);
  const trackUrl = `${SITE_URL}/rastreio?numero=${encodeURIComponent(order.orderNumber)}`;
  const subject = `Pedido ${order.orderNumber} em preparação — ${STORE_NAME}`;
  const text = `Oi, ${name}! Seu pedido ${order.orderNumber} está em preparação. O código de rastreio será enviado por e-mail assim que o pedido for enviado. Acompanhe em: ${trackUrl}`;
  const html = wrapHtml(STORE_NAME, faviconUrl, `Seu pedido está sendo preparado`, `
    <p>Seu pedido <b>${order.orderNumber}</b> entrou em preparação na nossa equipe.</p>
    <p>O <b>código de rastreio será enviado para este e-mail assim que o pedido for enviado</b> para entrega.</p>
  `, { label: "Acompanhar meu pedido", href: trackUrl });
  return sendMail({ to: order.email, subject, text, html });
}

async function sendShipped(order: OrderForMail) {
  const faviconUrl = await getFaviconUrl();
  const name = firstNameOf(order);
  const code = order.trackingCode || "";
  const trackUrl = `${SITE_URL}/rastreio?numero=${encodeURIComponent(code || order.orderNumber)}`;
  const subject = `Pedido ${order.orderNumber} enviado — código de rastreio — ${STORE_NAME}`;
  const text = `Oi, ${name}! Seu pedido ${order.orderNumber} foi enviado. Código de rastreio: ${code}. Acompanhe em: ${trackUrl}`;
  const html = wrapHtml(STORE_NAME, faviconUrl, `Pedido enviado! 📦`, `
    <p>Seu pedido <b>${order.orderNumber}</b> foi enviado e está a caminho.</p>
    <p style="margin:18px 0;padding:14px;background:#fafafa;border-radius:10px;text-align:center;">
      <span style="display:block;font-size:11px;color:#999;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Código de rastreio</span>
      <span style="font-size:20px;font-weight:900;letter-spacing:2px;color:#111;">${code}</span>
    </p>
  `, { label: "Rastrear meu pedido", href: trackUrl });
  return sendMail({ to: order.email, subject, text, html });
}

async function logResult(orderNumber: string, action: string, result: { ok: boolean; error?: string }) {
  try {
    await prisma.webhookLog.create({
      data: {
        source: "order-mail",
        paymentId: orderNumber,
        action,
        result: result.ok ? "ok" : `erro: ${result.error}`,
      },
    });
  } catch { /* não bloqueia */ }
}

/**
 * Chamar sempre que o status do pedido mudar. Decide por si só se há e-mail
 * para aquela transição e nunca lança erro (mesma garantia do sendMail).
 */
export async function notifyOrderStatusChange(
  order: OrderForMail,
  previousStatus: OrderStatus,
  newStatus: OrderStatus
): Promise<void> {
  if (previousStatus === newStatus) return;

  try {
    if (newStatus === "CONFIRMED") {
      const r = await sendConfirmed(order);
      await logResult(order.orderNumber, "CONFIRMED", r);
    } else if (newStatus === "PROCESSING") {
      const r = await sendPreparing(order);
      await logResult(order.orderNumber, "PROCESSING", r);
    } else if (newStatus === "SHIPPED") {
      if (!order.trackingCode) {
        console.warn(`[order-mail] ${order.orderNumber} foi para SHIPPED sem código de rastreio — e-mail não enviado`);
        return;
      }
      const r = await sendShipped(order);
      await logResult(order.orderNumber, "SHIPPED", r);
    }
  } catch (err) {
    console.error(`[order-mail] erro ao notificar ${order.orderNumber}:`, err);
  }
}
