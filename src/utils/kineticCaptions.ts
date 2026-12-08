import type { DramaCue } from "../types/drama";

export interface KineticWordToken {
  text: string;
  leadingSpace: string;
  weight: number;
  startNorm: number; // 0..1 within cue speech window
  endNorm: number;   // 0..1 within cue speech window
}

export interface KineticCaptionChunk {
  index: number;
  words: KineticWordToken[];
  chineseSlice: string;
  startNorm: number;
  endNorm: number;
}

export interface ActiveKineticFrame {
  chunk: KineticCaptionChunk;
  activeWordIndex: number; // index inside chunk.words
  voiceEnergy: number;     // 0..1 instantaneous vocal amplitude
  chunkProgress: number;   // 0..1 within current short chunk
}

const envelopeCache = new Map<string, Float32Array>();

/**
 * Extracts a lightweight 48-bucket RMS speech envelope (0..1) from 16-bit PCM WAV base64.
 * Cached so 60fps playback stays zero-allocation.
 */
export function getDubSpeechEnvelope(
  cueId: string,
  audioBase64?: string
): Float32Array | null {
  if (!audioBase64 || audioBase64.length < 120) return null;
  const cacheKey = `${cueId}:${audioBase64.length}:${audioBase64.slice(-24)}`;
  const hit = envelopeCache.get(cacheKey);
  if (hit) return hit;

  try {
    const bin = atob(audioBase64);
    const len = bin.length;
    if (len <= 44) return null;

    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);

    // Verify RIFF header and find "data" subchunk
    if (
      bytes[0] !== 0x52 ||
      bytes[1] !== 0x49 ||
      bytes[2] !== 0x46 ||
      bytes[3] !== 0x46
    ) {
      return null;
    }

    let offset = 12;
    let dataOffset = 44;
    let dataSize = len - 44;
    const view = new DataView(bytes.buffer);

    while (offset + 8 <= len) {
      const id =
        String.fromCharCode(bytes[offset]) +
        String.fromCharCode(bytes[offset + 1]) +
        String.fromCharCode(bytes[offset + 2]) +
        String.fromCharCode(bytes[offset + 3]);
      const size = view.getUint32(offset + 4, true);
      if (id === "data") {
        dataOffset = offset + 8;
        dataSize = Math.min(size, len - dataOffset);
        break;
      }
      offset += 8 + size;
    }

    const totalSamples = Math.floor(dataSize / 2);
    if (totalSamples < 48) return null;

    const buckets = 48;
    const envelope = new Float32Array(buckets);
    const samplesPerBucket = Math.max(1, Math.floor(totalSamples / buckets));
    let maxRms = 0.0001;

    for (let b = 0; b < buckets; b++) {
      const startSample = b * samplesPerBucket;
      const endSample =
        b === buckets - 1
          ? totalSamples
          : Math.min(totalSamples, startSample + samplesPerBucket);
      const stride = Math.max(1, Math.floor((endSample - startSample) / 64));
      let sumSq = 0;
      let count = 0;
      for (let s = startSample; s < endSample; s += stride) {
        const sample = view.getInt16(dataOffset + s * 2, true) / 32768;
        sumSq += sample * sample;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      envelope[b] = rms;
      if (rms > maxRms) maxRms = rms;
    }

    for (let b = 0; b < buckets; b++) {
      envelope[b] = Math.min(1, envelope[b] / maxRms);
    }

    if (envelopeCache.size > 160) {
      const oldest = envelopeCache.keys().next().value;
      if (oldest) envelopeCache.delete(oldest);
    }
    envelopeCache.set(cacheKey, envelope);
    return envelope;
  } catch {
    return null;
  }
}

type WordSegmenter = {
  segment: (input: string) => Iterable<{
    segment: string;
    index: number;
    isWordLike?: boolean;
  }>;
};

let cachedKmSegmenter: WordSegmenter | null | undefined;

