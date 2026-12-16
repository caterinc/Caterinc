import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session || (session.user as { role?: string }).role !== "ADMIN") {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }

  const threads = await prisma.supportThread.findMany({
    orderBy: { lastMessageAt: "desc" },
    include: {
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
      _count: { select: { messages: { where: { sender: "CUSTOMER", readByAdmin: false } } } },
    },
  });

  return NextResponse.json({
    threads: threads.map((t) => ({
      id: t.id,
      orderNumber: t.orderNumber,
      email: t.email,
      name: t.name,
      status: t.status,
      lastMessageAt: t.lastMessageAt,
      lastMessage: t.messages[0]?.body || (t.messages[0]?.attachmentUrl ? "📎 Anexo" : ""),
      unreadCount: t._count.messages,
    })),
  });
}
