import type { DramaCue } from "../types/drama";
import { fetchBinarySafe } from "./safeFetchJson";

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(
    centis
  ).padStart(2, "0")}`;
}

export function formatSrtTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(
    secs
  ).padStart(2, "0")},${String(Math.min(999, ms)).padStart(3, "0")}`;
}

export function parseSrtTimestamp(ts: string): number {
  const normalized = ts.trim().replace(",", ".");
  const parts = normalized.split(":");
  if (parts.length === 3) {
    return (
      Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2])
    );
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(normalized) || 0;
}

export function parseSrtOrVtt(
  content: string
): Array<{ startSec: number; endSec: number; text: string }> {
  const cleaned = content
    .replace(/\r\n/g, "\n")
    .replace(/^WEBVTT.*?\n\n/s, "")
    .trim();
  const blocks = cleaned.split(/\n{2,}/);
  const results: Array<{ startSec: number; endSec: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    const timeLineIndex = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIndex === -1) continue;
    const [startRaw, endRaw] = lines[timeLineIndex].split("-->");
    const startSec = parseSrtTimestamp(startRaw);
    const endSec = parseSrtTimestamp(endRaw.split(/\s+/)[0]);
    const text = lines
      .slice(timeLineIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (text && endSec > startSec) {
      results.push({ startSec, endSec, text });
    }
  }
  return results;
}

