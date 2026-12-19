// Seletor do gateway de pagamento ativo. Todos ficam sempre prontos no código
// (nenhum é removido ao trocar) — trocar é só mudar ACTIVE_GATEWAY aqui e dar
// deploy. Pedido explícito: "se eu falar volta pra Flevo, você volta na hora".
import { flevopayConfigured, flevopayCreatePix, flevopayGetTransaction } from "./flevopay";
import { paradiseConfigured, paradiseCreatePix, paradiseGetTransaction } from "./paradise";
import { mercadopagoConfigured, mercadopagoCreatePix, mercadopagoGetTransaction } from "./mercadopago";
import { prisma } from "./prisma";

const ACTIVE_GATEWAY: "flevopay" | "paradise" | "mercadopago" = "mercadopago";

export const activeGatewayName = ACTIVE_GATEWAY;

function gatewayLabel(): string {
  if (ACTIVE_GATEWAY === "paradise") return "Paradise";
  if (ACTIVE_GATEWAY === "mercadopago") return "Mercado Pago";
  return "FlevoPay";
}

export const activeGatewayLabel = gatewayLabel();

// Chave onde fica o último "Beneficiário do pagamento" visto (o nome por trás
// do CNPJ que recebe o PIX) de cada gateway — só vem de verdade na resposta da
// API ao gerar um PIX, então é cacheado aqui pra aparecer no dashboard sem
// precisar gerar um PIX novo toda vez.
const MERCHANT_NAME_KEY = `merchantName_${ACTIVE_GATEWAY}`;

export async function getCachedMerchantName(): Promise<string | null> {
  const row = await prisma.siteSetting.findUnique({ where: { key: MERCHANT_NAME_KEY } }).catch(() => null);
  return row?.value || null;
}

export function gatewayConfigured(): boolean {
  if (ACTIVE_GATEWAY === "paradise") return paradiseConfigured();
  if (ACTIVE_GATEWAY === "mercadopago") return mercadopagoConfigured();
  return flevopayConfigured();
}

export async function gatewayCreatePix(params: Parameters<typeof flevopayCreatePix>[0]) {
  const result = ACTIVE_GATEWAY === "paradise"
    ? await paradiseCreatePix(params)
    : ACTIVE_GATEWAY === "mercadopago"
    ? await mercadopagoCreatePix(params)
    : await flevopayCreatePix(params);
  if (result.merchantName) {
    prisma.siteSetting.upsert({
      where: { key: MERCHANT_NAME_KEY },
      update: { value: result.merchantName },
      create: { key: MERCHANT_NAME_KEY, value: result.merchantName },
    }).catch(() => {});
  }
  return result;
}

export function gatewayGetTransaction(id: string) {
  if (ACTIVE_GATEWAY === "paradise") return paradiseGetTransaction(id);
  if (ACTIVE_GATEWAY === "mercadopago") return mercadopagoGetTransaction(id);
  return flevopayGetTransaction(id);
}
