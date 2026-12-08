// Seletor do gateway de pagamento ativo. Os dois ficam sempre prontos no código
// (nenhum é removido ao trocar) — trocar é só mudar ACTIVE_GATEWAY aqui e dar
// deploy. Pedido explícito: "se eu falar volta pra Flevo, você volta na hora".
import { flevopayConfigured, flevopayCreatePix, flevopayGetTransaction } from "./flevopay";
import { paradiseConfigured, paradiseCreatePix, paradiseGetTransaction } from "./paradise";

// Paradise ainda não processa de verdade (ver aviso dado ao usuário em 08/12/2026:
// toda transação de teste voltou erro genérico do acquirer "TenantBank", mesmo com
// a chave válida — provável conta/loja ainda não ativada do lado da Paradise).
// Só trocar pra "paradise" depois de confirmar uma transação de teste bem-sucedida.
const ACTIVE_GATEWAY: "flevopay" | "paradise" = "flevopay";

export const activeGatewayName = ACTIVE_GATEWAY;

export function gatewayConfigured(): boolean {
  return ACTIVE_GATEWAY === "paradise" ? paradiseConfigured() : flevopayConfigured();
}

export function gatewayCreatePix(params: Parameters<typeof flevopayCreatePix>[0]) {
  return ACTIVE_GATEWAY === "paradise" ? paradiseCreatePix(params) : flevopayCreatePix(params);
}

export function gatewayGetTransaction(id: string) {
  return ACTIVE_GATEWAY === "paradise" ? paradiseGetTransaction(id) : flevopayGetTransaction(id);
}
