import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role?: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }

  const thread = await prisma.supportThread.findUnique({
    where: { id: params.id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!thread) return NextResponse.json({ error: "Thread não encontrada" }, { status: 404 });

  await prisma.supportMessage.updateMany({
    where: { threadId: thread.id, sender: "CUSTOMER", readByAdmin: false },
    data: { readByAdmin: true },
  });

  return NextResponse.json({
    id: thread.id,
    orderNumber: thread.orderNumber,
    email: thread.email,
    name: thread.name,
    status: thread.status,
    messages: thread.messages.map((m) => ({
      id: m.id, sender: m.sender, body: m.body, attachmentUrl: m.attachmentUrl, createdAt: m.createdAt,
    })),
  });
}
