"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { WAREHOUSE_LAT, WAREHOUSE_LNG } from "@/lib/delivery-map";

interface Props {
  destLat: number;
  destLng: number;
  progress: number; // 0-100
}

// Mapa 100% gratuito (OpenStreetMap + Leaflet, sem chave de API nem cartão):
// desenha a rota com o roteador público OSRM e, se ele falhar, cai numa linha
// reta entre os dois pontos — nunca quebra a página.
export function DeliveryMap({ destLat, destLng, progress }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    let cancelled = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let map: any = null;

    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current) return;

      const origin: [number, number] = [WAREHOUSE_LAT, WAREHOUSE_LNG];
      const dest: [number, number] = [destLat, destLng];

      let routeLatLngs: [number, number][] = [origin, dest];
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${WAREHOUSE_LNG},${WAREHOUSE_LAT};${destLng},${destLat}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (res.ok) {
          const json = await res.json();
          const coords = json?.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
          if (coords?.length) routeLatLngs = coords.map(([lng, lat]) => [lat, lng]);
        }
      } catch {
        // mantém a linha reta de fallback
      }

      if (cancelled || !containerRef.current) return;

      map = L.map(containerRef.current, { zoomControl: true, attributionControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      const line = L.polyline(routeLatLngs, { color: "#FFCD11", weight: 5 }).addTo(map);
      map.fitBounds(line.getBounds(), { padding: [30, 30] });

      const dot = (color: string) =>
        L.divIcon({
          className: "",
          html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.2)"></div>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8],
        });

      L.marker(origin, { icon: dot("#111111") }).addTo(map).bindTooltip("Centro de distribuição");
      L.marker(dest, { icon: dot("#10B981") }).addTo(map).bindTooltip("Seu endereço");

      // Posição atual = progress% ao longo da rota (distância acumulada, não linha reta)
      const pct = Math.max(0, Math.min(100, progress));
      const latLngs = routeLatLngs.map(([lat, lng]) => L.latLng(lat, lng));
      let total = 0;
      for (let i = 0; i < latLngs.length - 1; i++) total += latLngs[i].distanceTo(latLngs[i + 1]);
      const target = (total * pct) / 100;

      let acc = 0;
      let current = latLngs[0];
      for (let i = 0; i < latLngs.length - 1; i++) {
        const segLen = latLngs[i].distanceTo(latLngs[i + 1]);
        if (acc + segLen >= target) {
          const frac = segLen > 0 ? (target - acc) / segLen : 0;
          current = L.latLng(
            latLngs[i].lat + (latLngs[i + 1].lat - latLngs[i].lat) * frac,
            latLngs[i].lng + (latLngs[i + 1].lng - latLngs[i].lng) * frac
          );
          break;
        }
        acc += segLen;
        current = latLngs[i + 1];
      }

      const truckIcon = L.divIcon({
        className: "",
        html: `<div style="width:22px;height:22px;border-radius:50%;background:#F59E0B;border:2px solid #111;display:flex;align-items:center;justify-content:center;font-size:12px;box-shadow:0 1px 4px rgba(0,0,0,.4)">📦</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      L.marker(current, { icon: truckIcon, zIndexOffset: 1000 }).addTo(map).bindTooltip(`${pct}% do caminho`);
    })().catch(() => setFailed(true));

    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [destLat, destLng, progress]);

  if (failed) return null;

  return (
    <div className="bg-white rounded-2xl border overflow-hidden">
      <div ref={containerRef} className="w-full h-64" />
    </div>
  );
}
