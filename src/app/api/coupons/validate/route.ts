import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const code = (req.nextUrl.searchParams.get("code") || "").trim().toUpperCase();
  const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
  if (!code) return NextResponse.json({ valid: false });

  const coupon = await prisma.coupon.findUnique({
    where: { code },
    include: { order: { select: { email: true } } },
  });
  if (!coupon || coupon.usedAt || (coupon.expiresAt && coupon.expiresAt < new Date())) {
    return NextResponse.json({ valid: false });
  }
  // Cupom é pessoal: só é confirmado como válido se o e-mail digitado bater
  // com o do pedido pendente que gerou o cupom. Sem e-mail ainda (etapa
  // anterior do checkout) não dá pra confirmar, então não marca inválido.
  if (email && coupon.order?.email && coupon.order.email.toLowerCase() !== email) {
    return NextResponse.json({ valid: false, reason: "email" });
  }

  return NextResponse.json({ valid: true, percentOff: coupon.percentOff });
}
