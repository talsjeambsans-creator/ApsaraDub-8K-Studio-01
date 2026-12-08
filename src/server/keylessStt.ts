import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { env, pipeline, Tensor } from "@huggingface/transformers";

const execFileAsync = promisify(execFile);

// Store downloaded ONNX weights in /tmp so node_modules stays clean
env.cacheDir = path.join(os.tmpdir(), "apsaradub-hf-cache");
env.allowLocalModels = true;

export type SttLanguage = "auto" | "km" | "zh" | "en" | "th" | "vi" | "ja" | "ko";
export type SttModelMode = "fast" | "balanced" | "khmer";
export type SttTranslateTarget = "none" | "km" | "en" | "zh";

export interface SttSpeakerInfo {
  id: string;
  name: string;
  color: string;
  gender: "female" | "male";
  ageGroup: "child" | "teen" | "adult" | "senior";
}

export interface SttSegment {
  id: string;
  startSec: number;
  endSec: number;
  speakerId: string;
  speakerName: string;
  speakerColor: string;
  speakerGender: "female" | "male";
  speakerAgeGroup: "child" | "teen" | "adult" | "senior";
  text: string;
  translatedText?: string;
}

export interface SttTranscriptionResult {
  segments: SttSegment[];
  speakers: SttSpeakerInfo[];
  durationSec: number;
  modelUsed: string;
  languageUsed: string;
  waveformPeaks: number[];
  peaksPerSec: number;
}

const SPEAKER_COLORS = [
  "#f59e0b",
  "#38bdf8",
  "#10b981",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const whisperPipelineCache = new Map<string, Promise<any>>();

// Serialize ONNX Runtime Whisper inference calls so parallel Studio chunks never contend/crash
let whisperMutexTail: Promise<void> = Promise.resolve();
async function runWithWhisperMutex<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = whisperMutexTail;
  whisperMutexTail = prev.then(() => gate, () => gate);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getWhisperPipeline(modelId: string): Promise<any> {
  const existing = whisperPipelineCache.get(modelId);
  if (existing) return existing;

  const loader = pipeline("automatic-speech-recognition", modelId, {
    dtype: "q8",
    session_options: {
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
    },
  }).catch((err) => {
    whisperPipelineCache.delete(modelId);
    throw err;
  });

  whisperPipelineCache.set(modelId, loader);
  return loader;
}

export function resolveWhisperModelId(
  language: SttLanguage,
  modelMode: SttModelMode
): string {
  if (language === "km" || modelMode === "khmer") {
    return "uddompang/whisper-small-khmer-v2-onnx";
  }
  if (modelMode === "fast") {
    return "Xenova/whisper-tiny";
  }
  return "Xenova/whisper-base";
}

export function computeWaveformPeaksFromPcm(
  pcm: Float32Array,
  sampleRate = 16000,
  peaksPerSec = 35
): number[] {
  const durationSec = pcm.length / sampleRate;
  const totalPeaks = Math.max(40, Math.ceil(durationSec * peaksPerSec));
  const samplesPerPeak = Math.max(1, Math.floor(pcm.length / totalPeaks));
  const peaks = new Array<number>(totalPeaks);
  const stride = Math.max(1, Math.floor(samplesPerPeak / 16));
  for (let i = 0; i < totalPeaks; i++) {
    const start = i * samplesPerPeak;
    const end = Math.min(pcm.length, start + samplesPerPeak);
    let maxVal = 0;
    for (let j = start; j < end; j += stride) {
      const v = Math.abs(pcm[j]);
      if (v > maxVal) maxVal = v;
    }
    peaks[i] = Math.min(1, Math.max(0.02, Number(maxVal.toFixed(3))));
  }
  return peaks;
}

export async function decodeMediaBufferTo16kPcm(
  inputBuffer: Buffer,
  extHint = ".wav",
  trimStartSec?: number,
  trimEndSec?: number
): Promise<{ pcm: Float32Array; durationSec: number; waveformPeaks: number[]; peaksPerSec: number }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-stt-"));
  const safeExt = extHint.startsWith(".") ? extHint : `.${extHint}`;
  const inPath = path.join(tmpDir, `input${safeExt || ".wav"}`);
  const outPath = path.join(tmpDir, "audio16k.f32");

  try {
    fs.writeFileSync(inPath, inputBuffer);
    const baseArgs: string[] = ["-y"];
    if (typeof trimStartSec === "number" && Number.isFinite(trimStartSec) && trimStartSec > 0) {
      baseArgs.push("-ss", trimStartSec.toFixed(3));
    }
    if (
      typeof trimEndSec === "number" &&
      Number.isFinite(trimEndSec) &&
      trimEndSec > (trimStartSec || 0) + 0.2
    ) {
      baseArgs.push("-to", trimEndSec.toFixed(3));
    }
    baseArgs.push("-i", inPath, "-vn");

    const filteredArgs = [
      ...baseArgs,
      "-af",
      "highpass=f=85,lowpass=f=7600,loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ar",
      "16000",
      "-ac",
      "1",
      "-f",
      "f32le",
      "-acodec",
      "pcm_f32le",
      outPath,
    ];
    try {
      await execFileAsync("ffmpeg", filteredArgs, { timeout: 60000 });
    } catch {
      await execFileAsync(
        "ffmpeg",
        [
          ...baseArgs,
          "-ar",
          "16000",
          "-ac",
          "1",
          "-f",
          "f32le",
          "-acodec",
          "pcm_f32le",
          outPath,
        ],
        { timeout: 60000 }
      );
    }
    const rawPcm = fs.readFileSync(outPath);
    const sampleCount = Math.floor(rawPcm.byteLength / 4);
    const pcm = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      pcm[i] = rawPcm.readFloatLE(i * 4);
    }
    const durationSec = Number((pcm.length / 16000).toFixed(2));
    const peaksPerSec = 35;
    const waveformPeaks = computeWaveformPeaksFromPcm(pcm, 16000, peaksPerSec);
    return { pcm, durationSec, waveformPeaks, peaksPerSec };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export async function decodeMediaBufferToWavPreview(
  inputBuffer: Buffer,
  extHint = ".mp4"
): Promise<{ wavBuffer: Buffer; pcm: Float32Array; durationSec: number; waveformPeaks: number[]; peaksPerSec: number }> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-stt-prev-"));
  const safeExt = extHint.startsWith(".") ? extHint : `.${extHint}`;
  const inPath = path.join(tmpDir, `input${safeExt || ".mp4"}`);
  const wavPath = path.join(tmpDir, "preview.wav");
  const f32Path = path.join(tmpDir, "audio16k.f32");

  try {
    fs.writeFileSync(inPath, inputBuffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-vn", "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", wavPath],
      { timeout: 60000 }
    );
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", wavPath, "-ar", "16000", "-ac", "1", "-f", "f32le", "-acodec", "pcm_f32le", f32Path],
      { timeout: 45000 }
    );
    const wavBuffer = fs.readFileSync(wavPath);
    const rawPcm = fs.readFileSync(f32Path);
    const sampleCount = Math.floor(rawPcm.byteLength / 4);
    const pcm = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      pcm[i] = rawPcm.readFloatLE(i * 4);
    }
    const durationSec = Number((pcm.length / 16000).toFixed(2));
    const peaksPerSec = 35;
    const waveformPeaks = computeWaveformPeaksFromPcm(pcm, 16000, peaksPerSec);
    return { wavBuffer, pcm, durationSec, waveformPeaks, peaksPerSec };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

