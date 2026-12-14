import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";

const SID_COOKIE = "_sid";
const MAX_AGE = 60 * 60 * 24 * 365;

// Lê (ou cria) o id de sessão anônimo. httpOnly: o JS da página nunca
// consegue ler esse cookie, só o servidor — é por isso que a atribuição
// real (fbc/fbp/utm/carrinho) pode morar só no banco, nunca no navegador.
export function getOrCreateSid(): string {
  const store = cookies();
  const existing = store.get(SID_COOKIE)?.value;
  if (existing) return existing;
  const sid = randomUUID();
  store.set(SID_COOKIE, sid, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
  return sid;
}

export function getSid(): string | null {
  return cookies().get(SID_COOKIE)?.value || null;
}

export interface AttributionInput {
  fbclid?: string | null;
  fbp?: string | null;
  src?: string | null;
  sck?: string | null;
  px?: string | null;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
}

// Mesmo comportamento do script antigo: se o parâmetro vier na URL, grava
// (sobrescreve); senão mantém o que já tinha. Retorna se essa sessão já
// existia antes (== "visitante recorrente").
export async function captureAttribution(sid: string, input: AttributionInput): Promise<{ returning: boolean }> {
  const existing = await prisma.clientAttribution.findUnique({ where: { sessionId: sid } });

  const data: Record<string, string> = {};
  if (input.fbclid) data.fbc = `fb.1.${Date.now()}.${input.fbclid}`;
  if (input.fbp) data.fbp = input.fbp;
  if (input.src) data.src = input.src;
  if (input.sck) data.sck = input.sck;
  if (input.px) data.pxsrc = input.px;
  if (input.utm_source) data.utmSource = input.utm_source;
  if (input.utm_medium) data.utmMedium = input.utm_medium;
  if (input.utm_campaign) data.utmCampaign = input.utm_campaign;
  if (input.utm_content) data.utmContent = input.utm_content;
  if (input.utm_term) data.utmTerm = input.utm_term;

  if (Object.keys(data).length > 0 || !existing) {
    await prisma.clientAttribution.upsert({
      where: { sessionId: sid },
      create: { sessionId: sid, ...data },
      update: data,
    });
  }

  return { returning: !!existing };
}

export async function getAttribution(sid: string | null) {
  if (!sid) return null;
  return prisma.clientAttribution.findUnique({ where: { sessionId: sid } });
}

export async function setLastTrackingCode(sid: string, code: string | null) {
  await prisma.clientAttribution.upsert({
    where: { sessionId: sid },
    create: { sessionId: sid, lastTrackingCode: code },
    update: { lastTrackingCode: code },
  });
}

// Carrinho: mesmo formato (array de CartItem) que antes ficava em
// localStorage, só que gravado no servidor ligado ao _sid.
export async function getCart<T>(sid: string): Promise<T[] | null> {
  const row = await prisma.clientAttribution.findUnique({ where: { sessionId: sid } });
  if (!row?.cartJson) return null;
  try { return JSON.parse(row.cartJson) as T[]; } catch { return null; }
}

export async function setCart<T>(sid: string, items: T[]): Promise<void> {
  const cartJson = JSON.stringify(items);
  await prisma.clientAttribution.upsert({
    where: { sessionId: sid },
    create: { sessionId: sid, cartJson },
    update: { cartJson },
  });
}

// Formulário do checkout (dados pessoais, endereço, forma de pagamento):
// mesmo raciocínio do carrinho — antes ficava só em sessionStorage, que
// alguns navegadores embutidos de app (Instagram/Facebook) não garantem
// que sobrevive entre uma etapa e outra do checkout. Gravado ligado ao
// _sid pelo mesmo motivo que o carrinho foi pra cá.
export async function getCheckoutForm<T>(sid: string): Promise<T | null> {
  const row = await prisma.clientAttribution.findUnique({ where: { sessionId: sid } });
  if (!row?.checkoutFormJson) return null;
  try { return JSON.parse(row.checkoutFormJson) as T; } catch { return null; }
}

export async function setCheckoutForm<T>(sid: string, data: T): Promise<void> {
  const checkoutFormJson = JSON.stringify(data);
  await prisma.clientAttribution.upsert({
    where: { sessionId: sid },
    create: { sessionId: sid, checkoutFormJson },
    update: { checkoutFormJson },
  });
}
