import { NextRequest, NextResponse } from "next/server";
import { sendMetaEvent, type PixelSource } from "@/lib/meta-capi";
import { getAttribution } from "@/lib/attribution";
import { waitUntil } from "@vercel/functions";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || req.headers.get("x-real-ip")
    || null;
  const clientUserAgent = req.headers.get("user-agent") || null;

  let body: { value?: number } = {};
  try { body = await req.json(); } catch {}

  const sid = req.cookies.get("_sid")?.value || null;
  const attribution = sid ? await getAttribution(sid) : null;

  waitUntil(
    sendMetaEvent({
      eventName: "InitiateCheckout",
      eventId: `initiate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fbc: attribution?.fbc || null,
      fbp: attribution?.fbp || null,
      externalId: sid,
      pixelSource: (attribution?.pxsrc as PixelSource | undefined) || null,
      value: body.value,
      currency: "BRL",
      clientIp,
      clientUserAgent,
    }).catch((e) => console.error("[Meta CAPI] initiate error:", e))
  );

  return NextResponse.json({ ok: true });
}