interface RawVadWindow {
  startSec: number;
  endSec: number;
  rms: number;
  medianPitchHz: number;
  zcr: number;
}

function estimateFramePitchHz(
  pcm: Float32Array,
  startIdx: number,
  frameLen: number,
  sampleRate = 16000
): number {
  const minLag = Math.floor(sampleRate / 340); // ~340 Hz upper F0
  const maxLag = Math.min(Math.floor(frameLen / 2), Math.floor(sampleRate / 72)); // ~72 Hz lower F0
  let energy = 0;
  for (let i = 0; i < frameLen; i++) {
    const v = pcm[startIdx + i] || 0;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / frameLen);
  if (rms < 0.012) return 0;

  let bestLag = 0;
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let num = 0;
    let denA = 0;
    let denB = 0;
    const limit = frameLen - lag;
    for (let i = 0; i < limit; i += 2) {
      const a = pcm[startIdx + i];
      const b = pcm[startIdx + i + lag];
      num += a * b;
      denA += a * a;
      denB += b * b;
    }
    const denom = Math.sqrt(denA * denB);
    if (denom > 1e-8) {
      const corr = num / denom;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestLag = lag;
      }
    }
  }
  if (bestCorr < 0.45 || bestLag <= 0) return 0;
  return sampleRate / bestLag;
}

function analyzeAcousticFeatures(
  pcm: Float32Array,
  startSec: number,
  endSec: number,
  sampleRate = 16000
): { rms: number; medianPitchHz: number; zcr: number } {
  const s = Math.max(0, Math.floor(startSec * sampleRate));
  const e = Math.min(pcm.length, Math.floor(endSec * sampleRate));
  const len = e - s;
  if (len <= 160) return { rms: 0, medianPitchHz: 0, zcr: 0 };

  let sumSq = 0;
  let crossings = 0;
  for (let i = s; i < e; i++) {
    const v = pcm[i];
    sumSq += v * v;
    if (i > s && ((pcm[i - 1] >= 0 && v < 0) || (pcm[i - 1] < 0 && v >= 0))) {
      crossings++;
    }
  }
  const rms = Math.sqrt(sumSq / len);
  const zcr = crossings / len;

  const frameLen = 640; // 40ms at 16kHz
  const hop = 480; // 30ms
  const pitches: number[] = [];
  for (let pos = s; pos + frameLen <= e && pitches.length < 40; pos += hop) {
    const f0 = estimateFramePitchHz(pcm, pos, frameLen, sampleRate);
    if (f0 > 0) pitches.push(f0);
  }
  pitches.sort((a, b) => a - b);
  const medianPitchHz =
    pitches.length > 0 ? pitches[Math.floor(pitches.length / 2)] : 0;

  return { rms, medianPitchHz, zcr };
}