function getKmWordSegmenter(): WordSegmenter | null {
  if (cachedKmSegmenter !== undefined) return cachedKmSegmenter;
  const hasSegmenter =
    typeof Intl !== "undefined" &&
    typeof (Intl as unknown as { Segmenter?: unknown }).Segmenter === "function";
  if (!hasSegmenter) {
    cachedKmSegmenter = null;
    return null;
  }
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter: new (
        locale: string,
        opts: { granularity: "word" | "grapheme" | "sentence" }
      ) => WordSegmenter;
    }
  ).Segmenter;
  cachedKmSegmenter = new SegmenterCtor("km", { granularity: "word" });
  return cachedKmSegmenter;
}

/**
 * Segments Khmer (or mixed) text into lexical word tokens while preserving exact original spacing.
 */
function segmentSpeechTokens(
  rawText: string
): Array<{ text: string; leadingSpace: string }> {
  const cleaned = rawText.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const tokens: Array<{ text: string; leadingSpace: string }> = [];
  const segmenter = getKmWordSegmenter();

  if (segmenter) {
    let pendingSpace = "";

    for (const part of segmenter.segment(cleaned)) {
      const seg = part.segment;
      if (/^\s+$/.test(seg)) {
        pendingSpace = " ";
        continue;
      }
      const isPunctOnly = /^[\p{P}\p{S}។៕ៗ]+$/u.test(seg);
      if (isPunctOnly && tokens.length > 0 && !pendingSpace) {
        tokens[tokens.length - 1].text += seg;
        continue;
      }
      tokens.push({
        text: seg,
        leadingSpace: tokens.length === 0 ? "" : pendingSpace,
      });
      pendingSpace = "";
    }
  } else {
    const rawWords = cleaned.split(" ");
    for (let i = 0; i < rawWords.length; i++) {
      if (!rawWords[i]) continue;
      tokens.push({
        text: rawWords[i],
        leadingSpace: i === 0 ? "" : " ",
      });
    }
  }

  // Merge overly tiny 1-char Khmer particles when unspaced so bounce feels natural
  const merged: Array<{ text: string; leadingSpace: string }> = [];
  for (const tok of tokens) {
    if (
      merged.length > 0 &&
      !tok.leadingSpace &&
      tok.text.length <= 2 &&
      merged[merged.length - 1].text.length <= 5
    ) {
      merged[merged.length - 1].text += tok.text;
    } else {
      merged.push(tok);
    }
  }
  return merged;
}

/**
 * Splits Chinese dialogue proportionally into short slices matching the Khmer short chunks.
 */
function sliceChineseForChunks(
  chineseText: string,
  chunkRanges: Array<{ startNorm: number; endNorm: number }>
): string[] {
  const clean = chineseText.trim();
  if (!clean || chunkRanges.length === 0) return chunkRanges.map(() => "");
  if (chunkRanges.length === 1) return [clean];

  const chars = Array.from(clean);
  return chunkRanges.map((r, idx) => {
    const i0 =
      idx === 0 ? 0 : Math.min(chars.length, Math.round(r.startNorm * chars.length));
    const i1 =
      idx === chunkRanges.length - 1
        ? chars.length
        : Math.min(chars.length, Math.round(r.endNorm * chars.length));
    return chars.slice(i0, Math.max(i0, i1)).join("").trim();
  });
}

const kineticChunksCache = new Map<string, KineticCaptionChunk[]>();

/**
 * Builds short 2-4 word kinetic caption chunks mapped onto the voice activity envelope.
 */
