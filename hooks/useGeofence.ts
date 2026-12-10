"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { haversineDistanceMeters, type Coordinates } from "@/lib/geo";
import type { GeofenceSettings } from "@/lib/types";

export type GeoStatus = "loading" | "ready" | "denied" | "unavailable" | "error";

export interface GeofenceTarget {
  latitude: number;
  longitude: number;
  radius_meters: number;
  require_geofence: boolean;
}

export function useGeofence(settings: GeofenceTarget | GeofenceSettings | null) {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [status, setStatus] = useState<GeoStatus>(() =>
    typeof window !== "undefined" && !("geolocation" in navigator)
      ? "unavailable"
      : "loading"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    typeof window !== "undefined" && !("geolocation" in navigator)
      ? "Perangkat atau browser Anda tidak mendukung GPS."
      : null
  );
  const watchIdRef = useRef<number | null>(null);

  const attachWatch = useCallback(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setStatus("ready");
        setErrorMessage(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus("denied");
          setErrorMessage(
            "Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan browser Anda."
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus("error");
          setErrorMessage("Sinyal GPS tidak tersedia. Coba pindah ke area terbuka.");
        } else {
          setStatus("error");
          setErrorMessage("Waktu pengambilan GPS habis. Ketuk muat ulang lokasi.");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );
  }, []);

  useEffect(() => {
    attachWatch();
    return () => {
      if (watchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [attachWatch]);

  const refreshLocation = useCallback(() => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) return;
    setStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setStatus("ready");
        setErrorMessage(null);
      },
      () => {
        attachWatch();
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, [attachWatch]);

  const distanceMeters = useMemo(() => {
    if (!coords || !settings) return null;
    return haversineDistanceMeters(
      coords.latitude,
      coords.longitude,
      settings.latitude,
      settings.longitude
    );
  }, [coords, settings]);

  const isWithinRadius = useMemo(() => {
    if (!settings) return false;
    if (!settings.require_geofence) return true;
    if (distanceMeters === null) return false;
    return distanceMeters <= settings.radius_meters;
  }, [distanceMeters, settings]);

  return {
    coords,
    status,
    errorMessage,
    distanceMeters,
    isWithinRadius,
    refreshLocation,
  };
}