export function detectVadWindows(
  pcm: Float32Array,
  sampleRate = 16000
): RawVadWindow[] {
  const totalDur = pcm.length / sampleRate;
  if (totalDur < 0.25) return [];

  // Compute global RMS peak to adapt to quiet or loud recordings
  const frameSize = Math.floor(sampleRate * 0.04); // 40ms frames
  const frameCount = Math.floor(pcm.length / frameSize);
  const frameRms = new Float32Array(frameCount);
  let maxFrameRms = 0;
  for (let f = 0; f < frameCount; f++) {
    const base = f * frameSize;
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const v = pcm[base + i];
      sumSq += v * v;
    }
    const r = Math.sqrt(sumSq / frameSize);
    frameRms[f] = r;
    if (r > maxFrameRms) maxFrameRms = r;
  }

  if (maxFrameRms < 0.002) {
    return [];
  }

  const threshold = Math.max(0.0035, Math.min(0.025, maxFrameRms * 0.08));
  const minSilenceFrames = 13; // ~520ms pause keeps complete dramatic clauses intact
  const maxSegFrames = Math.floor(14 / 0.04); // cap raw window at 14s

  const rawWindows: Array<{ startFrame: number; endFrame: number }> = [];
  let inSpeech = false;
  let segStart = 0;
  let silenceRun = 0;
  let lastActive = 0;

  for (let f = 0; f < frameCount; f++) {
    const active = frameRms[f] >= threshold;
    if (active) {
      if (!inSpeech) {
        inSpeech = true;
        segStart = Math.max(0, f - 2);
      }
      lastActive = f;
      silenceRun = 0;
      if (f - segStart >= maxSegFrames) {
        rawWindows.push({ startFrame: segStart, endFrame: Math.min(frameCount, f + 1) });
        inSpeech = false;
        silenceRun = 0;
      }
    } else if (inSpeech) {
      silenceRun++;
      if (silenceRun >= minSilenceFrames) {
        const endF = Math.min(frameCount, lastActive + 3);
        if ((endF - segStart) * 0.04 >= 0.35) {
          rawWindows.push({ startFrame: segStart, endFrame: endF });
        }
        inSpeech = false;
        silenceRun = 0;
      }
    }
  }
  if (inSpeech) {
    const endF = Math.min(frameCount, lastActive + 3);
    if ((endF - segStart) * 0.04 >= 0.35) {
      rawWindows.push({ startFrame: segStart, endFrame: endF });
    }
  }

  if (rawWindows.length === 0 && maxFrameRms >= 0.003) {
    rawWindows.push({ startFrame: 0, endFrame: frameCount });
  }

  // Merge tiny neighboring fragments separated by a brief breath (<0.55s) up to 12s
  const windows: Array<{ startFrame: number; endFrame: number }> = [];
  for (const w of rawWindows) {
    const prev = windows[windows.length - 1];
    if (prev) {
      const gapSec = (w.startFrame - prev.endFrame) * 0.04;
      const mergedDurSec = (w.endFrame - prev.startFrame) * 0.04;
      const prevDurSec = (prev.endFrame - prev.startFrame) * 0.04;
      const curDurSec = (w.endFrame - w.startFrame) * 0.04;
      if (gapSec <= 0.55 && mergedDurSec <= 12 && (prevDurSec < 2.2 || curDurSec < 2.2)) {
        prev.endFrame = w.endFrame;
        continue;
      }
    }
    windows.push({ ...w });
  }

  return windows.map((w) => {
    const startSec = Number((w.startFrame * 0.04).toFixed(2));
    const endSec = Number(Math.min(totalDur, w.endFrame * 0.04).toFixed(2));
    const feat = analyzeAcousticFeatures(pcm, startSec, endSec, sampleRate);
    return { startSec, endSec, ...feat };
  });
}

