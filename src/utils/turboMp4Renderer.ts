import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import {
  createFile,
  DataStream,
  Endianness,
  MP4BoxBuffer,
  type Movie,
  type Sample,
} from "mp4box";
import {
  PLATFORM_PRESETS,
  RESOLUTION_PRESETS,
  resolveRenderDimensions,
  type AdBannerConfig,
  type DramaCue,
  type LogoOverlayConfig,
  type PlatformFormat,
  type ResolutionTier,
  type SampleSceneSlide,
  type SubtitleBgStyle,
  type SubtitleTransform,
  type TextMaskConfig,
  type VideoFitMode,
} from "../types/drama";
import {
  drawAdBannerOnCanvas,
  extractGifFramesIfAnimated,
  pickGifFrameAtTime,
  type AdMediaSource,
  type DecodedGifFrame,
} from "./adBannerRenderer";
import { parseHexRgb, resolveActiveKineticFrame } from "./kineticCaptions";
import { drawLogoOnCanvas } from "./logoRenderer";
import { fetchBinarySafe } from "./safeFetchJson";
import {
  disposeTextMaskCanvases,
  drawTextMaskOnCanvas,
} from "./textMaskRenderer";
import { saveDownloadedFile } from "./downloadFolder";

export type RenderSpeedMode = "turbo" | "standard";

export interface RenderMp4Options {
  cues: DramaCue[];
  duration: number;
  videoUrl: string | null;
  bgmAudioUrl: string | null;
  useBgmOnly: boolean;
  sampleSlides: SampleSceneSlide[];
  showSubtitles?: boolean;
  showBilingual: boolean;
  subtitleTransform: SubtitleTransform;
  subtitleBg: SubtitleBgStyle;
  subtitleStyle: "kinetic" | "classic";
  waveformPeaks?: number[];
  peaksPerSec?: number;
  originalVolume: number;
  dubVolume: number;
  platformFormat: PlatformFormat;
  resolutionTier: ResolutionTier;
  videoFitMode: VideoFitMode;
  sourceVideoSize: { width: number; height: number } | null;
  logoConfig: LogoOverlayConfig;
  adBannerConfig: AdBannerConfig;
  textMaskConfig?: TextMaskConfig;
  renderSpeed: RenderSpeedMode;
  filenamePrefix?: string;
  signal?: AbortSignal;
  onProgress?: (pct: number) => void;
  onStatus?: (message: string) => void;
}

export interface RenderMp4Result {
  blob: Blob;
  ext: "mp4" | "webm";
  width: number;
  height: number;
  ratioLabel: string;
  resolvedPlatform: Exclude<PlatformFormat, "auto">;
  filename: string;
  elapsedSec: string;
}

export function triggerBrowserDownload(
  source: Blob | string,
  filename: string
): void {
  void saveDownloadedFile(source, filename);
}

function releaseHtmlVideoElement(vid: HTMLVideoElement | null) {
  if (!vid) return;
  try {
    vid.pause();
    vid.removeAttribute("src");
    vid.load();
  } catch {
    // ignore cleanup failure
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException("Render cancelled", "AbortError");
  }
}

// Zero-clamp event-loop yield (avoids browser 4ms–1000ms setTimeout(0) throttling)
const yieldZeroDelay = (): Promise<void> => {
  if (typeof MessageChannel !== "undefined") {
    return new Promise<void>((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        ch.port2.close();
        resolve();
      };
      ch.port2.postMessage(null);
    });
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
};

async function waitForCodecDrain(
  decoder: VideoDecoder | null,
  encoder: VideoEncoder,
  signal?: AbortSignal,
  getError?: () => Error | null
): Promise<void> {
  throwIfAborted(signal);
  const asyncErr = getError?.();
  if (asyncErr) throw asyncErr;

  const isBusy = () =>
    (decoder ? decoder.state === "configured" && decoder.decodeQueueSize >= 6 : false) ||
    (encoder.state === "configured" && encoder.encodeQueueSize >= 6);

  if (!isBusy()) return;

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const check = () => {
      if (settled) return;
      if (signal?.aborted) {
        finishError(new DOMException("Render cancelled", "AbortError"));
        return;
      }
      const err = getError?.();
      if (err) {
        finishError(err);
        return;
      }
      if (!isBusy()) {
        finishOk();
      }
    };
    const cleanup = () => {
      window.clearInterval(poll);
      window.clearTimeout(maxTimer);
      if (decoder) decoder.ondequeue = null;
      encoder.ondequeue = null;
      signal?.removeEventListener("abort", onAbort);
    };
    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };
    const onAbort = () => {
      finishError(new DOMException("Render cancelled", "AbortError"));
    };

    const poll = window.setInterval(check, 25);
    const maxTimer = window.setTimeout(() => {
      // Safety unblock only if codec stops draining for 15s
      finishOk();
    }, 15000);
    if (decoder) decoder.ondequeue = check;
    encoder.ondequeue = check;
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

let backdropCacheCanvas: HTMLCanvasElement | null = null;
let backdropCacheKey = "";

function drawFeatheredBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  topY: number,
  height: number,
  color: string,
  opacity: number,
  unit: number
) {
  const rgb = parseHexRgb(color);
  const alpha = Math.min(0.95, Math.max(0, opacity));
  if (!rgb || alpha <= 0.01) return;

  const cw = Math.max(16, Math.round(width));
  const ch = Math.max(12, Math.round(height));
  const key = `${cw}x${ch}:${color}:${alpha.toFixed(2)}:${unit.toFixed(2)}`;

  if (!backdropCacheCanvas || backdropCacheKey !== key) {
    if (!backdropCacheCanvas) {
      backdropCacheCanvas = document.createElement("canvas");
    }
    backdropCacheCanvas.width = cw;
    backdropCacheCanvas.height = ch;
    const bCtx = backdropCacheCanvas.getContext("2d");
    if (bCtx) {
      bCtx.clearRect(0, 0, cw, ch);
      const { r, g, b } = rgb;
      const grad = bCtx.createLinearGradient(0, 0, cw, 0);
      grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
      grad.addColorStop(0.15, `rgba(${r},${g},${b},${(alpha * 0.52).toFixed(3)})`);
      grad.addColorStop(0.27, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
      grad.addColorStop(0.73, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
      grad.addColorStop(0.85, `rgba(${r},${g},${b},${(alpha * 0.52).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      bCtx.fillStyle = grad;
      bCtx.beginPath();
      bCtx.roundRect(0, 0, cw, ch, 24 * unit);
      bCtx.fill();
    }
    backdropCacheKey = key;
  }

  ctx.drawImage(backdropCacheCanvas, -width / 2, topY, width, height);
}

let blurTinyCanvas: HTMLCanvasElement | null = null;
let blurTinyCtx: CanvasRenderingContext2D | null = null;
let blurScratchCanvas: HTMLCanvasElement | null = null;
let blurScratchCtx: CanvasRenderingContext2D | null = null;

function drawRotatedSource(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  rawW: number,
  rawH: number,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  rotationDeg = 0
) {
  if (rotationDeg === 0) {
    ctx.drawImage(source, dstX, dstY, dstW, dstH);
    return;
  }
  ctx.save();
  ctx.translate(dstX + dstW / 2, dstY + dstH / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  if (rotationDeg === 90 || rotationDeg === 270) {
    // rawW/rawH are display dimensions; pre-rotation coded frame has swapped sides
    ctx.drawImage(source, -dstH / 2, -dstW / 2, dstH, dstW);
  } else {
    void rawW;
    void rawH;
    ctx.drawImage(source, -dstW / 2, -dstH / 2, dstW, dstH);
  }
  ctx.restore();
}

function drawMediaWithFit(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  fitMode: VideoFitMode,
  zoomScale = 1,
  rotationDeg = 0
) {
  if (srcW <= 0 || srcH <= 0) return;
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  const isSameAspect = Math.abs(srcAspect - dstAspect) < 0.04;

  const drawCover = (scaleMult: number) => {
    const scale = Math.max(dstW / srcW, dstH / srcH) * scaleMult;
    const w = srcW * scale;
    const h = srcH * scale;
    drawRotatedSource(
      ctx,
      source,
      srcW,
      srcH,
      (dstW - w) / 2,
      (dstH - h) / 2,
      w,
      h,
      rotationDeg
    );
  };

  if (fitMode === "crop-fill" || isSameAspect) {
    drawCover(zoomScale);
    return;
  }

  // Ultra-fast two-step bilinear downscale blur (<0.15ms/frame, zero CSS ctx.filter pipeline stall)
  const midW = 160;
  const midH = Math.max(90, Math.round((midW * dstH) / dstW));
  const tinyW = 48;
  const tinyH = Math.max(27, Math.round((tinyW * dstH) / dstW));
  if (!blurTinyCanvas) {
    blurTinyCanvas = document.createElement("canvas");
    blurTinyCtx = blurTinyCanvas.getContext("2d", { alpha: false });
  }
  if (!blurScratchCanvas) {
    blurScratchCanvas = document.createElement("canvas");
    blurScratchCtx = blurScratchCanvas.getContext("2d", { alpha: false });
  }
  if (blurTinyCanvas && blurTinyCtx && blurScratchCanvas && blurScratchCtx) {
    if (blurTinyCanvas.width !== midW || blurTinyCanvas.height !== midH) {
      blurTinyCanvas.width = midW;
      blurTinyCanvas.height = midH;
    }
    if (blurScratchCanvas.width !== tinyW || blurScratchCanvas.height !== tinyH) {
      blurScratchCanvas.width = tinyW;
      blurScratchCanvas.height = tinyH;
    }
    const bScale = Math.max(midW / srcW, midH / srcH) * 1.08;
    const bw = srcW * bScale;
    const bh = srcH * bScale;
    blurTinyCtx.imageSmoothingEnabled = true;
    blurTinyCtx.fillStyle = "#000000";
    blurTinyCtx.fillRect(0, 0, midW, midH);
    drawRotatedSource(
      blurTinyCtx,
      source,
      srcW,
      srcH,
      (midW - bw) / 2,
      (midH - bh) / 2,
      bw,
      bh,
      rotationDeg
    );

    blurScratchCtx.imageSmoothingEnabled = true;
    blurScratchCtx.drawImage(blurTinyCanvas, 0, 0, tinyW, tinyH);
    blurScratchCtx.fillStyle = "rgba(0, 0, 0, 0.54)";
    blurScratchCtx.fillRect(0, 0, tinyW, tinyH);

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(blurScratchCanvas, 0, 0, dstW, dstH);
  } else {
    ctx.fillStyle = "#05070b";
    ctx.fillRect(0, 0, dstW, dstH);
  }

  const containScale = Math.min(dstW / srcW, dstH / srcH) * zoomScale;
  const fw = srcW * containScale;
  const fh = srcH * containScale;
  drawRotatedSource(
    ctx,
    source,
    srcW,
    srcH,
    (dstW - fw) / 2,
    (dstH - fh) / 2,
    fw,
    fh,
    rotationDeg
  );
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function encodeAudioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numSamples = buffer.length;
  const dataBytes = numSamples * numChannels * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }
  return new Uint8Array(out);
}

// Fast synchronous 16-bit PCM WAV -> AudioBuffer decoder (zero thread/IPC overhead)
function tryDecodePcmWavDirect(
  ctxLike: BaseAudioContext,
  bytes: Uint8Array
): AudioBuffer | null {
  if (bytes.byteLength < 44) return null;
  if (
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x41 ||
    bytes[10] !== 0x56 ||
    bytes[11] !== 0x45
  ) {
    return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataBytes = 0;

  while (offset + 8 <= bytes.byteLength) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const size = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;
    if (id === "fmt " && payloadStart + 16 <= bytes.byteLength) {
      audioFormat = view.getUint16(payloadStart, true);
      numChannels = view.getUint16(payloadStart + 2, true);
      sampleRate = view.getUint32(payloadStart + 4, true);
      bitsPerSample = view.getUint16(payloadStart + 14, true);
    } else if (id === "data") {
      dataOffset = payloadStart;
      dataBytes = Math.min(size, bytes.byteLength - payloadStart);
      break;
    }
    offset = payloadStart + size + (size % 2);
  }

  if (
    audioFormat !== 1 ||
    bitsPerSample !== 16 ||
    (numChannels !== 1 && numChannels !== 2) ||
    sampleRate < 8000 ||
    sampleRate > 192000 ||
    dataOffset < 0 ||
    dataBytes < numChannels * 2
  ) {
    return null;
  }

  const numSamples = Math.floor(dataBytes / (numChannels * 2));
  const audioBuf = ctxLike.createBuffer(numChannels, numSamples, sampleRate);
  const ch0 = audioBuf.getChannelData(0);
  const ch1 = numChannels === 2 ? audioBuf.getChannelData(1) : null;

  let pos = dataOffset;
  if (ch1) {
    for (let i = 0; i < numSamples; i++) {
      ch0[i] = view.getInt16(pos, true) / 32768;
      ch1[i] = view.getInt16(pos + 2, true) / 32768;
      pos += 4;
    }
  } else {
    for (let i = 0; i < numSamples; i++) {
      ch0[i] = view.getInt16(pos, true) / 32768;
      pos += 2;
    }
  }
  return audioBuf;
}

interface DemuxedMp4Video {
  codec: string;
  description?: Uint8Array;
  codedWidth: number;
  codedHeight: number;
  displayWidth: number;
  displayHeight: number;
  rotationDeg: number;
  durationSec: number;
  samples: Array<{
    cts: number;
    duration: number;
    timescale: number;
    is_sync: boolean;
    data: Uint8Array;
  }>;
  decoderConfig: VideoDecoderConfig;
}

function extractMatrixRotationDeg(matrix?: Int32Array | number[]): number {
  if (!matrix || matrix.length < 2) return 0;
  const a = matrix[0] / 65536;
  const b = matrix[1] / 65536;
  if (!Number.isFinite(a) || !Number.isFinite(b) || (a === 0 && b === 0)) {
    return 0;
  }
  const raw = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  const norm = ((raw % 360) + 360) % 360;
  if (Math.abs(norm - 90) <= 5) return 90;
  if (Math.abs(norm - 180) <= 5) return 180;
  if (Math.abs(norm - 270) <= 5) return 270;
  return 0;
}

async function tryDemuxMp4ForWebCodecs(
  videoArrayBuffer: ArrayBuffer
): Promise<DemuxedMp4Video | null> {
  if (typeof VideoDecoder === "undefined" || typeof EncodedVideoChunk === "undefined") {
    return null;
  }
  try {
    const parsed = await new Promise<{
      codec: string;
      description?: Uint8Array;
      codedWidth: number;
      codedHeight: number;
      displayWidth: number;
      displayHeight: number;
      rotationDeg: number;
      durationSec: number;
      samples: DemuxedMp4Video["samples"];
    } | null>((resolve) => {
      const mp4file = createFile();
      let resolved = false;
      let trackId = 0;
      let trackTimescale = 1000;
      let meta: Omit<DemuxedMp4Video, "samples" | "decoderConfig"> | null = null;
      const samples: DemuxedMp4Video["samples"] = [];

      const finish = (val: typeof meta extends null ? null : {
        codec: string;
        description?: Uint8Array;
        codedWidth: number;
        codedHeight: number;
        displayWidth: number;
        displayHeight: number;
        rotationDeg: number;
        durationSec: number;
        samples: DemuxedMp4Video["samples"];
      } | null) => {
        if (resolved) return;
        resolved = true;
        resolve(val);
      };

      mp4file.onError = () => finish(null);
      mp4file.onReady = (info: Movie) => {
        const vt = info.videoTracks?.[0];
        if (!vt || !vt.codec || !vt.video?.width || !vt.video?.height) {
          finish(null);
          return;
        }
        trackId = vt.id;
        trackTimescale = vt.timescale || 1000;
        const trak = mp4file.getTrackById(trackId);
        let description: Uint8Array | undefined;
        try {
          const entries = ((trak?.mdia?.minf?.stbl?.stsd?.entries ?? []) as unknown) as Array<
            Record<string, { write?: (s: InstanceType<typeof DataStream>) => void } | undefined>
          >;
          for (const entry of entries) {
            const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
            if (box && typeof box.write === "function") {
              const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
              box.write(stream);
              if (stream.buffer.byteLength > 8) {
                description = new Uint8Array(stream.buffer.slice(8));
                break;
              }
            }
          }
        } catch {
          description = undefined;
        }

        const rotationDeg = extractMatrixRotationDeg(
          (trak as { tkhd?: { matrix?: Int32Array } } | undefined)?.tkhd?.matrix
        );
        const codedWidth = vt.video.width;
        const codedHeight = vt.video.height;
        const displayWidth =
          rotationDeg === 90 || rotationDeg === 270 ? codedHeight : codedWidth;
        const displayHeight =
          rotationDeg === 90 || rotationDeg === 270 ? codedWidth : codedHeight;
        const trackDur =
          vt.duration && vt.timescale
            ? vt.duration / vt.timescale
            : info.duration && info.timescale
            ? info.duration / info.timescale
            : 0;

        meta = {
          codec: vt.codec,
          description,
          codedWidth,
          codedHeight,
          displayWidth,
          displayHeight,
          rotationDeg,
          durationSec: trackDur,
        };
        mp4file.setExtractionOptions(trackId, null, { nbSamples: 256 });
        mp4file.start();
      };

      mp4file.onSamples = (id: number, _user: unknown, batch: Sample[]) => {
        if (id !== trackId || !batch.length) return;
        for (const s of batch) {
          if (!s.data || s.data.byteLength === 0) continue;
          samples.push({
            cts: s.cts,
            duration: s.duration,
            timescale: s.timescale || trackTimescale,
            is_sync: Boolean(s.is_sync),
            data: s.data,
          });
        }
        mp4file.releaseUsedSamples(id, batch[batch.length - 1].number);
      };

      try {
        const mp4Buf = MP4BoxBuffer.fromArrayBuffer(videoArrayBuffer, 0);
        mp4file.appendBuffer(mp4Buf);
        mp4file.flush();
      } catch {
        finish(null);
        return;
      }

      const resolvedMeta = meta as Omit<DemuxedMp4Video, "samples" | "decoderConfig"> | null;
      if (resolvedMeta && samples.length > 0) {
        finish({ ...resolvedMeta, samples });
      } else {
        finish(null);
      }
    });

    if (!parsed || parsed.samples.length === 0) return null;

    const baseCfg: VideoDecoderConfig = {
      codec: parsed.codec,
      codedWidth: parsed.codedWidth,
      codedHeight: parsed.codedHeight,
      ...(parsed.description ? { description: parsed.description } : {}),
    };

    const candidateConfigs: VideoDecoderConfig[] = [
      { ...baseCfg, hardwareAcceleration: "prefer-hardware", optimizeForLatency: true },
      { ...baseCfg, hardwareAcceleration: "prefer-hardware" },
      { ...baseCfg, optimizeForLatency: true },
      baseCfg,
    ];

    for (const cfg of candidateConfigs) {
      try {
        const sup = await VideoDecoder.isConfigSupported(cfg);
        if (sup.supported) {
          return {
            ...parsed,
            decoderConfig: sup.config || cfg,
          };
        }
      } catch {
        // try next decoder config
      }
    }
    return null;
  } catch {
    return null;
  }
}

interface VideoFrameCallbackMeta {
  mediaTime: number;
}

type VideoWithRVFC = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    cb: (now: number, metadata: VideoFrameCallbackMeta) => void
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export async function renderVideoToMp4(
  options: RenderMp4Options
): Promise<RenderMp4Result> {
  const {
    cues,
    duration,
    videoUrl,
    bgmAudioUrl,
    useBgmOnly,
    sampleSlides,
    showSubtitles = true,
    showBilingual,
    subtitleTransform,
    subtitleBg,
    subtitleStyle,
    waveformPeaks,
    peaksPerSec = 35,
    originalVolume,
    dubVolume,
    platformFormat,
    resolutionTier,
    videoFitMode,
    sourceVideoSize,
    logoConfig,
    adBannerConfig,
    textMaskConfig,
    renderSpeed,
    filenamePrefix,
    signal,
    onProgress,
    onStatus,
  } = options;

  const renderStartedAt = performance.now();
  throwIfAborted(signal);

  let lastEmittedPct = -1;
  let lastEmitAt = 0;
  let lastStatusMsg = "";

  const reportProgress = (pct: number, force = false) => {
    if (!onProgress || signal?.aborted) return;
    const clamped = Math.min(100, Math.max(0, Math.round(pct)));
    const now = performance.now();
    if (
      force ||
      clamped === 0 ||
      clamped === 100 ||
      (clamped !== lastEmittedPct && (now - lastEmitAt >= 120 || clamped - lastEmittedPct >= 4))
    ) {
      lastEmittedPct = clamped;
      lastEmitAt = now;
      onProgress(clamped);
    }
  };

  const reportStatus = (msg: string) => {
    if (!onStatus || signal?.aborted || msg === lastStatusMsg) return;
    lastStatusMsg = msg;
    onStatus(msg);
  };

  reportProgress(0, true);
  const tierInfo = RESOLUTION_PRESETS[resolutionTier];
  const dubbedCues = cues.filter((c) => Boolean(c.dubAudioBase64));

  reportStatus(
    `⚡ កំពុងរៀបចំ Render ល្បឿនរន្ទះបាញ់ (${renderSpeed === "turbo" ? "Turbo MP4" : "Standard"}) ${tierInfo.label}...`
  );

  const loadedSlides: Array<{
    startSec: number;
    endSec: number;
    img: HTMLImageElement;
  }> = [];

  let hiddenVideo: HTMLVideoElement | null = null;
  let loadedLogoImg: HTMLImageElement | null = null;
  let loadedAdImg: HTMLImageElement | null = null;
  let loadedAdVideo: HTMLVideoElement | null = null;
  let loadedAdGifFrames: DecodedGifFrame[] | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let offlineDemux: DemuxedMp4Video | null = null;
  let videoArrayBuffer: ArrayBuffer | null = null;

  try {
    // Run video bytes fetch, logo/ad/slide loading, and font ready in parallel!
    const [fetchedVideoBuf, resolvedLogoImg, adAssets] = await Promise.all([
      (async (): Promise<ArrayBuffer | null> => {
        if (videoUrl) {
          const resp = await fetch(videoUrl, { signal });
          return resp.arrayBuffer();
        }
        await Promise.all(
          sampleSlides.map(async (s) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.src = s.imageUrl;
            await new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            });
            loadedSlides.push({ startSec: s.startSec, endSec: s.endSec, img });
          })
        );
        loadedSlides.sort((a, b) => a.startSec - b.startSec);
        return null;
      })(),
      (async (): Promise<HTMLImageElement | null> => {
        if (!logoConfig.enabled || !logoConfig.imageUrl) return null;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = logoConfig.imageUrl;
        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
        });
        return img.naturalWidth > 0 ? img : null;
      })(),
      (async (): Promise<{
        adImg: HTMLImageElement | null;
        adVideo: HTMLVideoElement | null;
        adGifFrames: DecodedGifFrame[] | null;
      }> => {
        let adImg: HTMLImageElement | null = null;
        let adVideo: HTMLVideoElement | null = null;
        let adGifFrames: DecodedGifFrame[] | null = null;
        if (!adBannerConfig.enabled || !adBannerConfig.imageUrl) {
          return { adImg, adVideo, adGifFrames };
        }
        if (adBannerConfig.mediaKind === "video") {
          const av = document.createElement("video");
          if (
            !adBannerConfig.imageUrl.startsWith("blob:") &&
            !adBannerConfig.imageUrl.startsWith("data:")
          ) {
            av.crossOrigin = "anonymous";
          }
          av.src = adBannerConfig.imageUrl;
          av.muted = true;
          av.loop = true;
          av.playsInline = true;
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(() => resolve(), 3000);
            av.onloadeddata = () => {
              window.clearTimeout(timer);
              resolve();
            };
            av.onerror = () => {
              window.clearTimeout(timer);
              resolve();
            };
          });
          if (av.videoWidth > 0) adVideo = av;
          else releaseHtmlVideoElement(av);
        } else {
          if (adBannerConfig.imageUrl.startsWith("data:image/gif")) {
            adGifFrames = await extractGifFramesIfAnimated(adBannerConfig.imageUrl);
          }
          if (!adGifFrames) {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.src = adBannerConfig.imageUrl;
            await new Promise<void>((resolve) => {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            });
            if (img.naturalWidth > 0) adImg = img;
          }
        }
        return { adImg, adVideo, adGifFrames };
      })(),
      typeof document !== "undefined" && document.fonts?.ready
        ? Promise.race([
            document.fonts.ready.catch(() => {}),
            new Promise<void>((res) => window.setTimeout(res, 500)),
          ])
        : Promise.resolve(),
    ]);

    videoArrayBuffer = fetchedVideoBuf;
    loadedLogoImg = resolvedLogoImg;
    loadedAdImg = adAssets.adImg;
    loadedAdVideo = adAssets.adVideo;
    loadedAdGifFrames = adAssets.adGifFrames;

    throwIfAborted(signal);

    // Attempt zero-wait offline MP4 demux + WebCodecs VideoDecoder (unless animated video ad banner is active)
    if (videoArrayBuffer && !loadedAdVideo) {
      offlineDemux = await tryDemuxMp4ForWebCodecs(videoArrayBuffer);
    }

    // Only create HTMLVideoElement if offline VideoDecoder demux isn't available (e.g. WebM/MKV/video-ad)
    if (videoUrl && !offlineDemux) {
      const v = document.createElement("video");
      v.src = videoUrl;
      v.crossOrigin = "anonymous";
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          v.removeEventListener("canplay", onReady);
          v.removeEventListener("loadeddata", onReady);
          resolve();
        };
        v.addEventListener("canplay", onReady, { once: true });
        v.addEventListener("loadeddata", onReady, { once: true });
        v.onerror = () => reject(new Error("Cannot load video for export"));
      });
      hiddenVideo = v;
    }

    throwIfAborted(signal);

    const probedSize =
      offlineDemux && offlineDemux.displayWidth > 0 && offlineDemux.displayHeight > 0
        ? { width: offlineDemux.displayWidth, height: offlineDemux.displayHeight }
        : hiddenVideo && hiddenVideo.videoWidth > 0 && hiddenVideo.videoHeight > 0
        ? { width: hiddenVideo.videoWidth, height: hiddenVideo.videoHeight }
        : sourceVideoSize;

    const totalDuration =
      offlineDemux && offlineDemux.durationSec > 0.5
        ? offlineDemux.durationSec
        : hiddenVideo && Number.isFinite(hiddenVideo.duration) && hiddenVideo.duration > 0.5
        ? hiddenVideo.duration
        : Math.max(2, duration);

    const renderDims = resolveRenderDimensions(
      platformFormat,
      resolutionTier,
      probedSize?.width,
      probedSize?.height
    );
    const platInfo = PLATFORM_PRESETS[renderDims.resolvedPlatform];
    const targetW = renderDims.width;
    const targetH = renderDims.height;

    reportStatus(
      `⚡ កំពុង Render ${platInfo.label} ${tierInfo.label} ${targetW}×${targetH}...`
    );

    const maxCaptureEdge = 1920;
    const longestTarget = Math.max(targetW, targetH);
    const captureRatio = longestTarget > maxCaptureEdge ? maxCaptureEdge / longestTarget : 1;
    const even = (n: number) => {
      const r = Math.round(n);
      return r % 2 === 0 ? r : r + 1;
    };
    const canvasW = even(targetW * captureRatio);
    const canvasH = even(targetH * captureRatio);
    const unit = Math.min(canvasW, canvasH) / 1080;

    canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D unavailable");

    // Pre-sort cues once for O(1) amortized lookup
    const sortedCues = [...cues].sort((a, b) => a.startSec - b.startSec);
    let cueCursor = 0;

    const findCueAtTime = (sec: number): DramaCue | undefined => {
      const len = sortedCues.length;
      if (len === 0) return undefined;
      if (cueCursor >= len || sortedCues[cueCursor].startSec > sec) {
        cueCursor = 0;
      }
      while (cueCursor < len && sortedCues[cueCursor].endSec < sec) {
        cueCursor++;
      }
      const cand = sortedCues[cueCursor];
      if (cand && sec >= cand.startSec && sec <= cand.endSec) return cand;
      return undefined;
    };

    // Per-chunk & classic subtitle measurement caches (eliminates 95% of ctx.measureText calls)
    const kineticMeasureCache = new Map<
      string,
      {
        items: Array<{
          w: { text: string; leadingSpace: string };
          wi: number;
          leadW: number;
          textW: number;
        }>;
        sum: number;
        bFont: string;
        aFont: string;
      }
    >();
    const classicLineCache = new Map<
      string,
      { visibleLines: string[]; maxLineW: number }
    >();

    const drawOverlaysAtTime = (elapsedSec: number) => {
      if (canvas && textMaskConfig?.enabled) {
        drawTextMaskOnCanvas(ctx, canvas, canvasW, canvasH, textMaskConfig);
      }

      drawLogoOnCanvas(ctx, logoConfig, loadedLogoImg, canvasW, canvasH, elapsedSec);
      const activeAdMedia: AdMediaSource =
        loadedAdVideo ||
        (loadedAdGifFrames
          ? pickGifFrameAtTime(loadedAdGifFrames, elapsedSec)
          : loadedAdImg);
      drawAdBannerOnCanvas(ctx, adBannerConfig, activeAdMedia, canvasW, canvasH, elapsedSec);

      const activeCue = showSubtitles ? findCueAtTime(elapsedSec) : null;
      if (activeCue) {
        const subX = (subtitleTransform.xPct / 100) * canvasW;
        const subY = (subtitleTransform.yPct / 100) * canvasH;
        const maxBoxW = canvasW * 0.9;

        const kf =
          subtitleStyle === "kinetic"
            ? resolveActiveKineticFrame(
                activeCue,
                elapsedSec,
                waveformPeaks,
                peaksPerSec
              )
            : null;

        ctx.save();
        ctx.translate(subX, subY);
        ctx.scale(subtitleTransform.scale, subtitleTransform.scale);

        ctx.textAlign = "center";
        ctx.font = `600 ${Math.round(26 * unit)}px 'Kantumruy Pro', sans-serif`;
        ctx.fillStyle = "#FCD34D";
        const hasKhmer = Boolean(activeCue.khmerText?.trim());
        const hasZh = Boolean(
          showBilingual && hasKhmer && (kf ? kf.chunk.chineseSlice : activeCue.chineseText)
        );
        ctx.fillText(activeCue.speakerName, 0, (hasZh ? -62 : -44) * unit);

        if (kf) {
          if (showBilingual && hasKhmer && kf.chunk.chineseSlice) {
            ctx.font = `500 ${Math.round(28 * unit)}px sans-serif`;
            ctx.fillStyle = "rgba(226, 232, 240, 0.92)";
            ctx.fillText(kf.chunk.chineseSlice, 0, -22 * unit, maxBoxW);
          }

          const kKey = `${activeCue.id}:${kf.chunk.index}:${kf.activeWordIndex}:${maxBoxW.toFixed(0)}`;
          let measured = kineticMeasureCache.get(kKey);
          if (!measured) {
            let baseSize = Math.round(46 * unit);
            let activeSize = Math.round(52 * unit);
            const measureWords = (bSize: number, aSize: number) => {
              const bFont = `700 ${bSize}px 'Kantumruy Pro', sans-serif`;
              const aFont = `800 ${aSize}px 'Kantumruy Pro', sans-serif`;
              const items = kf.chunk.words.map((w, wi) => {
                ctx.font = wi === kf.activeWordIndex ? aFont : bFont;
                const leadW = w.leadingSpace ? ctx.measureText(w.leadingSpace).width : 0;
                const textW = ctx.measureText(w.text).width;
                return { w, wi, leadW, textW };
              });
              const sum = items.reduce((acc, m) => acc + m.leadW + m.textW, 0);
              return { items, sum, bFont, aFont };
            };
            measured = measureWords(baseSize, activeSize);
            if (measured.sum > maxBoxW * 0.88) {
              const shrink = (maxBoxW * 0.88) / measured.sum;
              baseSize = Math.max(18, Math.round(baseSize * shrink));
              activeSize = Math.max(20, Math.round(activeSize * shrink));
              measured = measureWords(baseSize, activeSize);
            }
            if (kineticMeasureCache.size > 240) kineticMeasureCache.clear();
            kineticMeasureCache.set(kKey, measured);
          }

          const boxPadX = 88 * unit;
          const boxW = Math.min(maxBoxW, measured.sum + boxPadX * 2);
          const boxY = (hasZh ? -2 : -20) * unit;
          const boxH = 84 * unit;

          drawFeatheredBackdrop(
            ctx,
            boxW,
            boxY,
            boxH,
            subtitleBg.color,
            subtitleBg.opacity,
            unit
          );

          let cursorX = -measured.sum / 2;
          const baseY = boxY + 56 * unit;
          ctx.textAlign = "left";
          ctx.lineJoin = "round";
          for (const m of measured.items) {
            cursorX += m.leadW;
            const isCur = m.wi === kf.activeWordIndex;
            const isSpoken = m.wi < kf.activeWordIndex;
            ctx.font = isCur ? measured.aFont : measured.bFont;
            const bounceOffset = isCur ? -(6 + kf.voiceEnergy * 4) * unit : 0;
            const drawY = baseY + bounceOffset;

            ctx.strokeStyle = isCur ? "rgba(120, 53, 15, 0.88)" : "rgba(0, 0, 0, 0.88)";
            ctx.lineWidth = (isCur ? 5.5 : 4) * unit;
            ctx.strokeText(m.w.text, cursorX, drawY);

            ctx.fillStyle = isCur
              ? "#FCD34D"
              : isSpoken
              ? "#FFFFFF"
              : "rgba(255, 255, 255, 0.78)";
            ctx.fillText(m.w.text, cursorX, drawY);
            cursorX += m.textW;
          }
          ctx.textAlign = "center";
        } else {
          if (showBilingual && hasKhmer && activeCue.chineseText) {
            ctx.font = `500 ${Math.round(30 * unit)}px sans-serif`;
            ctx.fillStyle = "rgba(226, 232, 240, 0.92)";
            ctx.fillText(activeCue.chineseText, 0, -18 * unit, maxBoxW);
          }

          const khFont = `700 ${Math.round(44 * unit)}px 'Kantumruy Pro', sans-serif`;
          ctx.font = khFont;
          const cKey = `${activeCue.id}:${maxBoxW.toFixed(0)}:${activeCue.khmerText || activeCue.chineseText}`;
          let cLayout = classicLineCache.get(cKey);
          if (!cLayout) {
            const khLines = wrapTextLines(
              ctx,
              activeCue.khmerText || activeCue.chineseText,
              maxBoxW * 0.88
            );
            const visibleLines = khLines.slice(0, 2);
            const maxLineW = Math.max(
              200 * unit,
              ...visibleLines.map((ln) => ctx.measureText(ln).width)
            );
            cLayout = { visibleLines, maxLineW };
            if (classicLineCache.size > 160) classicLineCache.clear();
            classicLineCache.set(cKey, cLayout);
          }
          const startY = (hasZh ? 34 : 16) * unit;
          const lineStep = 56 * unit;
          drawFeatheredBackdrop(
            ctx,
            Math.min(maxBoxW, cLayout.maxLineW + 150 * unit),
            startY - 44 * unit,
            cLayout.visibleLines.length * lineStep + 20 * unit,
            subtitleBg.color,
            subtitleBg.opacity,
            unit
          );

          ctx.lineJoin = "round";
          ctx.strokeStyle = "rgba(0,0,0,0.9)";
          ctx.lineWidth = 4.5 * unit;
          ctx.fillStyle = "#FFFFFF";
          cLayout.visibleLines.forEach((line, idx) => {
            const ly = startY + idx * lineStep;
            ctx.strokeText(line, 0, ly);
            ctx.fillText(line, 0, ly);
          });
        }

        ctx.restore();
      }
    };

    const drawSceneAtTime = (
      elapsedSec: number,
      overrideFrame?: {
        source: CanvasImageSource;
        w: number;
        h: number;
        rotationDeg: number;
      }
    ) => {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, canvasW, canvasH);

      if (overrideFrame) {
        drawMediaWithFit(
          ctx,
          overrideFrame.source,
          overrideFrame.w,
          overrideFrame.h,
          canvasW,
          canvasH,
          videoFitMode,
          1,
          overrideFrame.rotationDeg
        );
      } else if (hiddenVideo) {
        drawMediaWithFit(
          ctx,
          hiddenVideo,
          hiddenVideo.videoWidth || canvasW,
          hiddenVideo.videoHeight || canvasH,
          canvasW,
          canvasH,
          videoFitMode,
          1
        );
      } else if (loadedSlides.length > 0) {
        const slide =
          loadedSlides.find(
            (s) => elapsedSec >= s.startSec && elapsedSec < s.endSec
          ) || loadedSlides[loadedSlides.length - 1];
        if (slide?.img.complete && slide.img.naturalWidth > 0) {
          const p =
            (elapsedSec - slide.startSec) /
            Math.max(1, slide.endSec - slide.startSec);
          drawMediaWithFit(
            ctx,
            slide.img,
            slide.img.naturalWidth,
            slide.img.naturalHeight,
            canvasW,
            canvasH,
            videoFitMode,
            1 + p * 0.05
          );
        }
      }

      drawOverlaysAtTime(elapsedSec);
    };

    // Trim dead leading/trailing digital silence (< -42dB)
    const trimAudioBufferSilence = (
      ctxLike: BaseAudioContext,
      buf: AudioBuffer
    ): AudioBuffer => {
      const sr = buf.sampleRate;
      const len = buf.length;
      const minKeep = Math.ceil(sr * 0.25);
      if (len <= minKeep) return buf;

      const ch0 = buf.getChannelData(0);
      const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
      const threshold = 0.008;

      let first = -1;
      for (let i = 0; i < len; i++) {
        const amp = ch1 ? Math.max(Math.abs(ch0[i]), Math.abs(ch1[i])) : Math.abs(ch0[i]);
        if (amp >= threshold) {
          first = i;
          break;
        }
      }
      if (first === -1) return buf;

      let last = first;
      for (let i = len - 1; i >= first; i--) {
        const amp = ch1 ? Math.max(Math.abs(ch0[i]), Math.abs(ch1[i])) : Math.abs(ch0[i]);
        if (amp >= threshold) {
          last = i;
          break;
        }
      }

      const startIdx = Math.max(0, first - Math.round(sr * 0.015));
      const endIdx = Math.min(len, last + 1 + Math.round(sr * 0.025));
      const kept = endIdx - startIdx;
      if (kept < minKeep || (startIdx === 0 && endIdx === len)) return buf;

      const out = ctxLike.createBuffer(buf.numberOfChannels, kept, sr);
      for (let c = 0; c < buf.numberOfChannels; c++) {
        out.getChannelData(c).set(buf.getChannelData(c).subarray(startIdx, endIdx));
      }
      return out;
    };

    // Pre-mix all audio offline at 48kHz in parallel (direct PCM WAV fast-path + no double video fetch!)
    const renderOfflineMixedAudio = async (): Promise<AudioBuffer | null> => {
      const sampleRate = 48000;
      const frameCount = Math.max(1, Math.ceil(totalDuration * sampleRate));
      const offline = new OfflineAudioContext(2, frameCount, sampleRate);
      let hasAnyAudio = false;

      const bgTask = (async () => {
        if (useBgmOnly && bgmAudioUrl && originalVolume > 0.005) {
          try {
            const bgmArr = await (await fetch(bgmAudioUrl, { signal })).arrayBuffer();
            const bgmBytes = new Uint8Array(bgmArr);
            const bgmBuf =
              tryDecodePcmWavDirect(offline, bgmBytes) ||
              (await offline.decodeAudioData(bgmArr));
            const bgmSrc = offline.createBufferSource();
            bgmSrc.buffer = bgmBuf;
            const gain = offline.createGain();
            gain.gain.value = originalVolume;
            bgmSrc.connect(gain).connect(offline.destination);
            bgmSrc.start(0);
            hasAnyAudio = true;
          } catch (err) {
            if (isAbortError(err)) throw err;
          }
        } else if (videoUrl && (!useBgmOnly || !bgmAudioUrl) && originalVolume > 0.005) {
          try {
            const vidArr = videoArrayBuffer
              ? videoArrayBuffer.slice(0)
              : await (await fetch(videoUrl, { signal })).arrayBuffer();
            let origBuf: AudioBuffer | null = null;
            try {
              origBuf = await offline.decodeAudioData(vidArr.slice(0));
            } catch {
              const wavResult = await fetchBinarySafe(
                "/api/audio/extract-wav",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/octet-stream" },
                  body: vidArr,
                  signal,
                },
                {
                  expectedKind: "wav",
                  maxRetries: 1,
                  fallbackError: "មិនអាចដកស្រង់សំឡេង WAV ពីវីដេអូបានទេ",
                }
              );
              origBuf =
                tryDecodePcmWavDirect(offline, wavResult.bytes) ||
                (await offline.decodeAudioData(wavResult.bytes.buffer.slice(0)));
            }
            if (origBuf) {
              const origSrc = offline.createBufferSource();
              origSrc.buffer = origBuf;
              const origGain = offline.createGain();
              origGain.gain.value = originalVolume;
              origSrc.connect(origGain).connect(offline.destination);
              origSrc.start(0);
              hasAnyAudio = true;
            }
          } catch (err) {
            if (isAbortError(err)) throw err;
          }
        }
      })();

      const dubTask = (async () => {
        if (dubVolume <= 0.005 || dubbedCues.length === 0) return;
        const dubGain = offline.createGain();
        dubGain.gain.value = dubVolume;
        dubGain.connect(offline.destination);

        const sortedDubs = [...dubbedCues]
          .filter((c) => Boolean(c.dubAudioBase64) && c.startSec < totalDuration)
          .sort((a, b) => a.startSec - b.startSec);

        const decodedEntries = await Promise.all(
          sortedDubs.map(async (cue, i) => {
            throwIfAborted(signal);
            if (!cue.dubAudioBase64) return null;
            try {
              const bin = atob(cue.dubAudioBase64);
              const bytes = new Uint8Array(bin.length);
              for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
              const rawBuf =
                tryDecodePcmWavDirect(offline, bytes) ||
                (await offline.decodeAudioData(bytes.buffer.slice(0)));
              const audioBuf = trimAudioBufferSilence(offline, rawBuf);
              return { cue, i, audioBuf };
            } catch {
              return null;
            }
          })
        );

        for (const entry of decodedEntries) {
          if (!entry) continue;
          const { cue, i, audioBuf } = entry;
          const src = offline.createBufferSource();
          src.buffer = audioBuf;

          const cueDur = Math.max(0.4, cue.endSec - cue.startSec);
          const nextStart =
            i < sortedDubs.length - 1 ? sortedDubs[i + 1].startSec : totalDuration;
          const maxSlot = Math.max(cueDur, nextStart - cue.startSec - 0.04);

          let rate = 1.0;
          if (cue.fitToCue && audioBuf.duration > 0) {
            rate = Math.min(1.65, Math.max(0.92, audioBuf.duration / cueDur));
            src.playbackRate.value = rate;
          }

          const playedDur = audioBuf.duration / rate;
          const cueEnv = offline.createGain();
          cueEnv.gain.setValueAtTime(1, cue.startSec);
          if (cue.fitToCue && playedDur > maxSlot + 0.03) {
            const fadeEnd = Math.min(totalDuration, cue.startSec + maxSlot);
            const fadeStart = Math.max(cue.startSec, fadeEnd - 0.025);
            cueEnv.gain.setValueAtTime(1, fadeStart);
            cueEnv.gain.linearRampToValueAtTime(0, fadeEnd);
          }

          src.connect(cueEnv).connect(dubGain);
          src.start(cue.startSec);
          hasAnyAudio = true;
        }
      })();

      await Promise.all([bgTask, dubTask]);
      if (!hasAnyAudio) return null;
      return offline.startRendering();
    };

    const fps = 30;
    const targetBitrate =
      resolutionTier === "hd"
        ? renderSpeed === "turbo"
          ? 5_000_000
          : 6_500_000
        : renderSpeed === "turbo"
        ? 9_000_000
        : 12_000_000;

    // Probe VideoEncoder configs AND verify AudioEncoder works end-to-end before rendering
    const probeVideoConfigs = async (): Promise<VideoEncoderConfig[]> => {
      if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
        return [];
      }
      const codecCandidates =
        canvasW <= 1280 && canvasH <= 1280
          ? ["avc1.4d002a", "avc1.64002a", "avc1.42E028", "avc1.42001f"]
          : ["avc1.4d002a", "avc1.64002a", "avc1.42E028", "avc1.640032"];
      const accelModes: HardwareAcceleration[] = [
        "no-preference",
        "prefer-hardware",
        "prefer-software",
      ];
      const candidates: VideoEncoderConfig[] = [];
      for (const hardwareAcceleration of accelModes) {
        for (const codec of codecCandidates) {
          candidates.push({
            codec,
            width: canvasW,
            height: canvasH,
            bitrate: targetBitrate,
            framerate: fps,
            hardwareAcceleration,
            avc: { format: "avc" },
          });
        }
      }
      const results = await Promise.all(
        candidates.map(async (cfg) => {
          try {
            const sup = await VideoEncoder.isConfigSupported(cfg);
            return sup.supported ? sup.config || cfg : null;
          } catch {
            return null;
          }
        })
      );
      const picked: VideoEncoderConfig[] = [];
      const seenAccels = new Set<string>();
      for (const resolved of results) {
        if (!resolved) continue;
        const accelKey = String(resolved.hardwareAcceleration || "default");
        if (!seenAccels.has(accelKey)) {
          seenAccels.add(accelKey);
          picked.push(resolved);
          if (picked.length >= 3) break;
        }
      }
      return picked;
    };

    const exactDimensions = canvasW === targetW && canvasH === targetH;
    const probeAudioConfig = async (): Promise<AudioEncoderConfig | null> => {
      if (
        !exactDimensions ||
        typeof AudioEncoder === "undefined" ||
        typeof AudioData === "undefined"
      ) {
        return null;
      }
      try {
        const aCfg: AudioEncoderConfig = {
          codec: "mp4a.40.2",
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 192_000,
        };
        const aSup = await AudioEncoder.isConfigSupported(aCfg);
        if (!aSup.supported) return null;
        const resolvedCfg = aSup.config || aCfg;

        // Dry-run 1 silent frame (1024 samples) so broken OS AAC encoders are caught at 0%, never at 88%!
        let emitted = false;
        let testErr: Error | null = null;
        const testEnc = new AudioEncoder({
          output: () => {
            emitted = true;
          },
          error: (e) => {
            testErr = e instanceof Error ? e : new Error("AudioEncoder error");
          },
        });
        try {
          testEnc.configure(resolvedCfg);
          const silence = new Float32Array(1024 * 2);
          const frame = new AudioData({
            format: "f32-planar",
            sampleRate: 48000,
            numberOfFrames: 1024,
            numberOfChannels: 2,
            timestamp: 0,
            data: silence,
          });
          testEnc.encode(frame);
          frame.close();
          await Promise.race([
            testEnc.flush(),
            new Promise<never>((_, rej) =>
              window.setTimeout(() => rej(new Error("AudioEncoder probe timeout")), 2500)
            ),
          ]);
          if (testErr || !emitted) return null;
          return resolvedCfg;
        } finally {
          try {
            if (testEnc.state !== "closed") testEnc.close();
          } catch {
            // ignore
          }
        }
      } catch {
        return null;
      }
    };

    reportProgress(4);
    reportStatus(
      offlineDemux || !videoUrl
        ? `⚡ កំពុងច្របាច់សំឡេង & Render MP4 ល្បឿនរន្ទះបាញ់ (${fps}fps Offline GPU)...`
        : `⚡ កំពុងច្របាច់សំឡេង & Render MP4 (${fps}fps H.264)...`
    );

    const [videoEncoderConfigs, initialAudioConfig, mixedAudioBufInitial] =
      await Promise.all([
        probeVideoConfigs(),
        probeAudioConfig(),
        renderOfflineMixedAudio(),
      ]);

    let mixedAudioBuf: AudioBuffer | null = mixedAudioBufInitial;
    throwIfAborted(signal);
    reportProgress(10);

    const flushEncoderWithTimeout = async (
      encoder: { flush: () => Promise<void>; state: CodecState; encodeQueueSize?: number; decodeQueueSize?: number },
      getError: () => Error | null,
      stallTimeoutMs: number,
      label: string
    ): Promise<void> => {
      const err = getError();
      if (err) throw err;
      if (encoder.state === "closed") return;

      let lastQueue =
        typeof encoder.encodeQueueSize === "number"
          ? encoder.encodeQueueSize
          : typeof encoder.decodeQueueSize === "number"
          ? encoder.decodeQueueSize
          : 0;
      let lastAdvanceAt = performance.now();
      let poll = 0;
      let onAbortRef: (() => void) | null = null;
      try {
        await Promise.race([
          encoder.flush(),
          new Promise<never>((_, reject) => {
            poll = window.setInterval(() => {
              const asyncErr = getError();
              if (asyncErr) {
                reject(asyncErr);
                return;
              }
              const curQueue =
                typeof encoder.encodeQueueSize === "number"
                  ? encoder.encodeQueueSize
                  : typeof encoder.decodeQueueSize === "number"
                  ? encoder.decodeQueueSize
                  : 0;
              if (curQueue < lastQueue) {
                lastQueue = curQueue;
                lastAdvanceAt = performance.now();
              } else if (performance.now() - lastAdvanceAt >= stallTimeoutMs) {
                reject(new Error(`${label} flush timeout`));
              }
            }, 150);
            onAbortRef = () => {
              reject(new DOMException("Render cancelled", "AbortError"));
            };
            signal?.addEventListener("abort", onAbortRef, { once: true });
          }),
        ]);
      } finally {
        if (poll) window.clearInterval(poll);
        if (onAbortRef) signal?.removeEventListener("abort", onAbortRef);
      }
    };

    let finalBlob: Blob | null = null;
    let finalExt: "mp4" | "webm" = "mp4";

    if (videoEncoderConfigs.length > 0) {
      let useClientAac = Boolean(initialAudioConfig && mixedAudioBuf);
      const chosenAudioConfig = initialAudioConfig;

      const runWebCodecsMux = async (
        videoConfig: VideoEncoderConfig,
        embedAac: boolean,
        allowOfflineVideoDecoder: boolean
      ): Promise<Uint8Array> => {
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: {
            codec: "avc",
            width: canvasW,
            height: canvasH,
          },
          audio:
            embedAac && mixedAudioBuf
              ? {
                  codec: "aac",
                  numberOfChannels: 2,
                  sampleRate: mixedAudioBuf.sampleRate,
                }
              : undefined,
          fastStart: "in-memory",
          firstTimestampBehavior: "offset",
        });

        let encoderError: Error | null = null;
        const videoEncoder = new VideoEncoder({
          output: (chunk, meta) => {
            try {
              muxer.addVideoChunk(chunk, meta);
            } catch (muxErr) {
              if (!encoderError) {
                encoderError =
                  muxErr instanceof Error ? muxErr : new Error("Mux video chunk error");
              }
            }
          },
          error: (err) => {
            encoderError =
              err instanceof Error ? err : new Error("VideoEncoder error");
          },
        });
        videoEncoder.configure(videoConfig);

        let audioEncoder: AudioEncoder | null = null;
        let videoDecoder: VideoDecoder | null = null;
        const safeCleanupEncoders = () => {
          try {
            if (videoDecoder && videoDecoder.state !== "closed") {
              videoDecoder.close();
            }
          } catch {
            // ignore
          }
          try {
            if (videoEncoder.state !== "closed") videoEncoder.close();
          } catch {
            // ignore
          }
          try {
            if (audioEncoder && audioEncoder.state !== "closed") {
              audioEncoder.close();
            }
          } catch {
            // ignore
          }
        };

        try {
          let audioSampleOffset = 0;
          let encodeAudioUpToSec: (targetSec: number) => Promise<void> = async () => {};

          if (embedAac && mixedAudioBuf && chosenAudioConfig) {
            const aEnc = new AudioEncoder({
              output: (chunk, meta) => {
                try {
                  muxer.addAudioChunk(chunk, meta);
                } catch (muxErr) {
                  if (!encoderError) {
                    encoderError =
                      muxErr instanceof Error
                        ? muxErr
                        : new Error("AudioEncoder mux chunk error");
                  }
                }
              },
              error: (err) => {
                encoderError =
                  err instanceof Error ? err : new Error("AudioEncoder error");
              },
            });
            aEnc.configure(chosenAudioConfig);
            audioEncoder = aEnc;

            const sr = mixedAudioBuf.sampleRate;
            const totalSmp = mixedAudioBuf.length;
            const ch0 = mixedAudioBuf.getChannelData(0);
            const ch1 =
              mixedAudioBuf.numberOfChannels > 1
                ? mixedAudioBuf.getChannelData(1)
                : ch0;
            const chunkSamples = 8192;

            let targetAudioSmp = 0;
            let audioDrainPromise: Promise<void> | null = null;

            encodeAudioUpToSec = async (targetSec: number) => {
              targetAudioSmp = Math.max(
                targetAudioSmp,
                Math.min(totalSmp, Math.ceil(targetSec * sr))
              );
              if (audioDrainPromise) {
                return audioDrainPromise;
              }
              audioDrainPromise = (async () => {
                let pushed = 0;
                while (audioSampleOffset < targetAudioSmp) {
                  throwIfAborted(signal);
                  if (encoderError) throw encoderError;
                  if (aEnc.encodeQueueSize > 16) {
                    await new Promise<void>((r) => {
                      const t = window.setTimeout(r, 4);
                      aEnc.ondequeue = () => {
                        window.clearTimeout(t);
                        aEnc.ondequeue = null;
                        r();
                      };
                    });
                  }
                  const count = Math.min(chunkSamples, totalSmp - audioSampleOffset);
                  const planar = new Float32Array(count * 2);
                  planar.set(ch0.subarray(audioSampleOffset, audioSampleOffset + count), 0);
                  planar.set(ch1.subarray(audioSampleOffset, audioSampleOffset + count), count);
                  const audioData = new AudioData({
                    format: "f32-planar",
                    sampleRate: sr,
                    numberOfFrames: count,
                    numberOfChannels: 2,
                    timestamp: Math.round((audioSampleOffset / sr) * 1_000_000),
                    data: planar,
                  });
                  aEnc.encode(audioData);
                  audioData.close();
                  audioSampleOffset += count;
                  pushed++;
                  if (pushed % 16 === 0) {
                    await yieldZeroDelay();
                  }
                }
              })().finally(() => {
                audioDrainPromise = null;
              });
              return audioDrainPromise;
            };

            await encodeAudioUpToSec(0.5);
          }

          const frameDurUs = Math.round(1_000_000 / fps);
          const keyInterval = fps * 2;
          let lastAudioInterleaveSec = 0;

          if (!videoUrl) {
            // Pure offline slideshow rendering — 15x–40x faster than real-time!
            const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
            for (let f = 0; f < totalFrames; f++) {
              throwIfAborted(signal);
              if (encoderError) throw encoderError;
              const t = Math.min(totalDuration, f / fps);
              drawSceneAtTime(t);

              if (videoEncoder.encodeQueueSize >= 6) {
                await waitForCodecDrain(null, videoEncoder, signal, () => encoderError);
              }

              const activeCanvas = canvas;
              if (!activeCanvas) throw new Error("Canvas 2D unavailable");
              const wf = new VideoFrame(activeCanvas, {
                timestamp: Math.round(t * 1_000_000),
                duration: frameDurUs,
              });
              videoEncoder.encode(wf, { keyFrame: f % keyInterval === 0 });
              wf.close();

              if (t - lastAudioInterleaveSec >= 0.48) {
                lastAudioInterleaveSec = t;
                await encodeAudioUpToSec(t + 0.5);
              }

              if (f % 10 === 0) {
                reportProgress(10 + Math.round(((f + 1) / totalFrames) * 76));
              }
              if (f % 24 === 0) {
                await yieldZeroDelay();
              }
            }
            await encodeAudioUpToSec(totalDuration + 1);
          } else if (allowOfflineVideoDecoder && offlineDemux) {
            // LIGHTNING PATH: Offline Hardware VideoDecoder -> Canvas -> VideoEncoder (5x–25x Real-Time!)
            const demux = offlineDemux;
            let decoderError: Error | null = null;
            let firstFrameTsUs: number | null = null;
            let lastEncodedTsUs = -1_000_000;
            let encodedCount = 0;
            const minFrameStepUs = 26_000;

            const dec = new VideoDecoder({
              output: (decodedFrame: VideoFrame) => {
                try {
                  if (signal?.aborted || encoderError || decoderError) return;
                  if (firstFrameTsUs === null) {
                    firstFrameTsUs = decodedFrame.timestamp;
                  }
                  const normTsUs = Math.max(0, decodedFrame.timestamp - firstFrameTsUs);
                  if (encodedCount > 0 && normTsUs - lastEncodedTsUs < minFrameStepUs) {
                    return;
                  }
                  lastEncodedTsUs = normTsUs;
                  const elapsedSec = Math.min(totalDuration, normTsUs / 1_000_000);

                  drawSceneAtTime(elapsedSec, {
                    source: decodedFrame,
                    w: demux.displayWidth,
                    h: demux.displayHeight,
                    rotationDeg: demux.rotationDeg,
                  });

                  const activeCanvas = canvas;
                  if (!activeCanvas) return;
                  const outFrame = new VideoFrame(activeCanvas, {
                    timestamp: normTsUs,
                    duration:
                      decodedFrame.duration && decodedFrame.duration > 0
                        ? decodedFrame.duration
                        : frameDurUs,
                  });
                  videoEncoder.encode(outFrame, {
                    keyFrame: encodedCount % keyInterval === 0,
                  });
                  outFrame.close();
                  encodedCount++;

                  if (elapsedSec - lastAudioInterleaveSec >= 0.48) {
                    lastAudioInterleaveSec = elapsedSec;
                    void encodeAudioUpToSec(elapsedSec + 0.5).catch((err) => {
                      if (!isAbortError(err) && !encoderError) {
                        encoderError = err instanceof Error ? err : new Error("AudioEncoder error");
                      }
                    });
                  }

                  if (encodedCount % 6 === 0) {
                    reportProgress(
                      10 + Math.min(76, Math.round((elapsedSec / totalDuration) * 76))
                    );
                  }
                } finally {
                  decodedFrame.close();
                }
              },
              error: (err: DOMException) => {
                decoderError =
                  err instanceof Error ? err : new Error("VideoDecoder error");
              },
            });
            videoDecoder = dec;
            dec.configure(demux.decoderConfig);

            let seenKeyframe = false;
            const samples = demux.samples;
            for (let i = 0; i < samples.length; i++) {
              throwIfAborted(signal);
              if (decoderError || encoderError) {
                throw decoderError || encoderError;
              }
              const s = samples[i];
              if (!seenKeyframe) {
                if (!s.is_sync) continue;
                seenKeyframe = true;
              }
              if (dec.decodeQueueSize >= 6 || videoEncoder.encodeQueueSize >= 6) {
                await waitForCodecDrain(
                  dec,
                  videoEncoder,
                  signal,
                  () => decoderError || encoderError
                );
                if (decoderError || encoderError) {
                  throw decoderError || encoderError;
                }
              }
              const tsUs = Math.round((s.cts * 1_000_000) / s.timescale);
              const durUs = Math.max(
                1,
                Math.round((s.duration * 1_000_000) / s.timescale)
              );
              dec.decode(
                new EncodedVideoChunk({
                  type: s.is_sync ? "key" : "delta",
                  timestamp: tsUs,
                  duration: durUs,
                  data: s.data,
                })
              );
              if (i % 24 === 0) {
                await yieldZeroDelay();
              }
            }

            await flushEncoderWithTimeout(
              dec,
              () => decoderError || encoderError,
              25000,
              "VideoDecoder"
            );
            dec.close();
            videoDecoder = null;

            if (encodedCount === 0) {
              throw new Error("Offline VideoDecoder produced 0 frames");
            }
            await encodeAudioUpToSec(totalDuration + 1);
          } else {
            // Fallback HTMLVideoElement playback path for non-MP4/unsupported codecs
            if (!hiddenVideo && videoUrl) {
              const v = document.createElement("video");
              v.src = videoUrl;
              v.crossOrigin = "anonymous";
              v.muted = true;
              v.playsInline = true;
              v.preload = "auto";
              await new Promise<void>((resolve, reject) => {
                const onReady = () => {
                  v.removeEventListener("canplay", onReady);
                  v.removeEventListener("loadeddata", onReady);
                  resolve();
                };
                v.addEventListener("canplay", onReady, { once: true });
                v.addEventListener("loadeddata", onReady, { once: true });
                v.onerror = () => reject(new Error("Cannot load video for export"));
              });
              hiddenVideo = v;
            }

            const hv = hiddenVideo as VideoWithRVFC;
            const seekToZero = async (vid: HTMLVideoElement) => {
              vid.pause();
              if (Math.abs(vid.currentTime) > 0.005 || vid.seeking) {
                await new Promise<void>((res) => {
                  const done = () => {
                    window.clearTimeout(tId);
                    res();
                  };
                  const tId = window.setTimeout(done, 1500);
                  vid.addEventListener("seeked", done, { once: true });
                  vid.currentTime = 0;
                });
              }
            };

            await seekToZero(hv);
            if (loadedAdVideo) {
              await seekToZero(loadedAdVideo);
              loadedAdVideo.playbackRate = 1.0;
            }
            hv.playbackRate = 1.0;

            drawSceneAtTime(0);
            if (!canvas) throw new Error("Canvas 2D unavailable");
            {
              const vf0 = new VideoFrame(canvas, {
                timestamp: 0,
                duration: frameDurUs,
              });
              videoEncoder.encode(vf0, { keyFrame: true });
              vf0.close();
            }

            await new Promise<void>((resolve, reject) => {
              let finished = false;
              let lastTsUs = 0;
              let frameIdx = 1;
              let rvfcHandle = 0;
              let rafHandle = 0;
              const minFrameStepUs = 26_000;
              const safetyMs = Math.max(20000, totalDuration * 3500 + 20000);
              const safetyTimer = window.setTimeout(() => finish(), safetyMs);

              const cleanup = () => {
                window.clearTimeout(safetyTimer);
                hv.removeEventListener("ended", finish);
                signal?.removeEventListener("abort", onAbort);
                if (rvfcHandle && hv.cancelVideoFrameCallback) {
                  hv.cancelVideoFrameCallback(rvfcHandle);
                }
                if (rafHandle) cancelAnimationFrame(rafHandle);
              };

              const finish = () => {
                if (finished) return;
                finished = true;
                cleanup();
                resolve();
              };

              const onAbort = () => {
                if (finished) return;
                finished = true;
                cleanup();
                reject(new DOMException("Render cancelled", "AbortError"));
              };

              signal?.addEventListener("abort", onAbort, { once: true });
              hv.addEventListener("ended", finish, { once: true });

              const encodeAtTime = (mediaSec: number) => {
                if (finished) return;
                if (signal?.aborted) {
                  onAbort();
                  return;
                }
                if (encoderError) {
                  finished = true;
                  cleanup();
                  reject(encoderError);
                  return;
                }

                if (videoEncoder.encodeQueueSize >= 8 && hv.playbackRate !== 0.5) {
                  hv.playbackRate = 0.5;
                  if (loadedAdVideo) loadedAdVideo.playbackRate = 0.5;
                } else if (videoEncoder.encodeQueueSize <= 3 && hv.playbackRate !== 1.0) {
                  hv.playbackRate = 1.0;
                  if (loadedAdVideo) loadedAdVideo.playbackRate = 1.0;
                }

                const clampedSec = Math.min(totalDuration, Math.max(0, mediaSec));
                const tsUs = Math.round(clampedSec * 1_000_000);
                if (tsUs - lastTsUs >= minFrameStepUs) {
                  lastTsUs = tsUs;
                  drawSceneAtTime(clampedSec);
                  if (!canvas) return;
                  const vf = new VideoFrame(canvas, {
                    timestamp: tsUs,
                    duration: frameDurUs,
                  });
                  videoEncoder.encode(vf, { keyFrame: frameIdx % keyInterval === 0 });
                  vf.close();
                  frameIdx++;

                  if (clampedSec - lastAudioInterleaveSec >= 0.48) {
                    lastAudioInterleaveSec = clampedSec;
                    void encodeAudioUpToSec(clampedSec + 0.5).catch((err) => {
                      if (!isAbortError(err) && !encoderError) {
                        encoderError =
                          err instanceof Error ? err : new Error("AudioEncoder error");
                      }
                    });
                  }

                  if (frameIdx % 4 === 0) {
                    reportProgress(
                      10 + Math.min(76, Math.round((clampedSec / totalDuration) * 76))
                    );
                  }
                }
                if (hv.ended || clampedSec >= totalDuration - 0.02) {
                  finish();
                }
              };

              if (typeof hv.requestVideoFrameCallback === "function") {
                const step = (_now: number, meta: VideoFrameCallbackMeta) => {
                  if (finished) return;
                  encodeAtTime(meta.mediaTime);
                  if (!finished && hv.requestVideoFrameCallback) {
                    rvfcHandle = hv.requestVideoFrameCallback(step);
                  }
                };
                rvfcHandle = hv.requestVideoFrameCallback(step);
              } else {
                const stepRaf = () => {
                  if (finished) return;
                  encodeAtTime(hv.currentTime);
                  if (!finished) rafHandle = requestAnimationFrame(stepRaf);
                };
                rafHandle = requestAnimationFrame(stepRaf);
              }

              if (loadedAdVideo) {
                void loadedAdVideo.play().catch(() => {});
              }
              void hv.play().catch((playErr) => {
                if (!finished) {
                  finished = true;
                  cleanup();
                  reject(
                    playErr instanceof Error ? playErr : new Error("Video playback failed")
                  );
                }
              });
            });

            hv.pause();
            hv.playbackRate = 1.0;
            if (loadedAdVideo) {
              loadedAdVideo.pause();
              loadedAdVideo.playbackRate = 1.0;
            }
            await encodeAudioUpToSec(totalDuration + 1);
          }

          throwIfAborted(signal);
          reportProgress(88, true);
          reportStatus("⚡ កំពុងបិទការបម្លែងវីដេអូ H.264...");
          await flushEncoderWithTimeout(
            videoEncoder,
            () => encoderError,
            30000,
            "VideoEncoder"
          );
          videoEncoder.close();

          if (audioEncoder) {
            reportProgress(94, true);
            reportStatus("⚡ កំពុងបិទការបម្លែងសំឡេង AAC...");
            await flushEncoderWithTimeout(
              audioEncoder,
              () => encoderError,
              20000,
              "AudioEncoder"
            );
            audioEncoder.close();
          }
          if (encoderError) throw encoderError;

          muxer.finalize();
          return new Uint8Array(target.buffer);
        } catch (err) {
          if (hiddenVideo) hiddenVideo.pause();
          if (loadedAdVideo) loadedAdVideo.pause();
          safeCleanupEncoders();
          throw err;
        }
      };

      const runWithFallback = async (
        cfg: VideoEncoderConfig,
        embedAac: boolean
      ): Promise<Uint8Array> => {
        if (offlineDemux && videoUrl) {
          try {
            return await runWebCodecsMux(cfg, embedAac, true);
          } catch (err) {
            if (isAbortError(err)) throw err;
            const msg = err instanceof Error ? err.message : "";
            // Only fall back to HTMLVideoElement if offline VideoDecoder itself failed
            if (!msg.includes("VideoDecoder")) {
              throw err;
            }
            offlineDemux = null;
          }
        }
        return runWebCodecsMux(cfg, embedAac, false);
      };

      for (let cfgIdx = 0; cfgIdx < videoEncoderConfigs.length; cfgIdx++) {
        const cfg = videoEncoderConfigs[cfgIdx];
        throwIfAborted(signal);
        let muxedWithAac = false;
        if (useClientAac) {
          try {
            const clientMp4Bytes = await runWithFallback(cfg, true);
            finalBlob = new Blob([clientMp4Bytes.slice().buffer], {
              type: "video/mp4",
            });
            muxedWithAac = true;
            reportProgress(100, true);
            break;
          } catch (err) {
            if (isAbortError(err)) throw err;
            const isAudioErr =
              err instanceof Error && err.message.includes("AudioEncoder");
            if (isAudioErr) {
              useClientAac = false;
              muxedWithAac = false;
            } else {
              // VideoEncoder failed — don't re-run the whole render without AAC on the same broken cfg; move to next cfg or MediaRecorder fallback
              continue;
            }
          }
        }

        if (!muxedWithAac) {
          let videoOnlyBytes: Uint8Array | null = null;
          try {
            throwIfAborted(signal);
            videoOnlyBytes = await runWithFallback(cfg, false);
          } catch (err) {
            if (isAbortError(err)) throw err;
            continue;
          }

          throwIfAborted(signal);
          if (exactDimensions && !mixedAudioBuf) {
            finalBlob = new Blob([videoOnlyBytes.slice().buffer], {
              type: "video/mp4",
            });
            videoOnlyBytes = null;
            finalExt = "mp4";
            break;
          }

          reportProgress(92, true);
          reportStatus(
            exactDimensions
              ? `⚡ កំពុងភ្ជាប់សំឡេង & បិទឯកសារ .MP4 (Zero Re-encode)...`
              : `⚡ កំពុងបង្កើនកម្រិតច្បាស់ ${tierInfo.label} (${targetW}×${targetH}) .MP4...`
          );

          let wavBytes: Uint8Array<ArrayBuffer> | null = mixedAudioBuf
            ? new Uint8Array(encodeAudioBufferToWav(mixedAudioBuf).buffer as ArrayBuffer)
            : new Uint8Array(0);
          const hadAudio = wavBytes.byteLength > 44;
          let packet: Uint8Array<ArrayBuffer> | null = new Uint8Array(
            4 + videoOnlyBytes.byteLength + wavBytes.byteLength
          );
          new DataView(packet.buffer).setUint32(0, videoOnlyBytes.byteLength, true);
          packet.set(videoOnlyBytes, 4);
          if (wavBytes.byteLength > 0) {
            packet.set(wavBytes, 4 + videoOnlyBytes.byteLength);
          }
          wavBytes = null;

          try {
            const muxResult = await fetchBinarySafe(
              `/api/video/mux-fast?w=${targetW}&h=${targetH}&cw=${canvasW}&ch=${canvasH}&tier=${encodeURIComponent(
                resolutionTier
              )}&speed=${renderSpeed}&fps=${fps}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/octet-stream" },
                body: packet,
                signal,
              },
              {
                expectedKind: "mp4",
                maxRetries: 2,
                fallbackError: "បរាជ័យក្នុងការភ្ជាប់សំឡេង & បិទឯកសារ .MP4",
              }
            );
            packet = null;
            videoOnlyBytes = null;
            mixedAudioBuf = null;
            finalBlob = muxResult.blob;
            finalExt = "mp4";
            break;
          } catch (muxErr) {
            packet = null;
            if (isAbortError(muxErr)) throw muxErr;
            if (!hadAudio && videoOnlyBytes) {
              finalBlob = new Blob([videoOnlyBytes.slice().buffer], {
                type: "video/mp4",
              });
              videoOnlyBytes = null;
              finalExt = "mp4";
              break;
            }
            videoOnlyBytes = null;
            throw muxErr;
          }
        }
      }
      mixedAudioBuf = null;
    }

    if (!finalBlob) {
      // Ensure HTMLVideoElement exists for MediaRecorder fallback
      if (!hiddenVideo && videoUrl) {
        const v = document.createElement("video");
        v.src = videoUrl;
        v.crossOrigin = "anonymous";
        v.muted = true;
        v.playsInline = true;
        v.preload = "auto";
        await new Promise<void>((resolve, reject) => {
          const onReady = () => {
            v.removeEventListener("canplay", onReady);
            v.removeEventListener("loadeddata", onReady);
            resolve();
          };
          v.addEventListener("canplay", onReady, { once: true });
          v.addEventListener("loadeddata", onReady, { once: true });
          v.onerror = () => reject(new Error("Cannot load video for export"));
        });
        hiddenVideo = v;
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtx();
      try {
        const dest = audioCtx.createMediaStreamDestination();

        let bgmDecoded: AudioBuffer | null = null;
        if (useBgmOnly && bgmAudioUrl) {
          const bgmArr = await (await fetch(bgmAudioUrl, { signal })).arrayBuffer();
          bgmDecoded =
            tryDecodePcmWavDirect(audioCtx, new Uint8Array(bgmArr)) ||
            (await audioCtx.decodeAudioData(bgmArr));
        }

        const sortedDubs = [...dubbedCues]
          .filter((c) => Boolean(c.dubAudioBase64))
          .sort((a, b) => a.startSec - b.startSec);

        const preparedDubs = (
          await Promise.all(
            sortedDubs.map(async (cue) => {
              throwIfAborted(signal);
              if (!cue.dubAudioBase64) return null;
              const bin = atob(cue.dubAudioBase64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              const rawBuf =
                tryDecodePcmWavDirect(audioCtx, bytes) ||
                (await audioCtx.decodeAudioData(bytes.buffer.slice(0)));
              const audioBuf = trimAudioBufferSilence(audioCtx, rawBuf);
              const cueDur = Math.max(0.4, cue.endSec - cue.startSec);
              const rate =
                cue.fitToCue && audioBuf.duration > 0
                  ? Math.min(1.65, Math.max(0.92, audioBuf.duration / cueDur))
                  : 1.0;
              return { cue, buf: audioBuf, rate };
            })
          )
        ).filter((item): item is NonNullable<typeof item> => Boolean(item));

        if (hiddenVideo) {
          hiddenVideo.pause();
          hiddenVideo.currentTime = 0;
          hiddenVideo.playbackRate = 1.0;
          if (!useBgmOnly || !bgmAudioUrl) {
            hiddenVideo.muted = false;
            hiddenVideo.volume = Math.min(1, Math.max(0, originalVolume));
            const mediaSrc = audioCtx.createMediaElementSource(hiddenVideo);
            const origGain = audioCtx.createGain();
            origGain.gain.value = originalVolume;
            mediaSrc.connect(origGain).connect(dest);
          }
        }

        const canvasStream = canvas.captureStream(fps);
        const combinedStream = new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...dest.stream.getAudioTracks(),
        ]);

        const mimeCandidates = [
          "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
          "video/mp4",
          "video/webm;codecs=h264,opus",
          "video/webm;codecs=vp8,opus",
          "video/webm",
        ];
        const mimeType =
          mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

        const recorder = new MediaRecorder(combinedStream, {
          mimeType,
          videoBitsPerSecond: targetBitrate,
        });
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        const donePromise = new Promise<Blob>((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
        });

        drawSceneAtTime(0);
        recorder.start(250);
        if (hiddenVideo) {
          hiddenVideo.currentTime = 0;
          await hiddenVideo.play();
        }
        if (loadedAdVideo) {
          loadedAdVideo.currentTime = 0;
          loadedAdVideo.playbackRate = 1.0;
          await loadedAdVideo.play().catch(() => {});
        }

        const syncAudioOrigin =
          audioCtx.currentTime - (hiddenVideo ? hiddenVideo.currentTime : 0);

        if (bgmDecoded) {
          const bgmSrc = audioCtx.createBufferSource();
          bgmSrc.buffer = bgmDecoded;
          const bgmGain = audioCtx.createGain();
          bgmGain.gain.value = originalVolume;
          bgmSrc.connect(bgmGain).connect(dest);
          bgmSrc.start(Math.max(audioCtx.currentTime, syncAudioOrigin));
        }

        const dubGain = audioCtx.createGain();
        dubGain.gain.value = dubVolume;
        dubGain.connect(dest);
        for (const item of preparedDubs) {
          const src = audioCtx.createBufferSource();
          src.buffer = item.buf;
          src.playbackRate.value = item.rate;
          src.connect(dubGain);
          const startAt = syncAudioOrigin + item.cue.startSec;
          if (startAt >= audioCtx.currentTime) {
            src.start(startAt);
          } else {
            const offsetSec = (audioCtx.currentTime - startAt) * item.rate;
            if (offsetSec < item.buf.duration - 0.05) {
              src.start(audioCtx.currentTime, offsetSec);
            }
          }
        }

        const startPerf = performance.now();
        const totalMs = Math.max(2000, totalDuration * 1000);

        await new Promise<void>((resolve, reject) => {
          let rafId = 0;
          const onAbort = () => {
            if (rafId) cancelAnimationFrame(rafId);
            reject(new DOMException("Render cancelled", "AbortError"));
          };
          signal?.addEventListener("abort", onAbort, { once: true });

          const step = () => {
            if (signal?.aborted) return;
            const elapsedSec = hiddenVideo
              ? hiddenVideo.currentTime
              : (performance.now() - startPerf) / 1000;
            reportProgress(Math.min(85, Math.round((elapsedSec / totalDuration) * 85)));
            drawSceneAtTime(elapsedSec);
            const doneVideo = hiddenVideo
              ? hiddenVideo.ended || hiddenVideo.currentTime >= totalDuration - 0.02
              : performance.now() - startPerf >= totalMs;
            if (doneVideo || performance.now() - startPerf >= totalMs + 8000) {
              signal?.removeEventListener("abort", onAbort);
              resolve();
              return;
            }
            rafId = requestAnimationFrame(step);
          };
          rafId = requestAnimationFrame(step);
        });

        if (hiddenVideo) hiddenVideo.pause();
        if (loadedAdVideo) loadedAdVideo.pause();
        recorder.stop();
        let recordedBlob: Blob | null = await donePromise;
        chunks.length = 0;

        throwIfAborted(signal);
        reportProgress(92, true);
        reportStatus(
          `⚡ កំពុងបម្លែងកម្រិតច្បាស់ ${tierInfo.label} (${targetW}×${targetH}) ជា .MP4...`
        );

        finalBlob = recordedBlob;
        finalExt = mimeType.includes("mp4") ? "mp4" : "webm";

        try {
          const transcodeResult = await fetchBinarySafe(
            `/api/video/transcode?w=${targetW}&h=${targetH}&tier=${encodeURIComponent(
              resolutionTier
            )}&speed=${renderSpeed}&fps=${fps}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body: recordedBlob,
              signal,
            },
            {
              expectedKind: "mp4",
              maxRetries: 2,
              fallbackError: "បរាជ័យក្នុងការបម្លែង MP4 លើម៉ាស៊ីនមេ",
            }
          );
          recordedBlob = null;
          finalBlob = transcodeResult.blob;
          finalExt = "mp4";
        } catch (err) {
          if (isAbortError(err)) throw err;
        } finally {
          recordedBlob = null;
        }
      } finally {
        if (hiddenVideo) hiddenVideo.pause();
        if (loadedAdVideo) loadedAdVideo.pause();
        await audioCtx.close().catch(() => {});
      }
    }

    if (!finalBlob) throw new Error("Export produced empty video");

    reportProgress(100, true);
    const elapsedSec = ((performance.now() - renderStartedAt) / 1000).toFixed(1);

    const safePrefix = filenamePrefix
      ? filenamePrefix.replace(/[\\/:*?"<>|]+/g, "_").trim()
      : "apsaradub";
    const filename = `${safePrefix}-${renderDims.resolvedPlatform}-${resolutionTier}-${targetW}x${targetH}.${finalExt}`;

    return {
      blob: finalBlob,
      ext: finalExt,
      width: targetW,
      height: targetH,
      ratioLabel: renderDims.ratioLabel,
      resolvedPlatform: renderDims.resolvedPlatform,
      filename,
      elapsedSec,
    };
  } finally {
    videoArrayBuffer = null;
    offlineDemux = null;
    releaseHtmlVideoElement(hiddenVideo);
    releaseHtmlVideoElement(loadedAdVideo);
    if (loadedLogoImg) loadedLogoImg.src = "";
    if (loadedAdImg) loadedAdImg.src = "";
    for (const slide of loadedSlides) {
      slide.img.src = "";
    }
    loadedSlides.length = 0;
    if (loadedAdGifFrames) {
      loadedAdGifFrames.length = 0;
      loadedAdGifFrames = null;
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
      canvas = null;
    }
    if (blurTinyCanvas) {
      blurTinyCanvas.width = 0;
      blurTinyCanvas.height = 0;
      blurTinyCanvas = null;
      blurTinyCtx = null;
    }
    if (blurScratchCanvas) {
      blurScratchCanvas.width = 0;
      blurScratchCanvas.height = 0;
      blurScratchCanvas = null;
      blurScratchCtx = null;
    }
    if (backdropCacheCanvas) {
      backdropCacheCanvas.width = 0;
      backdropCacheCanvas.height = 0;
      backdropCacheCanvas = null;
      backdropCacheKey = "";
    }
    disposeTextMaskCanvases();
  }
}
