// Endereço fixo do centro de distribuição — ponto de partida no mapa de rastreio.
export const WAREHOUSE_ADDRESS = "Quadra XI, Lote 12, Sala 10, Serra, ES, 29168-124, Brasil";

interface AddressFields {
  street?: string;
  number?: string;
  district?: string;
  city?: string;
  state?: string;
  zipCode?: string;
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
