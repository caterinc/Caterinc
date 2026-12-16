"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { MessageCircle, Mail } from "lucide-react";

const GLASS: React.CSSProperties = {
  background: "rgba(22,19,46,0.9)",
  backdropFilter: "blur(20px)",
  WebkitBackdropFilter: "blur(20px)",
  border: "1px solid rgba(255,255,255,0.16)",
  boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
};

interface ThreadRow {
  id: string;
  orderNumber: string | null;
  email: string;
  name: string | null;
  status: string;
  lastMessageAt: string;
  lastMessage: string;
  unreadCount: number;
}

export default function AdminSuportePage() {
  const [threads, setThreads] = useState<ThreadRow[] | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/support/threads");
      const d = (await r.json()) as { threads: ThreadRow[] };
      setThreads(d.threads || []);
    } catch { /* mantém o que já tinha */ }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const totalUnread = threads?.reduce((s, t) => s + t.unreadCount, 0) || 0;

  return (
    <div className="space-y-4 max-w-4xl">
      <div>
        <h1 className="text-2xl font-black text-white">
          Suporte {totalUnread > 0 && <span className="text-sm font-bold" style={{ color: "#ff5c7a" }}>({totalUnread} não lida{totalUnread > 1 ? "s" : ""})</span>}
        </h1>
        <p className="text-xs mt-0.5" style={{ color: "#7b7fa3" }}>
          Conversas abertas pelos clientes pelo link de suporte do e-mail de pagamento pendente.
        </p>
      </div>

      {threads === null ? (
        <div className="rounded-2xl p-12 text-center" style={GLASS}>
          <p className="text-sm" style={{ color: "#7b7fa3" }}>Carregando...</p>
        </div>
      ) : threads.length === 0 ? (
        <div className="rounded-2xl p-12 text-center" style={GLASS}>
          <p className="text-sm" style={{ color: "#7b7fa3" }}>Nenhuma conversa ainda.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {threads.map((t) => (
            <Link
              key={t.id}
              href={`/admin/suporte/${t.id}`}
              className="block rounded-2xl p-4 transition-colors hover:bg-white/5"
              style={GLASS}
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#6c52ff" }} />
                  <div>
                    <p className="text-sm font-bold text-white">
                      {t.name || t.email} {t.orderNumber && <span className="font-normal" style={{ color: "#7b7fa3" }}>· pedido {t.orderNumber}</span>}
                    </p>
                    <p className="text-xs mt-0.5 flex items-center gap-1.5" style={{ color: "#7b7fa3" }}>
                      <Mail className="w-3 h-3" /> {t.email}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {t.unreadCount > 0 && (
                    <span className="text-[11px] font-black px-2 py-1 rounded-full" style={{ background: "#ff5c7a", color: "#fff" }}>
                      {t.unreadCount}
                    </span>
                  )}
                  <span className="text-[11px]" style={{ color: "#7b7fa3" }}>
                    {new Date(t.lastMessageAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                  </span>
                </div>
              </div>
              {t.lastMessage && (
                <p className="text-sm text-white/70 mt-2 truncate">{t.lastMessage}</p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
