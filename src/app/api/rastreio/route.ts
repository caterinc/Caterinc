import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { formatAddressForMap, geocodeAddress, computeAutoProgress } from "@/lib/delivery-map";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const numero = req.nextUrl.searchParams.get("numero")?.trim().toUpperCase();
  if (!numero) return NextResponse.json({ error: "Informe o número do pedido" }, { status: 400 });

  const order = await prisma.order.findFirst({
    where: { OR: [{ orderNumber: numero }, { trackingCode: numero }] },
    select: {
      orderNumber: true,
      trackingCode: true,
      status: true,
      createdAt: true,
      shippingAddress: true,
      deliveryProgress: true,
      deliveryProgressAuto: true,
      shippedAt: true,
      items: {
        select: { name: true, image: true, size: true, color: true, quantity: true },
      },
    },
  });

  if (!order) return NextResponse.json({ error: "Pedido não encontrado. Confira o código e tente novamente." }, { status: 404 });

  const addr = order.shippingAddress as Record<string, string>;
  const shipped = order.status === "SHIPPED" || order.status === "DELIVERED";
  const progress = order.deliveryProgressAuto ? computeAutoProgress(order.shippedAt) : order.deliveryProgress;

  // Sem envio ainda, não tem o que mostrar no mapa — poupa a chamada ao Nominatim.
  let dest: { lat: number; lng: number } | null = null;
  if (shipped) {
    const fullAddress = formatAddressForMap(addr);
    dest = fullAddress ? await geocodeAddress(fullAddress) : null;
    if (!dest && addr?.city) {
      // endereço completo (rua/número) raramente existe no OpenStreetMap fora de
      // capitais — cai pra cidade+estado, que geocodifica bem quase sempre.
      dest = await geocodeAddress(`${addr.city} - ${addr.state}, Brasil`);
    }
  }

  return NextResponse.json({
    orderNumber: order.orderNumber,
    trackingCode: order.trackingCode,
    status: order.status,
    shipped,
    createdAt: order.createdAt.toISOString(),
    firstName: addr?.name?.split(" ")[0] || "Cliente",
    city: addr?.city || "",
    state: addr?.state || "",
    deliveryProgress: progress,
    destLat: dest?.lat ?? null,
    destLng: dest?.lng ?? null,
    items: order.items,
  });
}
