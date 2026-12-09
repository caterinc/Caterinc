import { NextRequest, NextResponse } from "next/server";
import { sendMetaEvent, type PixelSource } from "@/lib/meta-capi";
import { getAttribution } from "@/lib/attribution";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as {
      value?: number; currency?: string;
      contentId?: string; contentName?: string;
    };

    const sid = req.cookies.get("_sid")?.value || null;
    const attribution = sid ? await getAttribution(sid) : null;

    await sendMetaEvent({
      eventName: "AddToCart",
      eventId: `atc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fbc: attribution?.fbc || null,
      fbp: attribution?.fbp || null,
      externalId: sid,
      pixelSource: (attribution?.pxsrc as PixelSource | undefined) || null,
      value: body.value,
      currency: body.currency || "BRL",
      contents: body.contentId ? [{ id: body.contentId, quantity: 1 }] : undefined,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[Meta CAPI] add-to-cart error:", e);
    return NextResponse.json({ ok: false });
  }
}
