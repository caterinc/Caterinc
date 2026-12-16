import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role?: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }

  let body: { message?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Payload inválido" }, { status: 400 }); }

  const message = (body.message || "").trim().slice(0, 4000);
  if (!message) return NextResponse.json({ error: "Mensagem vazia" }, { status: 400 });

  const thread = await prisma.supportThread.findUnique({ where: { id: params.id } });
  if (!thread) return NextResponse.json({ error: "Thread não encontrada" }, { status: 404 });

  await prisma.supportMessage.create({
    data: { threadId: thread.id, sender: "ADMIN", body: message, readByAdmin: true },
  });
  await prisma.supportThread.update({
    where: { id: thread.id },
    data: { lastMessageAt: new Date() },
  });

  return NextResponse.json({ success: true });
}