function buildKhmerSpeakerName(
  gender: "female" | "male",
  ageGroup: SttSpeakerInfo["ageGroup"],
  idx: number,
  dramaNaming: boolean,
  roleCounter: Map<string, number>
): string {
  const khDigits = ["១", "២", "៣", "៤", "៥", "៦", "៧", "៨"];
  if (!dramaNaming) {
    return `អ្នកនិយាយ ${khDigits[idx] || idx + 1}`;
  }
  const baseLabel =
    ageGroup === "child"
      ? gender === "female"
        ? "ក្មេងស្រី"
        : "ក្មេងប្រុស"
      : ageGroup === "senior"
      ? gender === "female"
        ? "លោកយាយ"
        : "លោកតា"
      : gender === "female"
      ? "តួស្រី"
      : "តួប្រុស";
  const count = (roleCounter.get(baseLabel) || 0) + 1;
  roleCounter.set(baseLabel, count);
  return `${baseLabel} ${khDigits[count - 1] || count}`;
}

function clusterSpeakersFromWindows(
  windows: RawVadWindow[],
  diarize: boolean,
  dramaNaming = false
): {
  assignments: SttSpeakerInfo[];
  speakers: SttSpeakerInfo[];
} {
  if (!diarize || windows.length === 0) {
    const solo: SttSpeakerInfo = {
      id: "spk_1",
      name: dramaNaming ? "តួស្រី ១" : "អ្នកនិយាយ ១",
      color: SPEAKER_COLORS[0],
      gender: "female",
      ageGroup: "adult",
    };
    return {
      assignments: windows.map(() => solo),
      speakers: [solo],
    };
  }

  interface Cluster {
    info: SttSpeakerInfo;
    pitchSum: number;
    pitchCount: number;
    zcrSum: number;
    count: number;
  }

  const clusters: Cluster[] = [];
  const assignments: SttSpeakerInfo[] = [];
  const roleCounter = new Map<string, number>();

  for (const w of windows) {
    let matched: Cluster | null = null;
    let bestScore = Infinity;

    for (const cl of clusters) {
      const avgPitch = cl.pitchCount > 0 ? cl.pitchSum / cl.pitchCount : 0;
      const avgZcr = cl.zcrSum / cl.count;
      let dist = Math.abs(w.zcr - avgZcr) * 180;
      if (w.medianPitchHz > 0 && avgPitch > 0) {
        dist += Math.abs(w.medianPitchHz - avgPitch);
      }
      if (dist < 46 && dist < bestScore) {
        bestScore = dist;
        matched = cl;
      }
    }

    if (!matched) {
      if (clusters.length >= 6) {
        // Pick closest existing speaker cluster
        let fallback = clusters[0];
        let minDist = Infinity;
        for (const cl of clusters) {
          const avgPitch = cl.pitchCount > 0 ? cl.pitchSum / cl.pitchCount : 160;
          const d = Math.abs((w.medianPitchHz || avgPitch) - avgPitch);
          if (d < minDist) {
            minDist = d;
            fallback = cl;
          }
        }
        matched = fallback;
      } else {
        const idx = clusters.length;
        const isFemale = w.medianPitchHz === 0 ? idx % 2 === 0 : w.medianPitchHz > 162;
        const gender: "female" | "male" = isFemale ? "female" : "male";
        const ageGroup: SttSpeakerInfo["ageGroup"] =
          w.medianPitchHz > 285
            ? "child"
            : w.medianPitchHz > 250
            ? "teen"
            : w.medianPitchHz > 0 && w.medianPitchHz < 105
            ? "senior"
            : "adult";
        const info: SttSpeakerInfo = {
          id: `spk_${idx + 1}`,
          name: buildKhmerSpeakerName(gender, ageGroup, idx, dramaNaming, roleCounter),
          color: SPEAKER_COLORS[idx % SPEAKER_COLORS.length],
          gender,
          ageGroup,
        };
        matched = {
          info,
          pitchSum: 0,
          pitchCount: 0,
          zcrSum: 0,
          count: 0,
        };
        clusters.push(matched);
      }
    }

    if (w.medianPitchHz > 0) {
      matched.pitchSum += w.medianPitchHz;
      matched.pitchCount++;
    }
    matched.zcrSum += w.zcr;
    matched.count++;
    assignments.push(matched.info);
  }

  return {
    assignments,
    speakers: clusters.map((c) => c.info),
  };
}

function cleanWhisperTranscriptText(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/\[(?:BLANK_AUDIO|SILENCE|MUSIC|APPLAUSE|NOISE|INAUDIBLE)\]/gi, "")
    .replace(/\((?:music|silence|applause|laughter)\)/gi, "")
    .replace(/^字幕\s*by\s*.*$/gim, "")
    .replace(/^(?:Thank you for watching\.?|Thanks for watching\.?|Please subscribe\.?|Amara\.org|Subtitles by .*|请不吝点赞.*|谢谢观看.*)$/gim, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned;
}

