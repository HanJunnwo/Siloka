"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  MapPinOff,
  RefreshCw,
  ScanFace,
  TriangleAlert,
} from "lucide-react";
import {
  compareFaceDescriptors,
  detectSingleFaceDescriptor,
  ensureFaceModelsLoaded,
} from "@/lib/face";

export interface CapturedFacePayload {
  blob: Blob;
  previewUrl: string;
  descriptor: number[];
  similarity: number;
  matched: boolean;
}

interface FaceCameraProps {
  mode: "enroll" | "verify";
  enrolledDescriptor?: number[] | null;
  threshold?: number;
  requireFaceMatch?: boolean;
  onCapture: (payload: CapturedFacePayload) => void;
  onResetCapture?: () => void;
  capturedPreviewUrl?: string | null;
  capturedMeta?: { similarity: number; matched: boolean } | null;
  disabled?: boolean;
  disabledMessage?: string;
}

const REQUIRED_STABLE_FRAMES = 3;
const SCAN_INTERVAL_MS = 280;

export function FaceCamera({
  mode,
  enrolledDescriptor,
  threshold = 0.52,
  requireFaceMatch = true,
  onCapture,
  onResetCapture,
  capturedPreviewUrl,
  capturedMeta,
  disabled = false,
  disabledMessage = "Pastikan Anda berada di dalam area lokasi untuk mulai scan wajah.",
}: FaceCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stableFramesRef = useRef(0);
  const capturingRef = useRef(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const [liveStatus, setLiveStatus] = useState<{
    detected: boolean;
    multipleFaces: boolean;
    matched: boolean;
    progress: number;
    message: string;
  }>({
    detected: false,
    multipleFaces: false,
    matched: false,
    progress: 0,
    message: "Arahkan wajah Anda ke tengah lingkaran",
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    ensureFaceModelsLoaded()
      .then(() => {
        if (active) setModelsReady(true);
      })
      .catch((err) => {
        if (active) {
          const detail = err instanceof Error ? ` (${err.message})` : "";
          setCameraError(
            `Model pendeteksi wajah gagal disiapkan${detail}. Coba muat ulang halaman.`
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    stableFramesRef.current = 0;

    if (capturedPreviewUrl || disabled) {
      stopCamera();
      return () => stopCamera();
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      Promise.resolve().then(() => {
        if (active) {
          setCameraError(
            "Browser atau koneksi ini tidak mendukung kamera. Pastikan membuka lewat HTTPS atau localhost."
          );
        }
      });
      return () => {
        active = false;
      };
    }

    Promise.resolve().then(() => {
      if (active) setCameraReady(false);
    });

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 720 },
          height: { ideal: 960 },
        },
        audio: false,
      })
      .then(async (stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch (playErr) {
            // React StrictMode double-mount can trigger AbortError during play()
            if (
              !(playErr instanceof DOMException && playErr.name === "AbortError")
            ) {
              throw playErr;
            }
          }
          if (video.readyState < 2 || video.videoWidth === 0) {
            await new Promise<void>((resolve) => {
              const onReady = () => {
                video.removeEventListener("loadeddata", onReady);
                video.removeEventListener("canplay", onReady);
                resolve();
              };
              video.addEventListener("loadeddata", onReady);
              video.addEventListener("canplay", onReady);
              setTimeout(onReady, 800);
            });
          }
        }
        if (active) {
          setCameraError(null);
          setCameraReady(true);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        const msg =
          err instanceof Error &&
          (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
            ? "Izin kamera ditolak. Mohon izinkan akses kamera pada HP atau browser Anda."
            : err instanceof Error && err.name === "NotFoundError"
            ? "Kamera depan tidak ditemukan pada perangkat ini."
            : "Kamera tidak dapat dibuka. Pastikan tidak sedang dipakai aplikasi lain.";
        setCameraError(msg);
      });

    return () => {
      active = false;
      stopCamera();
    };
  }, [capturedPreviewUrl, disabled, stopCamera]);

  const performAutoCapture = useCallback(async () => {
    if (!videoRef.current || capturingRef.current || disabled) return;
    capturingRef.current = true;
    setCapturing(true);
    setCameraError(null);

    try {
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 720;
      canvas.height = video.videoHeight || 960;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Gagal memproses gambar kamera.");

      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const detection = await detectSingleFaceDescriptor(canvas);
      if (!detection.detected || !detection.descriptor || detection.multipleFaces) {
        stableFramesRef.current = 0;
        setLiveStatus({
          detected: false,
          multipleFaces: Boolean(detection.multipleFaces),
          matched: false,
          progress: 0,
          message: "Wajah kurang jelas, hadapkan wajah ke kamera...",
        });
        return;
      }

      let similarity = Math.round(detection.score * 100);
      let matched = true;

      if (mode === "verify" && requireFaceMatch) {
        if (!enrolledDescriptor || enrolledDescriptor.length === 0) {
          stableFramesRef.current = 0;
          setCameraError(
            "Anda belum mendaftarkan wajah. Silakan daftar wajah terlebih dahulu di halaman ini."
          );
          return;
        }
        const cmp = compareFaceDescriptors(
          detection.descriptor,
          enrolledDescriptor,
          threshold
        );
        similarity = cmp.similarity;
        matched = cmp.matched;
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Gagal menyimpan foto."))),
          "image/jpeg",
          0.88
        );
      });

      const previewUrl = URL.createObjectURL(blob);
      onCapture({
        blob,
        previewUrl,
        descriptor: detection.descriptor,
        similarity,
        matched,
      });
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : "Gagal memproses foto kamera."
      );
      stableFramesRef.current = 0;
    } finally {
      capturingRef.current = false;
      setCapturing(false);
    }
  }, [
    disabled,
    mode,
    requireFaceMatch,
    enrolledDescriptor,
    threshold,
    onCapture,
  ]);

  // Automatic face detection + auto-capture loop
  useEffect(() => {
    if (!cameraReady || !modelsReady || capturedPreviewUrl || disabled) return;

    let cancelled = false;
    let busy = false;
    let consecutiveErrors = 0;

    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (
        cancelled ||
        busy ||
        capturingRef.current ||
        !video ||
        video.readyState < 2 ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        return;
      }
      busy = true;
      try {
        if (!scanCanvasRef.current) {
          scanCanvasRef.current = document.createElement("canvas");
        }
        const scanCanvas = scanCanvasRef.current;
        const scale = Math.min(1, 480 / video.videoWidth);
        const targetW = Math.max(1, Math.round(video.videoWidth * scale));
        const targetH = Math.max(1, Math.round(video.videoHeight * scale));
        if (scanCanvas.width !== targetW || scanCanvas.height !== targetH) {
          scanCanvas.width = targetW;
          scanCanvas.height = targetH;
        }
        const scanCtx = scanCanvas.getContext("2d");
        if (!scanCtx) return;

        // Draw mirrored to match performAutoCapture orientation
        scanCtx.save();
        scanCtx.translate(targetW, 0);
        scanCtx.scale(-1, 1);
        scanCtx.drawImage(video, 0, 0, targetW, targetH);
        scanCtx.restore();

        const res = await detectSingleFaceDescriptor(scanCanvas);
        consecutiveErrors = 0;
        if (cancelled) return;

        if (!res.detected) {
          stableFramesRef.current = 0;
          setLiveStatus({
            detected: false,
            multipleFaces: false,
            matched: false,
            progress: 0,
            message: "Arahkan wajah Anda ke tengah lingkaran",
          });
          return;
        }

        if (res.multipleFaces || !res.descriptor) {
          stableFramesRef.current = 0;
          setLiveStatus({
            detected: true,
            multipleFaces: true,
            matched: false,
            progress: 0,
            message: "Pastikan hanya wajah Anda sendiri di depan kamera",
          });
          return;
        }

        // Check face size & centering for higher biometric accuracy
        if (res.box) {
          const widthRatio = res.box.width / targetW;
          const centerXRatio = (res.box.x + res.box.width / 2) / targetW;
          const centerYRatio = (res.box.y + res.box.height / 2) / targetH;

          if (widthRatio < 0.22) {
            stableFramesRef.current = 0;
            setLiveStatus({
              detected: true,
              multipleFaces: false,
              matched: false,
              progress: 0,
              message: "Dekatkan wajah sedikit ke tengah lingkaran",
            });
            return;
          }

          if (
            centerXRatio < 0.25 ||
            centerXRatio > 0.75 ||
            centerYRatio < 0.22 ||
            centerYRatio > 0.78
          ) {
            stableFramesRef.current = 0;
            setLiveStatus({
              detected: true,
              multipleFaces: false,
              matched: false,
              progress: 0,
              message: "Geser posisi agar wajah tepat di tengah lingkaran",
            });
            return;
          }
        }

        const minScore = mode === "enroll" ? 0.6 : 0.52;
        const isReadyToCapture = res.score >= minScore;

        if (!isReadyToCapture) {
          stableFramesRef.current = 0;
          setLiveStatus({
            detected: true,
            multipleFaces: false,
            matched: false,
            progress: 0,
            message: "Hadap lurus ke kamera & pastikan cahaya cukup terang.",
          });
          return;
        }

        stableFramesRef.current += 1;
        const progress = Math.min(
          100,
          Math.round((stableFramesRef.current / REQUIRED_STABLE_FRAMES) * 100)
        );

        setLiveStatus({
          detected: true,
          multipleFaces: false,
          matched: true,
          progress,
          message:
            stableFramesRef.current >= REQUIRED_STABLE_FRAMES
              ? "Mengambil foto..."
              : `Tahan posisi (${stableFramesRef.current}/${REQUIRED_STABLE_FRAMES})...`,
        });

        if (stableFramesRef.current >= REQUIRED_STABLE_FRAMES) {
          await performAutoCapture();
        }
      } catch (err) {
        consecutiveErrors += 1;
        if (!cancelled && consecutiveErrors >= 5) {
          const msg =
            err instanceof Error
              ? err.message
              : "Gagal menjalankan deteksi wajah di perangkat ini.";
          setCameraError(`Deteksi wajah mengalami kendala: ${msg}`);
        }
      } finally {
        busy = false;
      }
    }, SCAN_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    cameraReady,
    modelsReady,
    capturedPreviewUrl,
    disabled,
    mode,
    enrolledDescriptor,
    threshold,
    requireFaceMatch,
    performAutoCapture,
  ]);

  return (
    <div className="space-y-3">
      {/* Camera Viewport / Preview */}
      <div className="relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden rounded-3xl border-2 border-slate-200 bg-slate-950 shadow-md dark:border-slate-800">
        {capturedPreviewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={capturedPreviewUrl}
            alt="Hasil foto wajah"
            className="h-full w-full object-cover"
          />
        ) : disabled ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 bg-slate-900 p-6 text-center text-white">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
              <MapPinOff className="h-7 w-7" />
            </div>
            <p className="text-sm font-bold">Kamera Menunggu Lokasi</p>
            <p className="text-xs leading-relaxed text-slate-300">
              {disabledMessage}
            </p>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full scale-x-[-1] object-cover"
            />

            {/* Face oval guide */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`h-64 w-48 rounded-[999px] border-3 transition-colors duration-300 ${
                  liveStatus.matched && liveStatus.detected
                    ? "border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]"
                    : liveStatus.detected
                    ? "border-amber-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]"
                    : "border-dashed border-white/70 shadow-[0_0_0_9999px_rgba(2,6,23,0.5)]"
                }`}
              />
            </div>

            {/* Loading overlay */}
            {(!cameraReady || !modelsReady) && !cameraError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 p-6 text-center text-white">
                <Loader2 className="h-9 w-9 animate-spin text-teal-400" />
                <p className="text-sm font-semibold">
                  {!modelsReady
                    ? "Menyiapkan kamera wajah..."
                    : "Membuka kamera depan..."}
                </p>
              </div>
            )}

            {/* Capturing flash/spinner */}
            {capturing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-emerald-950/70 text-white backdrop-blur-xs">
                <Loader2 className="h-9 w-9 animate-spin text-emerald-300" />
                <p className="text-sm font-bold">Mengambil foto otomatis...</p>
              </div>
            )}

            {/* Clear Auto-Scan Status Pill */}
            {cameraReady && modelsReady && !capturing && (
              <div className="absolute inset-x-3 bottom-3 space-y-2">
                {liveStatus.progress > 0 && (
                  <div className="mx-auto h-2 w-48 overflow-hidden rounded-full bg-white/30">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                      style={{ width: `${liveStatus.progress}%` }}
                    />
                  </div>
                )}
                <div className="flex justify-center">
                  <div
                    className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-center text-xs font-bold shadow-md backdrop-blur-md ${
                      liveStatus.matched && liveStatus.detected
                        ? "bg-emerald-500 text-white"
                        : liveStatus.detected
                        ? "bg-amber-400 text-slate-950"
                        : "bg-slate-900/85 text-white"
                    }`}
                  >
                    {liveStatus.matched && liveStatus.detected ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <ScanFace className="h-4 w-4 shrink-0" />
                    )}
                    <span>{liveStatus.message}</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {cameraError && (
        <div className="mx-auto flex max-w-sm items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}

      {capturedPreviewUrl ? (
        <div className="mx-auto max-w-sm space-y-2.5">
          {mode === "verify" && requireFaceMatch && capturedMeta && (
            <div
              className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
                capturedMeta.matched
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
            >
              <div className="flex items-center gap-2">
                {capturedMeta.matched ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <TriangleAlert className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {capturedMeta.matched
                    ? "Wajah Cocok (Diterima)"
                    : "Wajah Tidak Cocok (Gagal)"}
                </span>
              </div>
              <span className="font-mono text-[11px]">
                Kemiripan {capturedMeta.similarity.toFixed(0)}%
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onResetCapture}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Foto Ulang</span>
          </button>
        </div>
      ) : (
        !disabled &&
        cameraReady &&
        modelsReady && (
          <p className="text-center text-xs font-medium text-slate-500 dark:text-slate-400">
            Foto akan tertangkap secara otomatis saat wajah pas di lingkaran.
          </p>
        )
      )}
    </div>
  );
}
