"use client";
import { useEffect } from "react";

// fbc/fbp/externalId/pixelSource não viajam mais daqui — o servidor lê tudo
// isso do cookie httpOnly _sid (ver /api/track e src/lib/attribution.ts).
export function MetaPageView({ fbc, fbp }: { fbc?: string; fbp?: string }) {
  useEffect(() => {
    try {
      fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "PageView", fbc, fbp }),
      }).catch(() => {});
    } catch {}
  }, [fbc, fbp]);
  return null;
}