export function buildKineticChunks(
  cue: DramaCue,
  envelope: Float32Array | null
): KineticCaptionChunk[] {
  const displayText = (cue.khmerText || cue.chineseText || "").trim();
  if (!displayText) return [];

  const envSig = envelope
    ? `${envelope.length}:${envelope[0].toFixed(2)}:${envelope[Math.floor(envelope.length / 2)].toFixed(2)}`
    : "noenv";
  const cacheKey = `${cue.id}::${displayText}::${cue.chineseText || ""}::${envSig}`;
  const cached = kineticChunksCache.get(cacheKey);
  if (cached) return cached;

  const tokens = segmentSpeechTokens(displayText);
  if (tokens.length === 0) return [];

  // Weight each token by audible character count (ignoring diacritic vowel signs slightly less)
  const weights = tokens.map((t) => Math.max(1.5, t.text.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  // Map cumulative acoustic energy -> normalized time [0..1]
  // Gives speech-tight start/end timing while keeping pauses responsive
  const mapProgressToAudioTime = (p: number): number => {
    if (!envelope || envelope.length < 8) return p;
    const n = envelope.length;
    const cum = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) {
      // Blend actual voice RMS with a 0.16 steady floor so silences still progress smoothly
      const energy = Math.max(0.16, envelope[i]);
      cum[i + 1] = cum[i] + energy;
    }
    const totalEnergy = cum[n];
    const targetEnergy = p * totalEnergy;
    for (let i = 0; i < n; i++) {
      if (cum[i + 1] >= targetEnergy) {
        const span = Math.max(0.0001, cum[i + 1] - cum[i]);
        const frac = (targetEnergy - cum[i]) / span;
        return Math.min(1, Math.max(0, (i + frac) / n));
      }
    }
    return 1;
  };

  let runningW = 0;
  const timedTokens: KineticWordToken[] = tokens.map((tok, i) => {
    const p0 = runningW / totalWeight;
    runningW += weights[i];
    const p1 = runningW / totalWeight;
    return {
      text: tok.text,
      leadingSpace: tok.leadingSpace,
      weight: weights[i],
      startNorm: mapProgressToAudioTime(p0),
      endNorm: mapProgressToAudioTime(p1),
    };
  });

  // Group into short, punchy on-screen chunks (2-4 words or max ~22 chars, breaking on punctuation)
  const rawGroups: KineticWordToken[][] = [];
  let currentGroup: KineticWordToken[] = [];
  let currentChars = 0;

  for (const tok of timedTokens) {
    const nextChars = currentChars + tok.text.length + (tok.leadingSpace ? 1 : 0);
    const prevEndsClause =
      currentGroup.length > 0 &&
      /[។៕?!,，。？！]$/.test(currentGroup[currentGroup.length - 1].text);

    if (
      currentGroup.length > 0 &&
      (prevEndsClause || currentGroup.length >= 4 || nextChars > 22)
    ) {
      rawGroups.push(currentGroup);
      currentGroup = [];
      currentChars = 0;
    }
    currentGroup.push(tok);
    currentChars += tok.text.length + (tok.leadingSpace ? 1 : 0);
  }
  if (currentGroup.length > 0) {
    rawGroups.push(currentGroup);
  }

  // Ensure first word in every new short chunk has no dangling leading space
  const ranges = rawGroups.map((group) => ({
    startNorm: group[0].startNorm,
    endNorm: group[group.length - 1].endNorm,
  }));
  const zhSlices = sliceChineseForChunks(cue.chineseText || "", ranges);

  const built = rawGroups.map((group, idx) => ({
    index: idx,
    words: group.map((w, wi) => (wi === 0 ? { ...w, leadingSpace: "" } : w)),
    chineseSlice: zhSlices[idx] || "",
    startNorm: idx === 0 ? 0 : group[0].startNorm,
    endNorm: idx === rawGroups.length - 1 ? 1 : group[group.length - 1].endNorm,
  }));

  if (kineticChunksCache.size > 240) {
    const oldest = kineticChunksCache.keys().next().value;
    if (oldest) kineticChunksCache.delete(oldest);
  }
  kineticChunksCache.set(cacheKey, built);
  return built;
}

/**
 * Resolves which short chunk & which active spoken word should pop at `currentTime`.
 */
export function resolveActiveKineticFrame(
  cue: DramaCue,
  currentTime: number,
  waveformPeaks?: number[],
  peaksPerSec = 35
): ActiveKineticFrame | null {
  let envelope = getDubSpeechEnvelope(cue.id, cue.dubAudioBase64);

  // Fallback to real video/audio waveform peaks if dubbed audio hasn't been generated yet
  if (!envelope && waveformPeaks && waveformPeaks.length > 0) {
    const sIdx = Math.max(0, Math.floor(cue.startSec * peaksPerSec));
    const eIdx = Math.min(
      waveformPeaks.length,
      Math.max(sIdx + 1, Math.ceil(cue.endSec * peaksPerSec))
    );
    const sliceLen = eIdx - sIdx;
    if (sliceLen >= 4) {
      const buckets = 32;
      const env = new Float32Array(buckets);
      let maxVal = 0.01;
      for (let b = 0; b < buckets; b++) {
        const idx = Math.min(
          eIdx - 1,
          sIdx + Math.floor((b / buckets) * sliceLen)
        );
        const val = waveformPeaks[idx] || 0;
        env[b] = val;
        if (val > maxVal) maxVal = val;
      }
      for (let b = 0; b < buckets; b++) env[b] = env[b] / maxVal;
      envelope = env;
    }
  }

  const chunks = buildKineticChunks(cue, envelope);
  if (chunks.length === 0) return null;

  const speechEndSec =
    cue.dubDurationSec && !cue.fitToCue
      ? Math.min(cue.endSec, cue.startSec + cue.dubDurationSec)
      : cue.endSec;
  const span = Math.max(0.25, speechEndSec - cue.startSec);
  const normTime = Math.min(1, Math.max(0, (currentTime - cue.startSec) / span));

  const chunk =
    chunks.find((c) => normTime >= c.startNorm && normTime <= c.endNorm) ||
    chunks[chunks.length - 1];

  let activeWordIndex = 0;
  for (let i = 0; i < chunk.words.length; i++) {
    if (normTime >= chunk.words[i].startNorm) {
      activeWordIndex = i;
    }
  }

  let voiceEnergy = 0.65;
  if (envelope && envelope.length > 0) {
    const bucketIdx = Math.min(
      envelope.length - 1,
      Math.max(0, Math.floor(normTime * envelope.length))
    );
    voiceEnergy = envelope[bucketIdx];
  } else {
    // Gentle cadence pulse when no waveform is loaded
    voiceEnergy = 0.45 + 0.45 * Math.abs(Math.sin(normTime * Math.PI * chunks.length * 2));
  }

  const chunkSpan = Math.max(0.01, chunk.endNorm - chunk.startNorm);
  const chunkProgress = Math.min(
    1,
    Math.max(0, (normTime - chunk.startNorm) / chunkSpan)
  );

  return {
    chunk,
    activeWordIndex,
    voiceEnergy,
    chunkProgress,
  };
}

export function parseHexRgb(
  hex: string
): { r: number; g: number; b: number } | null {
  if (!hex || hex === "transparent") return null;
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r, g, b };
  }
  return null;
}

/**
 * Generates CSS properties for a feathered subtitle backdrop whose left/right
 * (and top/bottom) edges melt smoothly into transparent shadow.
 */
export function buildFeatheredBackdropCss(
  color: string,
  opacity: number
): {
  background?: string;
  maskImage?: string;
  WebkitMaskImage?: string;
} {
  const rgb = parseHexRgb(color);
  const alpha = Math.min(0.95, Math.max(0, opacity));
  if (!rgb || alpha <= 0.01) return {};

  const { r, g, b } = rgb;
  const edgeMid = Number((alpha * 0.52).toFixed(3));
  const core = Number(alpha.toFixed(3));

  return {
    background: `linear-gradient(90deg, rgba(${r},${g},${b},0) 0%, rgba(${r},${g},${b},${edgeMid}) 15%, rgba(${r},${g},${b},${core}) 27%, rgba(${r},${g},${b},${core}) 73%, rgba(${r},${g},${b},${edgeMid}) 85%, rgba(${r},${g},${b},0) 100%)`,
    maskImage:
      "linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)",
    WebkitMaskImage:
      "linear-gradient(to bottom, transparent 0%, black 16%, black 84%, transparent 100%)",
  };
}

