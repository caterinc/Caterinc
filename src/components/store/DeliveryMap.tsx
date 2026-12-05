"use client";

import { useEffect, useRef, useState } from "react";
import { WAREHOUSE_ADDRESS } from "@/lib/delivery-map";

declare global {
  interface Window {
    google?: typeof google;
  }
}

let gmapsLoading: Promise<void> | null = null;

function loadGoogleMaps(apiKey: string): Promise<void> {
  if (typeof window !== "undefined" && window.google?.maps) return Promise.resolve();
  if (gmapsLoading) return gmapsLoading;
  gmapsLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Falha ao carregar o Google Maps"));
    document.head.appendChild(script);
  });
  return gmapsLoading;
}

interface Props {
  destinationAddress: string;
  progress: number; // 0-100
}

export function DeliveryMap({ destinationAddress, progress }: Props) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey || !destinationAddress || !mapRef.current) {
      setFailed(true);
      return;
    }

    let cancelled = false;

    loadGoogleMaps(apiKey)
      .then(() => {
        if (cancelled || !mapRef.current) return;
        const g = window.google as typeof google;

        const map = new g.maps.Map(mapRef.current, {
          zoom: 10,
          center: { lat: -20.3155, lng: -40.3128 }, // Serra, ES — recentraliza quando a rota carregar
          disableDefaultUI: true,
          zoomControl: true,
        });

        const directionsService = new g.maps.DirectionsService();
        const directionsRenderer = new g.maps.DirectionsRenderer({
          map,
          suppressMarkers: true,
          polylineOptions: { strokeColor: "#FFCD11", strokeWeight: 5 },
        });

        directionsService.route(
          {
            origin: WAREHOUSE_ADDRESS,
            destination: destinationAddress,
            travelMode: g.maps.TravelMode.DRIVING,
          },
          (result, status) => {
            if (cancelled) return;
            if (status !== "OK" || !result) {
              setFailed(true);
              return;
            }
            directionsRenderer.setDirections(result);

            const path = result.routes[0].overview_path;

            new g.maps.Marker({
              position: path[0],
              map,
              icon: {
                path: g.maps.SymbolPath.CIRCLE,
                scale: 7,
                fillColor: "#111111",
                fillOpacity: 1,
                strokeColor: "#ffffff",
                strokeWeight: 2,
              },
              title: "Centro de distribuição",
            });

            new g.maps.Marker({
              position: path[path.length - 1],
              map,
              title: "Seu endereço",
            });

            const pct = Math.max(0, Math.min(100, progress));
            const totalLength = g.maps.geometry.spherical.computeLength(path);
            const targetDist = (totalLength * pct) / 100;
            let acc = 0;
            let currentPos = path[0];
            for (let i = 0; i < path.length - 1; i++) {
              const segLen = g.maps.geometry.spherical.computeDistanceBetween(path[i], path[i + 1]);
              if (acc + segLen >= targetDist) {
                const frac = segLen > 0 ? (targetDist - acc) / segLen : 0;
                currentPos = g.maps.geometry.spherical.interpolate(path[i], path[i + 1], frac);
                break;
              }
              acc += segLen;
              currentPos = path[i + 1];
            }

            new g.maps.Marker({
              position: currentPos,
              map,
              icon: {
                path: g.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                scale: 6,
                fillColor: "#F59E0B",
                fillOpacity: 1,
                strokeColor: "#111111",
                strokeWeight: 1,
              },
              title: `Pedido — ${pct}% do caminho`,
              zIndex: 999,
            });
          }
        );
      })
      .catch(() => setFailed(true));

    return () => {
      cancelled = true;
    };
  }, [destinationAddress, progress]);

  if (failed) return null;

  return (
    <div className="bg-white rounded-2xl border overflow-hidden">
      <div ref={mapRef} className="w-full h-64" />
    </div>
  );
}
