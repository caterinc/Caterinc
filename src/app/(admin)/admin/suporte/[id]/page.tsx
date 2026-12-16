"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Send, Paperclip } from "lucide-react";

const GLASS: React.CSSProperties = {
  background: "rgba(22,19,46,0.9)",
  backdropFilter: "blur(20px)",
  WebkitBackdropFilter: "blur(20px)",
  border: "1px solid rgba(255,255,255,0.16)",
  boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
};

interface Message {
  id: string;
  sender: string;
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
}

interface ThreadDetail {
  id: string;
  orderNumber: string | null;
  email: string;
  name: string | null;
  status: string;
  messages: Message[];
}

export default function AdminSuporteThreadPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [thread, setThread] = useState<ThreadDetail | null>(null);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/admin/support/threads/${id}`);
      if (!r.ok) return;
      const d = (await r.json()) as ThreadDetail;
      setThread(d);
    } catch { /* ignora */ }
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [thread?.messages.length]);

  const sendReply = useCallback(async () => {
    const message = reply.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      const r = await fetch(`/api/admin/support/threads/${id}/reply`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }),
      });
      if (r.ok) { setReply(""); load(); }
    } finally {
      setSending(false);
    }
  }, [reply, sending, id, load]);

  if (!thread) {
    return (
      <div className="max-w-2xl">
        <div className="rounded-2xl p-12 text-center" style={GLASS}>
          <p className="text-sm" style={{ color: "#7b7fa3" }}>Carregando...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl flex flex-col" style={{ height: "calc(100vh - 140px)" }}>
      <div className="flex items-center gap-3 mb-4">
        <button onClick={() => router.push("/admin/suporte")} className="text-white/50 hover:text-white">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-lg font-black text-white">{thread.name || thread.email}</h1>
          <p className="text-xs" style={{ color: "#7b7fa3" }}>
            {thread.email}{thread.orderNumber ? ` · pedido ${thread.orderNumber}` : ""}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto rounded-2xl p-4 space-y-3" style={GLASS}>
        {thread.messages.length === 0 && (
          <p className="text-sm text-center" style={{ color: "#7b7fa3" }}>Nenhuma mensagem ainda.</p>
        )}
        {thread.messages.map((m) => (
          <div key={m.id} className={`flex ${m.sender === "ADMIN" ? "justify-end" : "justify-start"}`}>
            <div
              className="max-w-[80%] rounded-2xl px-4 py-2.5 text-sm"
              style={m.sender === "ADMIN"
                ? { background: "linear-gradient(135deg, #4c37e8, #6c52ff)", color: "#fff" }
                : { background: "rgba(255,255,255,0.08)", color: "#e5e5f0" }}
            >
              {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
              {m.attachmentUrl && (
                <a href={m.attachmentUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline text-xs mt-1 opacity-90">
                  <Paperclip className="w-3 h-3" /> Ver anexo
                </a>
              )}
              <p className="text-[10px] mt-1 opacity-60">
                {new Date(m.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
              </p>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="flex items-end gap-2 mt-3">
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendReply(); } }}
          placeholder="Escreva uma resposta..."
          rows={2}
          className="flex-1 rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/30 resize-none focus:outline-none"
          style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.16)" }}
        />
        <button
          onClick={sendReply}
          disabled={!reply.trim() || sending}
          className="flex items-center justify-center w-10 h-10 rounded-xl flex-shrink-0 disabled:opacity-40"
          style={{ background: "linear-gradient(135deg, #4c37e8, #6c52ff)" }}
        >
          <Send className="w-4 h-4 text-white" />
        </button>
      </div>
    </div>
  );
}
