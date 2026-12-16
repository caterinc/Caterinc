import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const code = (req.nextUrl.searchParams.get("code") || "").trim().toUpperCase();
  if (!code) return NextResponse.json({ valid: false });

  const coupon = await prisma.coupon.findUnique({ where: { code } });
  if (!coupon || coupon.usedAt || (coupon.expiresAt && coupon.expiresAt < new Date())) {
    return NextResponse.json({ valid: false });
  }

  return NextResponse.json({ valid: true, percentOff: coupon.percentOff });
}
