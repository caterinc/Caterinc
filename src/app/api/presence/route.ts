import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getAttribution } from "@/lib/attribution";

export const dynamic = "force-dynamic";

// The VSL (forces-one.com) is a separate static site that reports into this
// same admin Live View / Sessões, so it needs cross-origin access here.
const ALLOWED_ORIGIN = "https://forces-one.com";

function corsHeaders(origin: string | null): HeadersInit {
  return origin === ALLOWED_ORIGIN ? { "Access-Control-Allow-Origin": ALLOWED_ORIGIN } : {};
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...corsHeaders(req.headers.get("origin")),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export async function POST(req: NextRequest) {
  const headers = corsHeaders(req.headers.get("origin"));
  try {
    const body = await req.json();
    const { sessionId, page, path, scrollPct, photoIndex, typing, source, returning: ret } = body as {
      sessionId?: string;
      page?: string;
      path?: string;
      scrollPct?: number;
      photoIndex?: number;
      typing?: Record<string, unknown>;
      source?: string;
      returning?: boolean;
    };
    // Chamada da própria loja (mesma origem): o cookie httpOnly _sid identifica
    // a sessão, e a origem (meta/direct) vem do que já foi gravado em
    // ClientAttribution — não precisa (nem pode) vir do corpo da requisição.
    // A VSL (forces-one.com) é cross-origin e não tem acesso a esse cookie,
    // então continua mandando sessionId/source no corpo, como antes.
    const cookieSid = req.cookies.get("_sid")?.value;
    const sid = cookieSid || sessionId;
    if (!sid || !page) return NextResponse.json({ ok: false }, { headers });

    const attribution = cookieSid ? await getAttribution(cookieSid) : null;
    const resolvedSource = attribution?.src || source || "direct";

    const typingJson = typing as Prisma.InputJsonValue | undefined;

    const presence = await prisma.presence.upsert({
      where: { sessionId: sid },
      update: {
        page,
        path: path ?? null,
        scrollPct: scrollPct ?? null,
        photoIndex: photoIndex ?? null,
        ...(typingJson !== undefined ? { typing: typingJson } : {}),
        source: resolvedSource,
        returning: ret ?? false,
      },
      create: {
        sessionId: sid,
        page,
        path: path ?? null,
        scrollPct: scrollPct ?? null,
        photoIndex: photoIndex ?? null,
        typing: typingJson ?? Prisma.JsonNull,
        source: resolvedSource,
        returning: ret ?? false,
      },
    });

    // Flag setada pelo admin pra expulsar essa sessão. Fica "armada" por uma
    // janela (em vez de ser consumida no primeiro ping) porque uma aba já
    // aberta antes do deploy roda JS antigo que ignora esse campo — só some
    // quando o navegador de fato buscar o código novo (próxima navegação/
    // reload dele). Expira sozinha depois da janela, pra não bloquear uma
    // volta dele bem mais tarde.
    const KICK_WINDOW_MS = 15 * 60 * 1000;
    if (presence.kickedAt && Date.now() - presence.kickedAt.getTime() < KICK_WINDOW_MS) {
      return NextResponse.json({ ok: true, kicked: true }, { headers });
    }

    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return NextResponse.json({ ok: false }, { headers });
  }
}
