"use client";

import { useEffect, useRef, useState } from "react";
import { Crosshair, ExternalLink } from "lucide-react";
import "leaflet/dist/leaflet.css";

interface GeofenceMiniMapProps {
  targetLat: number;
  targetLng: number;
  radiusMeters: number;
  locationName?: string;
  userLat?: number | null;
  userLng?: number | null;
  userAccuracy?: number | null;
  isWithinRadius?: boolean;
  heightClass?: string;
  borderless?: boolean;
  hideControls?: boolean;
  interactivePick?: boolean;
  onPickLocation?: (lat: number, lng: number) => void;
  onRefreshGPS?: () => void;
}

export function GeofenceMiniMap({
  targetLat,
  targetLng,
  radiusMeters,
  locationName = "Titik Lokasi Presensi",
  userLat,
  userLng,
  userAccuracy,
  isWithinRadius = false,
  heightClass = "h-52",
  borderless = false,
  hideControls = false,
  interactivePick = false,
  onPickLocation,
  onRefreshGPS,
}: GeofenceMiniMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const onPickRef = useRef(onPickLocation);
  const [mapReady, setMapReady] = useState(0);

  useEffect(() => {
    onPickRef.current = onPickLocation;
  }, [onPickLocation]);

  useEffect(() => {
    let cancelled = false;
    if (!containerRef.current) return;

    import("leaflet").then((L) => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [targetLat, targetLng],
        zoom: 17,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;
      setMapReady((n) => n + 1);
      setTimeout(() => map.invalidateSize(), 150);

      if (interactivePick) {
        map.on("click", (ev: import("leaflet").LeafletMouseEvent) => {
          onPickRef.current?.(
            Number(ev.latlng.lat.toFixed(6)),
            Number(ev.latlng.lng.toFixed(6))
          );
        });
      }
    });

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!L || !map || !group) return;

    group.clearLayers();

    const hasUser =
      userLat !== null &&
      userLat !== undefined &&
      userLng !== null &&
      userLng !== undefined;

    const circleColor = hasUser
      ? isWithinRadius
        ? "#06d6f0"
        : "#f43f5e"
      : "#06d6f0";

    const geofenceCircle = L.circle([targetLat, targetLng], {
      radius: radiusMeters,
      color: circleColor,
      weight: 2,
      dashArray: "6 5",
      fillColor: circleColor,
      fillOpacity: 0.16,
    }).addTo(group);

    // SIAPEL-style cyan/blue center location pin
    const targetIcon = L.divIcon({
      className: "",
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9999px;background:#0ea5e9;border:3px solid rgba(255,255,255,0.9);box-shadow:0 0 0 6px rgba(6,214,240,0.22);"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg></div>`,
    });

    L.marker([targetLat, targetLng], { icon: targetIcon })
      .bindPopup(
        `<div style="font-size:12px;font-weight:600;">${locationName}<br/><span style="font-weight:400;color:#64748b;">Radius: ${radiusMeters} m</span></div>`
      )
      .addTo(group);

    if (hasUser) {
      // SIAPEL-style green user pin with pulsing radar ring
      const userIcon = L.divIcon({
        className: "",
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        html: `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:32px;height:32px;"><span class="siloka-user-pulse-ring" style="position:absolute;inset:2px;border-radius:9999px;background:rgba(16,185,129,0.45);"></span><div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:#10b981;border:2.5px solid #ffffff;box-shadow:0 2px 8px rgba(16,185,129,0.45);"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div></div>`,
      });

      L.marker([userLat, userLng], { icon: userIcon })
        .bindPopup(`<div style="font-size:12px;font-weight:600;">Posisi Anda</div>`)
        .addTo(group);

      const bounds = geofenceCircle.getBounds().extend([userLat, userLng]);
      map.fitBounds(bounds, { padding: [26, 26], maxZoom: 18 });
    } else {
      map.fitBounds(geofenceCircle.getBounds(), { padding: [24, 24], maxZoom: 17 });
    }
  }, [
    mapReady,
    targetLat,
    targetLng,
    radiusMeters,
    locationName,
    userLat,
    userLng,
    userAccuracy,
    isWithinRadius,
  ]);

  const recenterMap = () => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    const bounds = L.circle([targetLat, targetLng], { radius: radiusMeters }).getBounds();
    if (userLat !== null && userLat !== undefined && userLng !== null && userLng !== undefined) {
      bounds.extend([userLat, userLng]);
    }
    map.fitBounds(bounds, { padding: [26, 26], maxZoom: 18 });
    onRefreshGPS?.();
  };

  return (
    <div
      className={`relative isolate z-0 overflow-hidden bg-slate-100 dark:bg-[#090e18] ${
        borderless
          ? ""
          : "rounded-xl border border-slate-200 dark:border-slate-800"
      }`}
    >
      <div
        ref={containerRef}
        className={`siloka-map w-full ${heightClass} ${
          interactivePick ? "cursor-crosshair" : ""
        }`}
      />

      {/* Minimal top-right map controls */}
      {!hideControls && (
        <div className="absolute top-2.5 right-2.5 z-[400] flex items-center gap-1.5">
          <button
            type="button"
            onClick={recenterMap}
            title="Pusatkan Peta"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-700 shadow-xs backdrop-blur transition hover:bg-white dark:border-slate-700 dark:bg-[#0f1724]/90 dark:text-cyan-400"
          >
            <Crosshair className="h-4 w-4" />
          </button>

          <a
            href={`https://www.google.com/maps?q=${targetLat},${targetLng}`}
            target="_blank"
            rel="noopener noreferrer"
            title="Buka di Google Maps"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-700 shadow-xs backdrop-blur transition hover:bg-white dark:border-slate-700 dark:bg-[#0f1724]/90 dark:text-slate-300"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </div>
  );
}
