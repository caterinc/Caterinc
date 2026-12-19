// Mercado Pago (CNPJ) — reconectado em 18/12/2026 depois da Paradise começar a
// recusar tudo pela adquirente (TenantBank). Token real já estava no .env.local
// (MP_ACCESS_TOKEN), testado e confirmado: conta zenyxintermediacoes@gmail.com, CNPJ.
import { MercadoPagoConfig, Payment } from "mercadopago";

const WEBHOOK_URL = "https://loja-caterpillar.com/api/payments/webhook";

function accessToken(): string {
  return process.env.MP_ACCESS_TOKEN || "";
}

export function mercadopagoConfigured(): boolean {
  return !!process.env.MP_ACCESS_TOKEN;
}

function paymentClient(): Payment {
  return new Payment(new MercadoPagoConfig({ accessToken: accessToken() }));
}

// Mesmo truque usado em flevopay.ts/paradise.ts: o PIX Copia-e-Cola é um BR Code
// EMV padrão, campo 59 = nome do beneficiário, igual nos três gateways.
function extractPixMerchantName(emv: string): string {
  let i = 0;
  while (i + 4 <= emv.length) {
    const id = emv.slice(i, i + 2);
    const len = parseInt(emv.slice(i + 2, i + 4), 10);
    if (isNaN(len)) break;
    if (id === "59") return emv.slice(i + 4, i + 4 + len).trim();
    i += 4 + len;
  }
  return "";
}

export interface MercadopagoPixData {
  id: string;
  status: string;
  pixPayload: string;
  merchantName: string;
}

export async function mercadopagoCreatePix(params: {
  amount: number; // em reais (ex: 123.45)
  orderNumber: string;
  name: string;
  email: string;
  cpf: string;
  phone: string;
  itemName: string;
  utmData?: Record<string, string> | null;
}): Promise<MercadopagoPixData> {
  const parts = params.name.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] || "Cliente";
  const lastName = parts.slice(1).join(" ") || firstName;

  const result = await paymentClient().create({
    body: {
      transaction_amount: Math.round(params.amount * 100) / 100,
      payment_method_id: "pix",
      description: params.itemName,
      external_reference: params.orderNumber,
      notification_url: WEBHOOK_URL,
      payer: {
        email: params.email,
        first_name: firstName,
        last_name: lastName,
        identification: { type: "CPF", number: params.cpf.replace(/\D/g, "") },
      },
    },
  });

  const qrCode = result.point_of_interaction?.transaction_data?.qr_code;
  if (!qrCode) throw new Error(`Mercado Pago: sem qr_code na resposta (${JSON.stringify(result)})`);
  if (!result.id) throw new Error("Mercado Pago: sem id na resposta");

  return {
    id: String(result.id),
    status: "PENDING",
    pixPayload: qrCode,
    merchantName: extractPixMerchantName(qrCode),
  };
}

export async function mercadopagoGetTransaction(id: string): Promise<string | null> {
  try {
    const result = await paymentClient().get({ id });
    if (!result.status) return null;
    return result.status === "approved" ? "APPROVED" : result.status.toUpperCase();
  } catch {
    return null;
  }
}