function splitTextByWordsLimit(
  text: string,
  startSec: number,
  endSec: number,
  maxWordsPerLine: number
): Array<{ startSec: number; endSec: number; text: string }> {
  if (!maxWordsPerLine || maxWordsPerLine <= 0) {
    return [{ startSec, endSec, text }];
  }
  const hasSpaces = /\s/.test(text);
  if (hasSpaces) {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length <= maxWordsPerLine) return [{ startSec, endSec, text }];
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += maxWordsPerLine) {
      chunks.push(words.slice(i, i + maxWordsPerLine).join(" "));
    }
    const dur = Math.max(0.4, endSec - startSec);
    const totalChars = Math.max(1, chunks.reduce((s, c) => s + c.length, 0));
    let cursor = startSec;
    return chunks.map((chunk, idx) => {
      const share = (chunk.length / totalChars) * dur;
      const segStart = Number(cursor.toFixed(2));
      const segEnd =
        idx === chunks.length - 1
          ? Number(endSec.toFixed(2))
          : Number(Math.min(endSec, cursor + share).toFixed(2));
      cursor = segEnd;
      return { startSec: segStart, endSec: Math.max(segStart + 0.3, segEnd), text: chunk };
    });
  }

  // CJK / Khmer without spaces: split roughly by char count (~3 chars per word equivalent)
  const charCap = Math.max(10, maxWordsPerLine * 3);
  if (text.length <= charCap) return [{ startSec, endSec, text }];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += charCap) {
    chunks.push(text.slice(i, i + charCap));
  }
  const dur = Math.max(0.4, endSec - startSec);
  let cursor = startSec;
  return chunks.map((chunk, idx) => {
    const share = (chunk.length / text.length) * dur;
    const segStart = Number(cursor.toFixed(2));
    const segEnd =
      idx === chunks.length - 1
        ? Number(endSec.toFixed(2))
        : Number(Math.min(endSec, cursor + share).toFixed(2));
    cursor = segEnd;
    return { startSec: segStart, endSec: Math.max(segStart + 0.3, segEnd), text: chunk };
  });
}

const translationCache = new Map<string, string>();
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function mapGoogleLangCode(code: string): string {
  switch (code) {
    case "auto":
      return "auto";
    case "zh":
    case "zh-CN":
      return "zh-CN";
    case "zh-TW":
      return "zh-TW";
    case "km":
      return "km";
    case "en":
      return "en";
    case "th":
      return "th";
    case "vi":
      return "vi";
    case "ja":
      return "ja";
    case "ko":
      return "ko";
    default:
      return "auto";
  }
}

function mapMyMemoryLang(code: string): string {
  switch (code) {
    case "zh":
    case "zh-CN":
      return "zh-CN";
    case "km":
      return "km";
    case "en":
      return "en";
    case "th":
      return "th";
    case "vi":
      return "vi";
    case "ja":
      return "ja";
    case "ko":
      return "ko";
    default:
      return "en";
  }
}

export function detectTextLanguageHint(text: string): "km" | "zh" | "en" | "th" | "ja" | "ko" {
  if (/[\u1780-\u17FF]/.test(text)) return "km";
  if (/[\u3040-\u30FF]/.test(text)) return "ja";
  if (/[\uAC00-\uD7AF]/.test(text)) return "ko";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh";
  if (/[\u0E00-\u0E7F]/.test(text)) return "th";
  return "en";
}

function cleanTranslatedOutput(raw: string, targetLang: string): string {
  let text = String(raw || "").trim();
  if (!text) return "";
  if (targetLang === "km") {
    text = text
      .replace(/[，、]/g, ", ")
      .replace(/[。]/g, "។ ")
      .replace(/[！]/g, "!")
      .replace(/[？]/g, "?")
      .replace(/[：]/g, "៖ ")
      .replace(/\s+([។ៗ៖!?])/g, "$1")
      .replace(/\s{2,}/g, " ")
      .trim();
  } else {
    text = text.replace(/\s{2,}/g, " ").trim();
  }
  return text;
}

function parseClients5BatchResponse(json: unknown, expectedCount: number): string[] | null {
  if (!Array.isArray(json) || json.length !== expectedCount) return null;
  const results: string[] = [];
  for (const item of json) {
    if (typeof item === "string") {
      results.push(item.trim());
    } else if (Array.isArray(item) && typeof item[0] === "string") {
      results.push(item[0].trim());
    } else {
      return null;
    }
  }
  return results;
}

function prepareTextForTranslation(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  if (/[.!?。！？។]$/.test(clean)) return clean;
  if (/[\u4E00-\u9FFF\u3040-\u30FF]/.test(clean)) return `${clean}。`;
  if (/[\u1780-\u17FF]/.test(clean)) return `${clean}។`;
  return `${clean}.`;
}

