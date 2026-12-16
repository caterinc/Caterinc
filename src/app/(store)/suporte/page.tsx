"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { LifeBuoy, Paperclip, Send, Loader2, CheckCircle2 } from "lucide-react";

interface Message {
  id: string;
  sender: string;
  body: string;
  attachmentUrl: string | null;
  createdAt: string;
}

export default function SuportePage() {
  return (
    <Suspense fallback={null}>
      <SuportePageInner />
    </Suspense>
  );
}

function SuportePageInner() {
  const searchParams = useSearchParams();
  const [orderNumber, setOrderNumber] = useState(searchParams.get("pedido") || "");
  const [email, setEmail] = useState(searchParams.get("email") || "");
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [found, setFound] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (silent = false) => {
    if (!orderNumber.trim() || !email.trim()) return;
    if (!silent) setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/support/thread?pedido=${encodeURIComponent(orderNumber.trim())}&email=${encodeURIComponent(email.trim())}`);
      const d = await r.json();
      if (!r.ok) {
        if (!silent) setError(d.error || "Pedido não encontrado");
        return;
      }
      setFound(true);
      setMessages(d.messages || []);
    } catch {
      if (!silent) setError("Erro ao buscar. Tente novamente.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [orderNumber, email]);

  // Veio por link do e-mail → busca sozinho.
  useEffect(() => {
    if (searchParams.get("pedido") && searchParams.get("email")) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Enquanto o chat está aberto, atualiza sozinho pra pegar resposta do suporte.
  useEffect(() => {
    if (!found) return;
    const t = setInterval(() => load(true), 8000);
    return () => clearInterval(t);
  }, [found, load]);

  const send = useCallback(async () => {
    if ((!body.trim() && !file) || sending) return;
    setSending(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("orderNumber", orderNumber.trim());
      fd.append("email", email.trim());
      fd.append("body", body.trim());
      if (file) fd.append("file", file);
      const r = await fetch("/api/support/message", { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Erro ao enviar");
      setBody("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setSent(true);
      setFound(true);
      load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar");
    } finally {
      setSending(false);
    }
  }, [body, file, sending, orderNumber, email, load]);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-cat-black text-white py-14 px-4">
        <div className="max-w-xl mx-auto text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-cat-yellow rounded-2xl mb-5">
            <LifeBuoy className="w-7 h-7 text-cat-black" />
          </div>
          <h1 className="text-3xl font-black mb-2">Suporte</h1>
          <p className="text-gray-400 text-sm">
            Pagou e não caiu? Fale com a gente e, se puder, anexe o comprovante.
          </p>
        </div>
      </div>

      <div className="max-w-xl mx-auto px-4 py-8 space-y-5">
        {!found && (
          <div className="bg-white rounded-2xl border p-5 space-y-3">
            <div>
              <label className="text-xs font-semibold text-gray-600">Número do pedido</label>
              <input
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                placeholder="Ex: CAT-1234567890-AB3D"
                className="w-full mt-1 px-3 py-2.5 rounded-xl border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cat-yellow"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">E-mail usado na compra</label>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seuemail@exemplo.com"
                type="email"
                className="w-full mt-1 px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-cat-yellow"
              />
            </div>
            <button
              onClick={() => load()}
              disabled={loading || !orderNumber.trim() || !email.trim()}
              className="w-full py-3 bg-cat-yellow text-cat-black font-black rounded-xl hover:bg-yellow-300 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 text-sm"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Abrir chat de suporte"}
            </button>
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-red-600 text-sm">
                {error}
              </div>
            )}
          </div>
        )}

        {found && (
          <>
            <p className="text-xs text-gray-500 text-center">
              Pedido <span className="font-semibold text-gray-700">{orderNumber}</span> · {email}
            </p>

            <div className="bg-white rounded-2xl border p-4 space-y-3 min-h-[160px]">
              {messages && messages.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-6">
                  Nenhuma mensagem ainda. Escreva abaixo pra começar.
                </p>
              )}
              {messages?.map((m) => (
                <div key={m.id} className={`flex ${m.sender === "ADMIN" ? "justify-start" : "justify-end"}`}>
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                      m.sender === "ADMIN" ? "bg-gray-100 text-gray-800" : "bg-cat-yellow text-cat-black"
                    }`}
                  >
                    {m.body && <p className="whitespace-pre-wrap">{m.body}</p>}
                    {m.attachmentUrl && (
                      <a href={m.attachmentUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline text-xs mt-1">
                        <Paperclip className="w-3 h-3" /> Ver anexo enviado
                      </a>
                    )}
                    <p className="text-[10px] mt-1 opacity-60">
                      {new Date(m.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {sent && (
              <div className="flex items-center gap-2 text-emerald-600 text-sm justify-center">
                <CheckCircle2 className="w-4 h-4" /> Mensagem enviada! Respondemos por aqui.
              </div>
            )}

            <div className="bg-white rounded-2xl border p-4 space-y-3">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Escreva sua mensagem (ex: já paguei, segue o comprovante)..."
                rows={3}
                className="w-full px-3 py-2.5 rounded-xl border text-sm resize-none focus:outline-none focus:ring-2 focus:ring-cat-yellow"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer hover:text-gray-700">
                  <Paperclip className="w-3.5 h-3.5" />
                  {file ? file.name : "Anexar comprovante (opcional)"}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <button
                  onClick={send}
                  disabled={sending || (!body.trim() && !file)}
                  className="px-4 py-2 bg-cat-yellow text-cat-black font-black rounded-xl hover:bg-yellow-300 disabled:opacity-50 transition-colors flex items-center gap-2 text-sm flex-shrink-0"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Enviar
                </button>
              </div>
              {error && <p className="text-red-600 text-xs">{error}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
