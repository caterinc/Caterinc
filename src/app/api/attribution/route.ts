import { NextRequest, NextResponse } from "next/server";
import { getOrCreateSid, captureAttribution, getAttribution, setLastTrackingCode, type AttributionInput } from "@/lib/attribution";

export const dynamic = "force-dynamic";

// Chamado uma vez por carregamento de página (ver PresenceTracker) com os
// query params crus da URL (fbclid, utm_*, src, sck, px) — o servidor grava
// isso ligado ao cookie httpOnly _sid, nunca em storage do navegador.
export async function POST(req: NextRequest) {
  const sid = getOrCreateSid();
  let body: AttributionInput = {};
  try { body = await req.json(); } catch {}

  const { returning } = await captureAttribution(sid, body);
  return NextResponse.json({ ok: true, returning });
}

// Último código de rastreio buscado por este navegador (pra reabrir
// automático em /rastreio) — antes ficava em localStorage.
export async function GET() {
  const sid = getOrCreateSid();
  const attribution = await getAttribution(sid);
  return NextResponse.json({ lastTrackingCode: attribution?.lastTrackingCode || null });
}

export async function PUT(req: NextRequest) {
  const sid = getOrCreateSid();
  const { code } = await req.json() as { code?: string | null };
  await setLastTrackingCode(sid, code || null);
  return NextResponse.json({ ok: true });
}
