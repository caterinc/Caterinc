import { NextResponse } from "next/server";
import { getOrCreateSid, getCheckoutForm, setCheckoutForm } from "@/lib/attribution";

export const dynamic = "force-dynamic";

// Dados pessoais/endereço/forma de pagamento do checkout em andamento —
// ligado ao cookie httpOnly _sid, não a sessionStorage (ver cart-context.tsx
// pro mesmo raciocínio aplicado ao carrinho).
export async function GET() {
  const sid = getOrCreateSid();
  const data = await getCheckoutForm(sid);
  return NextResponse.json({ data: data || null });
}

export async function POST(req: Request) {
  const sid = getOrCreateSid();
  const data = await req.json().catch(() => null);
  await setCheckoutForm(sid, data || null);
  return NextResponse.json({ ok: true });
}
