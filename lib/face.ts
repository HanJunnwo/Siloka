"use client";

import imageCompression from "browser-image-compression";

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<FaceApiModule> | null = null;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api");
  }
  return faceApiPromise;
}

async function ensureTfBackendReady(faceapi: FaceApiModule): Promise<void> {
  const tf = (faceapi as unknown as {
    tf?: {
      getBackend?: () => string | undefined;
      setBackend?: (name: string) => Promise<boolean>;
      ready?: () => Promise<void>;
    };
  }).tf;

  if (!tf) return;

  try {
    if (!tf.getBackend?.() && tf.setBackend) {
      const ok = await tf.setBackend("webgl").catch(() => false);
      if (!ok) {
        await tf.setBackend("cpu").catch(() => false);
      }
    }
    if (tf.ready) {
      await tf.ready();
    }
  } catch {
    if (tf.setBackend) {
      await tf.setBackend("cpu").catch(() => false);
      if (tf.ready) {
        await tf.ready().catch(() => undefined);
      }
    }
  }
}

export async function ensureFaceModelsLoaded(): Promise<FaceApiModule> {
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = (async () => {
      const faceapi = await getFaceApi();
      await ensureTfBackendReady(faceapi);
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri("/models"),
        faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
      ]);
      return faceapi;
    })().catch((err) => {
      modelsLoadedPromise = null;
      throw err;
    });
  }

  return modelsLoadedPromise;
}

export interface FaceDetectionResult {
  detected: boolean;
  multipleFaces?: boolean;
  score: number;
  descriptor: number[] | null;
  box?: { x: number; y: number; width: number; height: number };
}

export async function detectSingleFaceDescriptor(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement
): Promise<FaceDetectionResult> {
  const faceapi = await ensureFaceModelsLoaded();

  let target: HTMLCanvasElement | HTMLImageElement = input as
    | HTMLCanvasElement
    | HTMLImageElement;

  if (typeof HTMLVideoElement !== "undefined" && input instanceof HTMLVideoElement) {
    if (input.readyState < 2 || input.videoWidth === 0 || input.videoHeight === 0) {
      return { detected: false, score: 0, descriptor: null };
    }
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 480 / input.videoWidth);
    canvas.width = Math.round(input.videoWidth * scale);
    canvas.height = Math.round(input.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { detected: false, score: 0, descriptor: null };
    }
    ctx.drawImage(input, 0, 0, canvas.width, canvas.height);
    target = canvas;
  }

  const options = new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.5,
  });

  const detections = await faceapi
    .detectAllFaces(target, options)
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  if (!detections || detections.length === 0) {
    return { detected: false, score: 0, descriptor: null };
  }

  if (detections.length > 1) {
    return {
      detected: true,
      multipleFaces: true,
      score: detections[0].detection.score,
      descriptor: null,
    };
  }

  const single = detections[0];
  return {
    detected: true,
    multipleFaces: false,
    score: single.detection.score,
    descriptor: Array.from(single.descriptor),
    box: {
      x: single.detection.box.x,
      y: single.detection.box.y,
      width: single.detection.box.width,
      height: single.detection.box.height,
    },
  };
}

export function euclideanDistance(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Mengonversi jarak Euclidean face-api (0.0 = identik, ~0.6 = batas mirip)
 * menjadi persentase kemiripan intuitif (0 - 100%).
 */
export function distanceToSimilarityPercent(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  const clamped = Math.max(0, Math.min(1, 1 - distance / 1.0));
  return Math.round(clamped * 1000) / 10;
}

export function compareFaceDescriptors(
  liveDescriptor: number[],
  enrolledDescriptor: number[],
  threshold = 0.52
): { matched: boolean; distance: number; similarity: number } {
  const distance = euclideanDistance(liveDescriptor, enrolledDescriptor);
  const similarity = distanceToSimilarityPercent(distance);
  return {
    matched: distance <= threshold,
    distance,
    similarity,
  };
}

export async function compressSelfieBlob(blob: Blob): Promise<File> {
  const file = new File([blob], `selfie-${Date.now()}.jpg`, {
    type: blob.type || "image/jpeg",
  });
  return imageCompression(file, {
    maxSizeMB: 0.35,
    maxWidthOrHeight: 960,
    useWebWorker: true,
    fileType: "image/jpeg",
  });
}
