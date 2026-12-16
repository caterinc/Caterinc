// Busca (sem criar) a thread de suporte de um pedido, pra abrir o chat em
// /suporte sem precisar login — identifica pelo par orderNumber+email, mesmo
// nível de "segurança" já usado em /rastreio e no cupom por link.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const orderNumber = (req.nextUrl.searchParams.get("pedido") || "").trim();
  const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
  if (!orderNumber || !email) {
    return NextResponse.json({ error: "Informe pedido e e-mail" }, { status: 400 });
  }

  const order = await prisma.order.findUnique({ where: { orderNumber } });
  if (!order || order.email.toLowerCase() !== email) {
    return NextResponse.json({ error: "Pedido não encontrado para esse e-mail" }, { status: 404 });
  }

  const thread = await prisma.supportThread.findFirst({
    where: { orderId: order.id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });

  return NextResponse.json({
    orderNumber: order.orderNumber,
    messages: thread?.messages.map((m) => ({
      id: m.id, sender: m.sender, body: m.body, attachmentUrl: m.attachmentUrl, createdAt: m.createdAt,
    })) || [],
  });
}