async function translateBatchViaClients5(
  texts: string[],
  srcCode: string,
  dstCode: string
): Promise<string[] | null> {
  if (texts.length === 0) return [];
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
    srcCode
  )}&tl=${encodeURIComponent(dstCode)}`;
  const prepared = texts.map(prepareTextForTranslation);
  const body = prepared.map((q) => `q=${encodeURIComponent(q)}`).join("&");
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "User-Agent": BROWSER_UA,
      },
      body,
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const parsed = parseClients5BatchResponse(json, texts.length);
    if (!parsed) return null;
    return parsed.map((line, i) => cleanTranslatedOutput(line, dstCode) || texts[i]);
  } catch {
    return null;
  }
}

async function translateSingleViaGtx(
  clean: string,
  srcCode: string,
  dstCode: string
): Promise<string | null> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      srcCode
    )}&tl=${encodeURIComponent(dstCode)}&dt=t&q=${encodeURIComponent(clean.slice(0, 1800))}`;
    const res = await fetch(url, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown[];
    if (!Array.isArray(json) || !Array.isArray(json[0])) return null;
    const parts = (json[0] as unknown[])
      .map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : ""))
      .join("");
    const cleaned = cleanTranslatedOutput(parts, dstCode);
    return cleaned || null;
  } catch {
    return null;
  }
}

async function translateSingleViaMyMemory(
  clean: string,
  effectiveSrc: string,
  targetLang: string
): Promise<string | null> {
  try {
    const srcPair = mapMyMemoryLang(effectiveSrc);
    const dstPair = mapMyMemoryLang(targetLang);
    if (srcPair === dstPair) return clean;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      clean.slice(0, 480)
    )}&langpair=${encodeURIComponent(`${srcPair}|${dstPair}`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      responseData?: { translatedText?: string };
    };
    const translated = String(json?.responseData?.translatedText || "").trim();
    if (!translated || /MYMEMORY WARNING/i.test(translated)) return null;
    return cleanTranslatedOutput(translated, targetLang);
  } catch {
    return null;
  }
}

function storeTranslationCache(cacheKey: string, value: string): void {
  if (!value) return;
  if (translationCache.size > 2000) {
    const first = translationCache.keys().next().value;
    if (first) translationCache.delete(first);
  }
  translationCache.set(cacheKey, value);
}

export async function translateSingleKeyless(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const clean = text.trim();
  if (!clean) return "";
  const effectiveSrc =
    sourceLang === "auto" ? detectTextLanguageHint(clean) : sourceLang;
  if (effectiveSrc === targetLang) return clean;

  const srcGoogle = mapGoogleLangCode(sourceLang === "auto" ? "auto" : effectiveSrc);
  const dstGoogle = mapGoogleLangCode(targetLang);
  const cacheKey = `${srcGoogle}|${dstGoogle}|${clean}`;
  const cached = translationCache.get(cacheKey);
  if (cached) return cached;

  const viaClients5 = await translateBatchViaClients5([clean], srcGoogle, dstGoogle);
  if (viaClients5?.[0]) {
    storeTranslationCache(cacheKey, viaClients5[0]);
    return viaClients5[0];
  }

  const viaGtx = await translateSingleViaGtx(clean, srcGoogle, dstGoogle);
  if (viaGtx) {
    storeTranslationCache(cacheKey, viaGtx);
    return viaGtx;
  }

  const viaMm = await translateSingleViaMyMemory(clean, effectiveSrc, targetLang);
  if (viaMm) {
    storeTranslationCache(cacheKey, viaMm);
    return viaMm;
  }

  return clean;
}

export async function translateLinesKeylessBatch(
  items: Array<{ id: string; text: string }>,
  sourceLang = "auto",
  targetLang = "km"
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (items.length === 0) return out;

  const dstGoogle = mapGoogleLangCode(targetLang);
  const pending: Array<{ id: string; text: string; srcGoogle: string; cacheKey: string }> = [];

  for (const item of items) {
    const clean = item.text.trim();
    if (!clean) {
      out.set(item.id, "");
      continue;
    }
    const hint = sourceLang === "auto" ? detectTextLanguageHint(clean) : sourceLang;
    if (hint === targetLang) {
      out.set(item.id, clean);
      continue;
    }
    const srcGoogle = mapGoogleLangCode(sourceLang === "auto" ? "auto" : hint);
    const cacheKey = `${srcGoogle}|${dstGoogle}|${clean}`;
    const cached = translationCache.get(cacheKey);
    if (cached) {
      out.set(item.id, cached);
      continue;
    }
    pending.push({ id: item.id, text: clean, srcGoogle, cacheKey });
  }

  if (pending.length === 0) return out;

  // Group into batches of up to 14 lines for multi-q clients5 Google Translate (single HTTP call per batch)
  const BATCH_SIZE = 14;
  const fallbackSingles: typeof pending = [];
  const srcForBatch = sourceLang === "auto" ? "auto" : mapGoogleLangCode(sourceLang);

  for (let i = 0; i < pending.length; i += BATCH_SIZE) {
    const slice = pending.slice(i, i + BATCH_SIZE);
    const translatedSlice = await translateBatchViaClients5(
      slice.map((s) => s.text),
      srcForBatch,
      dstGoogle
    );
    if (translatedSlice && translatedSlice.length === slice.length) {
      for (let j = 0; j < slice.length; j++) {
        const val = translatedSlice[j] || slice[j].text;
        out.set(slice[j].id, val);
        storeTranslationCache(slice[j].cacheKey, val);
      }
    } else {
      fallbackSingles.push(...slice);
    }
  }

  if (fallbackSingles.length > 0) {
    let cursor = 0;
    const workers = Math.min(5, fallbackSingles.length);
    await Promise.all(
      Array.from({ length: workers }, async () => {
        while (cursor < fallbackSingles.length) {
          const entry = fallbackSingles[cursor++];
          const translated = await translateSingleKeyless(
            entry.text,
            sourceLang,
            targetLang
          );
          out.set(entry.id, translated);
        }
      })
    );
  }

  return out;
}

