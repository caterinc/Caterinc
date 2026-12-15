"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function getPage(pathname: string): string {
  if (pathname === "/" || pathname === "") return "home";
  if (pathname.startsWith("/produtos")) return "product";
  if (pathname.startsWith("/carrinho")) return "cart";
  if (pathname.startsWith("/checkout")) return "checkout";
  if (pathname.startsWith("/rastreio") || pathname.startsWith("/conta/pedidos")) return "tracking";
  return "other";
}

export function PresenceTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const returningRef = useRef<boolean>(false);
  const scrollPctRef = useRef<number | null>(null);
  const photoIndexRef = useRef<number | null>(null);
  const typingRef = useRef<Record<string, string> | null>(null);
  const capturedRef = useRef(false);

  // Captura atribuição (fbclid/utm/origem) uma vez por carregamento — tudo
  // grava direto no servidor, ligado ao cookie httpOnly _sid. Nada disso
  // fica em localStorage/cookie legível por JS.
  useEffect(() => {
    if (capturedRef.current) return;
    capturedRef.current = true;
    const sp = new URLSearchParams(window.location.search);
    fetch("/api/attribution", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fbclid: sp.get("fbclid") || undefined,
        fbp: sp.get("fbp") || undefined,
        utm_source: sp.get("utm_source") || undefined,
        utm_medium: sp.get("utm_medium") || undefined,
        utm_campaign: sp.get("utm_campaign") || undefined,
        utm_content: sp.get("utm_content") || undefined,
        utm_term: sp.get("utm_term") || undefined,
        sck: sp.get("sck") || undefined,
        px: sp.get("px") || undefined,
        src: sp.get("_s") === "1" ? "meta" : (sp.get("src") || undefined),
      }),
    })
      .then((r) => r.json())
      .then((d: { returning?: boolean }) => { returningRef.current = !!d.returning; })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get("__mirror") === "1") return;

    const page = getPage(pathname);
    scrollPctRef.current = null;
    photoIndexRef.current = null;
    typingRef.current = null;

    const ping = () => {
      fetch("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page,
          path: pathname,
          scrollPct: scrollPctRef.current,
          photoIndex: photoIndexRef.current,
          typing: typingRef.current ?? undefined,
          returning: returningRef.current,
        }),
      })
        .then((r) => r.json())
        .then((d: { kicked?: boolean }) => {
          // Admin pediu pra expulsar essa sessão. Não dá pra fechar a aba de
          // verdade (bloqueado pelo navegador) — o mais perto é sair do site.
          if (d?.kicked) window.location.href = "about:blank";
        })
        .catch(() => {});
    };

    // Baseline heartbeat — near real time
    ping();
    const interval = setInterval(ping, 2000);

    // Fire immediately (debounced) on scroll and photo swipes, for the live mirror
    let debounce: ReturnType<typeof setTimeout> | null = null;
    function onScroll() {
      const doc = document.documentElement;
      const scrollable = doc.scrollHeight - doc.clientHeight;
      scrollPctRef.current = scrollable > 0 ? Math.round((window.scrollY / scrollable) * 100) : 0;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(ping, 250);
    }
    function onGallery(e: Event) {
      const idx = (e as CustomEvent).detail?.index;
      if (typeof idx === "number") {
        photoIndexRef.current = idx;
        ping();
      }
    }
    function onTyping(e: Event) {
      typingRef.current = (e as CustomEvent).detail ?? null;
      ping();
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("cs:gallery", onGallery as EventListener);
    window.addEventListener("cs:typing", onTyping as EventListener);

    return () => {
      clearInterval(interval);
      if (debounce) clearTimeout(debounce);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("cs:gallery", onGallery as EventListener);
      window.removeEventListener("cs:typing", onTyping as EventListener);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return null;
}
