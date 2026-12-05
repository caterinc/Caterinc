// Motor de envio de e-mail — mesmo padrão usado no app de membros (Gmail SMTP,
// sem fila, sem custo). Resend funciona também, basta configurar as env vars.
import nodemailer from "nodemailer";

type MailMode = "resend" | "smtp" | "dev" | "off";

function mailMode(): MailMode {
  if (process.env.RESEND_API_KEY && process.env.MAIL_FROM) return "resend";
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  if (process.env.NODE_ENV !== "production") return "dev";
  return "off";
}

let cachedTransport: ReturnType<typeof nodemailer.createTransport> | null = null;

function smtpTransport() {
  if (cachedTransport) return cachedTransport;
  cachedTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== "false",
    auth: {
      user: process.env.SMTP_USER,
      pass: (process.env.SMTP_PASS || "").replace(/\s+/g, ""), // Gmail mostra a senha de app com espaços
    },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  });
  return cachedTransport;
}

export interface SendMailParams {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendMailResult {
  ok: boolean;
  error?: string;
}

export async function sendMail(params: SendMailParams): Promise<SendMailResult> {
  const mode = mailMode();

  if (mode === "dev") {
    console.log("[e-mail de desenvolvimento]", { to: params.to, subject: params.subject, text: params.text });
    return { ok: true };
  }

  if (mode === "off") {
    return { ok: false, error: "E-mail não configurado" };
  }

  try {
    if (mode === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.MAIL_FROM,
          to: params.to,
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        return { ok: false, error: `Resend ${res.status}: ${body}` };
      }
      return { ok: true };
    }

    // smtp
    await smtpTransport().sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `SMTP: ${String(err instanceof Error ? err.message : err)}` };
  }
}