const DETECTABLE_LANG_CANDIDATES: Array<{
  token: string;
  mapped: Exclude<SttLanguage, "auto">;
}> = [
  { token: "<|zh|>", mapped: "zh" },
  { token: "<|yue|>", mapped: "zh" },
  { token: "<|en|>", mapped: "en" },
  { token: "<|km|>", mapped: "km" },
  { token: "<|th|>", mapped: "th" },
  { token: "<|vi|>", mapped: "vi" },
  { token: "<|ja|>", mapped: "ja" },
  { token: "<|ko|>", mapped: "ko" },
];

async function detectSpokenLanguageWithWhisper(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  transcriber: any,
  pcm: Float32Array,
  windows: RawVadWindow[]
): Promise<Exclude<SttLanguage, "auto">> {
  try {
    const langToId = transcriber?.model?.generation_config?.lang_to_id as
      | Record<string, number>
      | undefined;
    if (!langToId || !transcriber?.processor || !transcriber?.model?.forward) {
      return "zh";
    }

    // Pick strongest speech windows up to ~12 seconds so intro music never skews detection
    const sorted = [...windows].sort((a, b) => b.rms - a.rms);
    const maxSamples = 16000 * 12;
    const probeChunks: Float32Array[] = [];
    let gathered = 0;
    for (const w of sorted) {
      if (gathered >= maxSamples) break;
      const s = Math.max(0, Math.floor(w.startSec * 16000));
      const e = Math.min(pcm.length, Math.floor(w.endSec * 16000));
      if (e - s < 3200) continue;
      const take = Math.min(e - s, maxSamples - gathered);
      probeChunks.push(pcm.subarray(s, s + take));
      gathered += take;
    }
    if (gathered < 3200) return "zh";

    const probePcm = new Float32Array(gathered);
    let offset = 0;
    for (const ch of probeChunks) {
      probePcm.set(ch, offset);
      offset += ch.length;
    }

    const inputs = await transcriber.processor(probePcm);
    const startId = BigInt(
      transcriber.model.generation_config?.decoder_start_token_id ?? 50258
    );
    const decoderInputIds = new Tensor("int64", BigInt64Array.from([startId]), [1, 1]);

    const out = (await runWithWhisperMutex(() =>
      transcriber.model.forward({
        input_features: inputs.input_features,
        decoder_input_ids: decoderInputIds,
      })
    )) as { logits?: { data?: Float32Array | number[] } } | null;
    const logits = out?.logits?.data;
    if (!logits) return "zh";

    let bestLang: Exclude<SttLanguage, "auto"> = "zh";
    let bestScore = -Infinity;
    for (const cand of DETECTABLE_LANG_CANDIDATES) {
      const tid = langToId[cand.token];
      if (typeof tid !== "number" || tid >= logits.length) continue;
      const score = Number(logits[tid]);
      if (Number.isFinite(score) && score > bestScore) {
        bestScore = score;
        bestLang = cand.mapped;
      }
    }
    return bestLang;
  } catch {
    return "zh";
  }
}