export function exportCuesToSrt(
  cues: DramaCue[],
  mode: "khmer" | "bilingual" | "chinese" = "khmer"
): string {
  return [...cues]
    .sort((a, b) => a.startSec - b.startSec)
    .map((cue, idx) => {
      let body = cue.khmerText || cue.chineseText;
      if (mode === "chinese") {
        body = cue.chineseText;
      } else if (mode === "bilingual") {
        body = `${cue.khmerText}\n${cue.chineseText}`;
      }
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(
        cue.endSec
      )}\n${body}\n`;
    })
    .join("\n");
}

/**
 * Generates a realistic speech-envelope waveform matching cue timestamps when using
 * the built-in sample scene or SRT-only files without an uploaded audio track.
 */
export function buildSyntheticDramaWaveform(
  cues: DramaCue[],
  totalDurationSec: number,
  peaksPerSec = 35
): number[] {
  const count = Math.max(100, Math.ceil(totalDurationSec * peaksPerSec));
  const peaks = new Array<number>(count).fill(0.05);

  for (let i = 0; i < count; i++) {
    const t = i / peaksPerSec;
    const activeCue = cues.find((c) => t >= c.startSec && t <= c.endSec);
    if (activeCue) {
      const progress = (t - activeCue.startSec) / Math.max(0.2, activeCue.endSec - activeCue.startSec);
      const envelope = Math.sin(Math.PI * Math.min(1, Math.max(0, progress)));
      const syllableMod =
        0.45 +
        0.35 * Math.abs(Math.sin(t * 14.3 + activeCue.startSec)) +
        0.2 * Math.abs(Math.cos(t * 23.7));
      peaks[i] = Math.min(0.96, Math.max(0.14, 0.25 + envelope * syllableMod * 0.72));
    } else {
      peaks[i] = 0.03 + 0.03 * Math.abs(Math.sin(t * 3.1));
    }
  }
  return peaks;
}

function encodeWav16BitMonoBytes(samples: Float32Array, sampleRate: number): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function uint8ToBase64Fast(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
    parts.push(String.fromCharCode.apply(null, slice as unknown as number[]));
  }
  return btoa(parts.join(""));
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  return uint8ToBase64Fast(new Uint8Array(buf));
}

export interface DecodedMediaAnalysis {
  durationSec: number;
  waveformPeaks: number[];
  peaksPerSec: number;
  chunks: Array<{
    offsetSec: number;
    durationSec: number;
    wavBase64: string;
  }>;
}

export async function analyzeMediaAudio(
  file: File,
  peaksPerSec = 35,
  chunkDurationSec = 26
): Promise<DecodedMediaAnalysis> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      const wavResult = await fetchBinarySafe(
        "/api/audio/extract-wav",
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        },
        {
          expectedKind: "wav",
          maxRetries: 1,
          fallbackError: "មិនអាចដកស្រង់សំឡេងពីឯកសារវីដេអូនេះបានទេ",
        }
      );
      decoded = await ctx.decodeAudioData(wavResult.bytes.buffer.slice(0));
    }

    const durationSec = decoded.duration;
    const ch0 = decoded.getChannelData(0);
    const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;
    const sampleRate = decoded.sampleRate;

    // Mix down to mono so panned left/right dialogue is always preserved
    const monoSamples = new Float32Array(ch0.length);
    if (ch1) {
      for (let i = 0; i < ch0.length; i++) {
        monoSamples[i] = 0.5 * (ch0[i] + ch1[i]);
      }
    } else {
      monoSamples.set(ch0);
    }

    // Build waveform peaks at peaksPerSec and capture global peak in one pass
    const totalPeaks = Math.max(80, Math.ceil(durationSec * peaksPerSec));
    const samplesPerPeak = Math.max(1, Math.floor(monoSamples.length / totalPeaks));
    const waveformPeaks: number[] = new Array(totalPeaks);
    const stride = Math.max(1, Math.floor(samplesPerPeak / 32));
    let globalPeak = 0;
    for (let i = 0; i < totalPeaks; i++) {
      const start = i * samplesPerPeak;
      const end = Math.min(monoSamples.length, start + samplesPerPeak);
      let maxVal = 0;
      for (let j = start; j < end; j += stride) {
        const raw = monoSamples[j];
        const v = raw < 0 ? -raw : raw;
        if (v > maxVal) maxVal = v;
      }
      if (maxVal > globalPeak) globalPeak = maxVal;
      waveformPeaks[i] = Math.min(1, Math.max(0.02, maxVal));
    }

    // Smart VAD-aligned chunking at native 16kHz Whisper sample rate with linear interpolation
    const targetSr = 16000;
    const chunks: Array<{ offsetSec: number; durationSec: number; wavBase64: string }> = [];
    const maxProcessSec = Math.min(durationSec, 600); // up to 10 minutes per video
    const speechThreshold = Math.max(0.0004, Math.min(0.012, globalPeak * 0.025));
    const quietSearchBins = Math.max(1, Math.round(0.25 * peaksPerSec));

    let cursorSec = 0;
    while (cursorSec < maxProcessSec - 0.4) {
      const idealEnd = Math.min(maxProcessSec, cursorSec + chunkDurationSec);
      let cutEnd = idealEnd;

      // Snap cut point to quietest speech pause within +/-4s of idealEnd
      if (idealEnd < maxProcessSec - 2.0 && idealEnd - cursorSec > 10) {
        const searchStartBin = Math.max(
          Math.ceil((cursorSec + 8) * peaksPerSec),
          Math.floor((idealEnd - 4.0) * peaksPerSec)
        );
        const searchEndBin = Math.min(
          waveformPeaks.length - 1 - quietSearchBins,
          Math.ceil(Math.min(maxProcessSec - 1.0, idealEnd + 4.0) * peaksPerSec)
        );
        let bestBin = -1;
        let lowestEnergy = Infinity;
        for (let b = searchStartBin; b <= searchEndBin; b++) {
          let localMax = 0;
          for (let k = -quietSearchBins; k <= quietSearchBins; k++) {
            const p = waveformPeaks[b + k] ?? 0;
            if (p > localMax) localMax = p;
          }
          if (localMax < lowestEnergy) {
            lowestEnergy = localMax;
            bestBin = b;
          }
        }
        if (bestBin > 0) {
          cutEnd = Math.min(maxProcessSec, Math.max(cursorSec + 6, bestBin / peaksPerSec));
        }
      }

      // Trim leading & trailing silence inside [cursorSec, cutEnd] to shrink payload & speed up inference
      const winStartBin = Math.max(0, Math.floor(cursorSec * peaksPerSec));
      const winEndBin = Math.min(waveformPeaks.length - 1, Math.ceil(cutEnd * peaksPerSec));
      let firstActiveBin = -1;
      let lastActiveBin = -1;
      for (let b = winStartBin; b <= winEndBin; b++) {
        if (waveformPeaks[b] >= speechThreshold) {
          if (firstActiveBin === -1) firstActiveBin = b;
          lastActiveBin = b;
        }
      }

      if (firstActiveBin !== -1 && lastActiveBin >= firstActiveBin) {
        const activeStartSec = Math.max(
          cursorSec,
          Number((firstActiveBin / peaksPerSec - 0.35).toFixed(2))
        );
        const activeEndSec = Math.min(
          cutEnd,
          Number(((lastActiveBin + 1) / peaksPerSec + 0.35).toFixed(2))
        );
        const segDur = activeEndSec - activeStartSec;
        if (segDur >= 0.4) {
          const startSample = Math.floor(activeStartSec * sampleRate);
          const endSample = Math.min(
            monoSamples.length,
            Math.floor(activeEndSec * sampleRate)
          );
          const outLength = Math.max(1, Math.floor(segDur * targetSr));
          const resampled = new Float32Array(outLength);
          const ratio = (endSample - startSample) / outLength;
          let maxAmp = 0;
          for (let k = 0; k < outLength; k++) {
            const exactIdx = startSample + k * ratio;
            const idx0 = Math.min(monoSamples.length - 1, Math.floor(exactIdx));
            const idx1 = Math.min(monoSamples.length - 1, idx0 + 1);
            const frac = exactIdx - idx0;
            const val = monoSamples[idx0] * (1 - frac) + monoSamples[idx1] * frac;
            resampled[k] = val;
            const abs = val < 0 ? -val : val;
            if (abs > maxAmp) maxAmp = abs;
          }
          if (maxAmp >= 0.0012) {
            const wavBytes = encodeWav16BitMonoBytes(resampled, targetSr);
            const wavBase64 = uint8ToBase64Fast(wavBytes);
            chunks.push({
              offsetSec: activeStartSec,
              durationSec: segDur,
              wavBase64,
            });
          }
        }
      }

      cursorSec = cutEnd;
    }

    // Fallback: if VAD amplitude gating dropped quiet speech across the entire clip,
    // still emit fixed 16kHz WAV windows so Listen & Split never fails with 0 chunks.
    if (chunks.length === 0 && maxProcessSec >= 0.4 && monoSamples.length > 0) {
      let fbCursor = 0;
      while (fbCursor < maxProcessSec - 0.35) {
        const fbEnd = Math.min(maxProcessSec, fbCursor + chunkDurationSec);
        const segDur = fbEnd - fbCursor;
        if (segDur >= 0.35) {
          const startSample = Math.floor(fbCursor * sampleRate);
          const endSample = Math.min(monoSamples.length, Math.floor(fbEnd * sampleRate));
          const outLength = Math.max(1, Math.floor(segDur * targetSr));
          const resampled = new Float32Array(outLength);
          const ratio = Math.max(0, endSample - startSample) / outLength;
          for (let k = 0; k < outLength; k++) {
            const exactIdx = startSample + k * ratio;
            const idx0 = Math.min(monoSamples.length - 1, Math.floor(exactIdx));
            const idx1 = Math.min(monoSamples.length - 1, idx0 + 1);
            const frac = exactIdx - idx0;
            resampled[k] = monoSamples[idx0] * (1 - frac) + monoSamples[idx1] * frac;
          }
          const wavBytes = encodeWav16BitMonoBytes(resampled, targetSr);
          const wavBase64 = uint8ToBase64Fast(wavBytes);
          chunks.push({
            offsetSec: Number(fbCursor.toFixed(2)),
            durationSec: Number(segDur.toFixed(2)),
            wavBase64,
          });
        }
        fbCursor = fbEnd;
      }
    }

    return {
      durationSec,
      waveformPeaks,
      peaksPerSec,
      chunks,
    };
  } finally {
    await ctx.close();
  }
}

export function findNearestWaveformSnap(
  targetSec: number,
  peaks: number[],
  peaksPerSec: number,
  thresholdSec = 0.18
): number | null {
  if (!peaks.length) return null;
  const centerIdx = Math.round(targetSec * peaksPerSec);
  const windowBins = Math.ceil(thresholdSec * peaksPerSec);
  let bestTime: number | null = null;
  let bestScore = 0;

  for (
    let i = Math.max(1, centerIdx - windowBins);
    i < Math.min(peaks.length - 1, centerIdx + windowBins);
    i++
  ) {
    // Detect speech onset or drop edge
    const diff = Math.abs(peaks[i] - peaks[i - 1]);
    if (diff > 0.14 && diff > bestScore) {
      bestScore = diff;
      bestTime = Number((i / peaksPerSec).toFixed(2));
    }
  }
  return bestTime;
}
