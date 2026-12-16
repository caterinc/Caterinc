import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { saveUploadedFile, VALID_UPLOAD_EXTS, MAX_UPLOAD_SIZE } from "@/lib/upload";

export const dynamic = "force-dynamic";

const VALID_EXTS = VALID_UPLOAD_EXTS;
const MAX_SIZE = MAX_UPLOAD_SIZE;

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const orderId = formData.get("orderId");
  const file = formData.get("file");

  if (typeof orderId !== "string" || !orderId) {
    return NextResponse.json({ error: "Pedido inválido" }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Arquivo não enviado" }, { status: 400 });
  }

  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (!VALID_EXTS.includes(ext)) {
    return NextResponse.json({ error: "Formato inválido. Envie uma imagem ou PDF." }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "Arquivo muito grande (máx 10MB)" }, { status: 400 });
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return NextResponse.json({ error: "Pedido não encontrado" }, { status: 404 });
  if (order.paymentStatus === "PAID") {
    return NextResponse.json({ error: "Esse pedido já está confirmado como pago." }, { status: 409 });
  }

  const url = await saveUploadedFile(file, "comprovantes");

  await prisma.order.update({
    where: { id: order.id },
    data: { paymentProofUrl: url, paymentProofAt: new Date() },
  });
  await prisma.orderStatusHistory.create({
    data: { orderId: order.id, status: order.status, note: "Comprovante de pagamento anexado pelo cliente" },
  });

  return NextResponse.json({ success: true, url });
}
