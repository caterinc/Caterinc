// Cliente manda mensagem pro suporte (ex: "paguei e não caiu, segue o
// comprovante"). Cria a thread do pedido se ainda não existir, sempre pelo
// par orderNumber+email (mesmo pedido = mesma thread, uso único por pedido).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, VALID_UPLOAD_EXTS, MAX_UPLOAD_SIZE } from "@/lib/upload";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const orderNumber = String(formData.get("orderNumber") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const body = String(formData.get("body") || "").trim().slice(0, 4000);
  const file = formData.get("file");

  if (!orderNumber || !email) {
    return NextResponse.json({ error: "Informe pedido e e-mail" }, { status: 400 });
  }
  if (!body && !(file instanceof File)) {
    return NextResponse.json({ error: "Escreva uma mensagem ou anexe um arquivo" }, { status: 400 });
  }

  const order = await prisma.order.findUnique({ where: { orderNumber } });
  if (!order || order.email.toLowerCase() !== email) {
    return NextResponse.json({ error: "Pedido não encontrado para esse e-mail" }, { status: 404 });
  }

  let attachmentUrl: string | null = null;
  if (file instanceof File) {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!VALID_UPLOAD_EXTS.includes(ext)) {
      return NextResponse.json({ error: "Formato inválido. Envie uma imagem ou PDF." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_SIZE) {
      return NextResponse.json({ error: "Arquivo muito grande (máx 10MB)" }, { status: 400 });
    }
    attachmentUrl = await saveUploadedFile(file, "suporte");
  }

  const addr = order.shippingAddress as Record<string, string> | null;

  const thread = await prisma.supportThread.upsert({
    where: { orderId: order.id },
    create: {
      orderId: order.id, orderNumber: order.orderNumber, email: order.email,
      name: addr?.name || null, status: "OPEN",
      messages: { create: [{ sender: "CUSTOMER", body, attachmentUrl }] },
    },
    update: {
      status: "OPEN", lastMessageAt: new Date(),
      messages: { create: [{ sender: "CUSTOMER", body, attachmentUrl }] },
    },
  });

  // Anexo de comprovante aqui também conta como comprovante de pagamento do
  // pedido, igual ao fluxo que já existe em /api/payments/proof.
  if (attachmentUrl && order.paymentStatus !== "PAID") {
    await prisma.order.update({
      where: { id: order.id },
      data: { paymentProofUrl: attachmentUrl, paymentProofAt: new Date() },
    }).catch(() => {});
  }

  return NextResponse.json({ success: true, threadId: thread.id });
}
