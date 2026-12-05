// Endereço fixo do centro de distribuição — ponto de partida no mapa de rastreio.
// Geocodificado uma única vez (Nominatim/OSM, 05/12/2026) a partir de "Serra, ES" —
// o endereço completo (Quadra/Lote/Sala) não bate com nada no OpenStreetMap, então
// fica no nível da cidade, suficiente pro mapa (não precisa de precisão de rua).
export const WAREHOUSE_ADDRESS = "Serra, ES, Brasil";
export const WAREHOUSE_LAT = -20.1369946;
export const WAREHOUSE_LNG = -40.3087740;

// Prazo padrão (dias) do pedido SHIPPED até 100% — frete padrão. Fretes melhores
// o admin ajusta manualmente (deliveryProgressAuto=false) na ficha do pedido.
export const AUTO_DELIVERY_DAYS = 15;

export function computeAutoProgress(shippedAt: Date | null): number {
  if (!shippedAt) return 0;
  const days = (Date.now() - shippedAt.getTime()) / 86_400_000;
  return Math.max(0, Math.min(100, Math.round((days / AUTO_DELIVERY_DAYS) * 100)));
}

interface AddressFields {
  street?: string;
  number?: string;
  district?: string;
  city?: string;
  state?: string;
  zipCode?: string;
}

// Geocodifica o endereço de entrega via Nominatim (OpenStreetMap) — grátis, sem
// chave. Roda só no servidor (precisa de um User-Agent identificável, política
// do Nominatim) e nunca derruba a página: qualquer falha vira null.
export async function geocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  if (!address) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "cat-store-tracking/1.0 (loja-caterpillar.com)" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{ lat: string; lon: string }>;
    if (!json.length) return null;
    return { lat: parseFloat(json[0].lat), lng: parseFloat(json[0].lon) };
  } catch {
    return null;
  }
}

export function formatAddressForMap(addr: AddressFields | null | undefined): string {
  if (!addr) return "";
  return [
    [addr.street, addr.number].filter(Boolean).join(", "),
    addr.district,
    [addr.city, addr.state].filter(Boolean).join(" - "),
    addr.zipCode,
    "Brasil",
  ].filter(Boolean).join(", ");
}
