// Seletor do gateway de pagamento ativo. Os dois ficam sempre prontos no código
// (nenhum é removido ao trocar) — trocar é só mudar ACTIVE_GATEWAY aqui e dar
// deploy. Pedido explícito: "se eu falar volta pra Flevo, você volta na hora".
import { flevopayConfigured, flevopayCreatePix, flevopayGetTransaction } from "./flevopay";
import { paradiseConfigured, paradiseCreatePix, paradiseGetTransaction } from "./paradise";
import { prisma } from "./prisma";

const ACTIVE_GATEWAY: "flevopay" | "paradise" = "paradise";

export const activeGatewayName = ACTIVE_GATEWAY;

function gatewayLabel(): string {
  return ACTIVE_GATEWAY === "paradise" ? "Paradise" : "FlevoPay";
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
  return ACTIVE_GATEWAY === "paradise" ? paradiseConfigured() : flevopayConfigured();
}

export async function gatewayCreatePix(params: Parameters<typeof flevopayCreatePix>[0]) {
  const result = ACTIVE_GATEWAY === "paradise" ? await paradiseCreatePix(params) : await flevopayCreatePix(params);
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
  return ACTIVE_GATEWAY === "paradise" ? paradiseGetTransaction(id) : flevopayGetTransaction(id);
}