export async function transcribeAudioKeyless(params: {
  pcm: Float32Array;
  durationSec: number;
  offsetSec?: number;
  language?: SttLanguage;
  modelMode?: SttModelMode;
  diarize?: boolean;
  dramaNaming?: boolean;
  translateTo?: SttTranslateTarget;
  maxWordsPerLine?: number;
  waveformPeaks?: number[];
  peaksPerSec?: number;
  signal?: AbortSignal;
  onSegment?: (seg: SttSegment) => void;
}): Promise<SttTranscriptionResult> {
  const {
    pcm,
    durationSec,
    offsetSec = 0,
    language = "auto",
    modelMode = "balanced",
    diarize = true,
    dramaNaming = false,
    translateTo = "none",
    maxWordsPerLine = 0,
    waveformPeaks = computeWaveformPeaksFromPcm(pcm, 16000, 35),
    peaksPerSec = 35,
    signal,
    onSegment,
  } = params;

  const windows = detectVadWindows(pcm, 16000);
  let effectiveModelId = resolveWhisperModelId(language, modelMode);
  if (windows.length === 0) {
    return {
      segments: [],
      speakers: [],
      durationSec,
      modelUsed: effectiveModelId,
      languageUsed: language,
      waveformPeaks,
      peaksPerSec,
    };
  }

  let transcriber = await getWhisperPipeline(effectiveModelId);
  let effectiveLang: string = language;

  // Detect real spoken language when language === "auto" so @huggingface/transformers never defaults to English
  if (language === "auto" && !effectiveModelId.includes("khmer")) {
    const detected = await detectSpokenLanguageWithWhisper(transcriber, pcm, windows);
    effectiveLang = detected;
    if (detected === "km") {
      effectiveModelId = resolveWhisperModelId("km", "khmer");
      transcriber = await getWhisperPipeline(effectiveModelId);
    }
  }

  const isDedicatedKhmerModel = effectiveModelId.includes("khmer");
  const { assignments, speakers } = clusterSpeakersFromWindows(windows, diarize, dramaNaming);
  const segments: SttSegment[] = [];
  const batchStamp = Date.now();

  const whisperOpts: Record<string, unknown> = {
    return_timestamps: true,
    task: "transcribe",
    condition_on_prev_tokens: false,
    no_repeat_ngram_size: 3,
    repetition_penalty: 1.08,
  };
  if (!isDedicatedKhmerModel && effectiveLang !== "auto") {
    whisperOpts.language = effectiveLang;
  }

  for (let i = 0; i < windows.length; i++) {
    if (signal?.aborted) break;
    const win = windows[i];
    const spk = assignments[i];
    const sIdx = Math.max(0, Math.floor(win.startSec * 16000));
    const eIdx = Math.min(pcm.length, Math.floor(win.endSec * 16000));
    if (eIdx - sIdx < 3200) continue; // skip <0.2s micro blips

    const slice = pcm.subarray(sIdx, eIdx);
    const result = await runWithWhisperMutex(async () => {
      if (signal?.aborted) return null;
      return transcriber(slice, whisperOpts);
    });
    if (!result || signal?.aborted) break;

    const rawChunks: Array<{ timestamp?: [number, number | null]; text?: string }> =
      Array.isArray(result?.chunks) && result.chunks.length > 0
        ? result.chunks
        : [{ timestamp: [0, win.endSec - win.startSec], text: String(result?.text || "") }];

    const pendingWindowLines: Array<{
      id: string;
      startSec: number;
      endSec: number;
      text: string;
    }> = [];

    for (let cIdx = 0; cIdx < rawChunks.length; cIdx++) {
      const ch = rawChunks[cIdx];
      const text = cleanWhisperTranscriptText(String(ch.text || ""));
      if (!text) continue;

      const relStart = Number(ch.timestamp?.[0] ?? 0) || 0;
      const rawRelEnd = ch.timestamp?.[1];
      const relEnd =
        typeof rawRelEnd === "number" && rawRelEnd > relStart
          ? rawRelEnd
          : win.endSec - win.startSec;

      const absStart = Number((offsetSec + win.startSec + relStart).toFixed(2));
      const absEnd = Number(
        Math.max(absStart + 0.35, offsetSec + Math.min(win.endSec, win.startSec + relEnd)).toFixed(2)
      );

      const subLines = splitTextByWordsLimit(text, absStart, absEnd, maxWordsPerLine);
      for (const sub of subLines) {
        const segId = `stt_${batchStamp}_${segments.length + pendingWindowLines.length}`;
        pendingWindowLines.push({
          id: segId,
          startSec: sub.startSec,
          endSec: sub.endSec,
          text: sub.text,
        });
      }
    }

    if (pendingWindowLines.length === 0) continue;

    let translatedMap: Map<string, string> | null = null;
    if (translateTo && translateTo !== "none") {
      translatedMap = await translateLinesKeylessBatch(
        pendingWindowLines.map((l) => ({ id: l.id, text: l.text })),
        effectiveLang,
        translateTo
      );
    }

    for (const line of pendingWindowLines) {
      const translatedText = translatedMap?.get(line.id);
      const seg: SttSegment = {
        id: line.id,
        startSec: line.startSec,
        endSec: line.endSec,
        speakerId: spk.id,
        speakerName: spk.name,
        speakerColor: spk.color,
        speakerGender: spk.gender,
        speakerAgeGroup: spk.ageGroup,
        text: line.text,
        ...(translatedText ? { translatedText } : {}),
      };
      segments.push(seg);
      onSegment?.(seg);
    }
  }

  return {
    segments,
    speakers,
    durationSec,
    modelUsed: effectiveModelId,
    languageUsed: effectiveLang,
    waveformPeaks,
    peaksPerSec,
  };
}
