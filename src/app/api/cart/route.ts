import { NextResponse } from "next/server";
import { getOrCreateSid, getCart, setCart } from "@/lib/attribution";

export const dynamic = "force-dynamic";

// Carrinho mora no servidor, ligado ao cookie httpOnly _sid — antes ficava
// em localStorage, legível por qualquer script na página.
export async function GET() {
  const sid = getOrCreateSid();
  const items = await getCart(sid);
  return NextResponse.json({ items: items || [] });
}

export async function POST(req: Request) {
  const sid = getOrCreateSid();
  const { items } = await req.json() as { items?: unknown[] };
  await setCart(sid, items || []);
  return NextResponse.json({ ok: true });
}
