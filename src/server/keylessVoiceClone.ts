import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  computeWaveformPeaksFromPcm,
  decodeMediaBufferTo16kPcm,
  detectTextLanguageHint,
  detectVadWindows,
  transcribeAudioKeyless,
  type SttLanguage,
} from "./keylessStt.ts";

const execFileAsync = promisify(execFile);

export interface CustomClonedVoiceRecord {
  id: string;
  name: string;
  language: "Khmer" | "English" | "Chinese";
  gender: "female" | "male";
  ageGroup: "child" | "teen" | "adult" | "senior";
  ageYears?: number;
  category: string;
  format: "wav";
  filePath: string;
  sampleUrl: string;
  refText: string;
  recommendedPreset: "storyteller" | "news_anchor" | "short_reel" | "teacher" | "singing";
  khmerRole: string;
  conversationalPersona: string;
  conversationalSample: string;
  prebuiltVoice: "Kore" | "Zephyr" | "Puck" | "Charon" | "Fenrir";
  ageLabel: string;
  durationSec: number;
  pitchHz: number;
  waveformPeaks: number[];
  createdAt: string;
  isCustomClone: true;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_-]{3,80}\.wav$/;

export function getCustomVoicesDir(): string {
  const dir = path.resolve(process.cwd(), "public", "assets", "custom-voices");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getManifestPath(): string {
  return path.join(getCustomVoicesDir(), "manifest.json");
}

export function isValidCustomVoiceFilename(filename: string): boolean {
  return SAFE_FILENAME_RE.test(filename);
}

export function resolveCustomVoicePath(sampleUrl?: string): string | undefined {
  if (!sampleUrl || typeof sampleUrl !== "string") return undefined;
  const cleanUrl = sampleUrl.split("?")[0];
  if (!cleanUrl.includes("/assets/custom-voices/")) return undefined;
  const base = path.basename(cleanUrl);
  if (!isValidCustomVoiceFilename(base)) return undefined;
  const abs = path.join(getCustomVoicesDir(), base);
  if (!fs.existsSync(abs) || fs.statSync(abs).size <= 44) return undefined;
  return abs;
}

export function listCustomVoices(): CustomClonedVoiceRecord[] {
  const manifestPath = getManifestPath();
  if (!fs.existsSync(manifestPath)) return [];
  try {
    const raw = fs.readFileSync(manifestPath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const dir = getCustomVoicesDir();
    return parsed.filter((item): item is CustomClonedVoiceRecord => {
      if (!item || typeof item !== "object" || typeof item.id !== "string") return false;
      if (!SAFE_ID_RE.test(item.id)) return false;
      const wavPath = path.join(dir, `${item.id}.wav`);
      return fs.existsSync(wavPath) && fs.statSync(wavPath).size > 44;
    });
  } catch {
    return [];
  }
}

function writeManifest(items: CustomClonedVoiceRecord[]): void {
  const manifestPath = getManifestPath();
  fs.writeFileSync(manifestPath, JSON.stringify(items, null, 2), "utf-8");
}

export function getCustomVoiceById(id: string): CustomClonedVoiceRecord | undefined {
  if (!SAFE_ID_RE.test(id)) return undefined;
  return listCustomVoices().find((v) => v.id === id);
}

export function deleteCustomVoice(id: string): boolean {
  if (!SAFE_ID_RE.test(id)) return false;
  const list = listCustomVoices();
  const next = list.filter((v) => v.id !== id);
  if (next.length === list.length) return false;
  writeManifest(next);
  const wavPath = path.join(getCustomVoicesDir(), `${id}.wav`);
  try {
    if (fs.existsSync(wavPath)) fs.unlinkSync(wavPath);
  } catch {
    // ignore unlink failure
  }
  return true;
}

export function updateCustomVoiceMetadata(
  id: string,
  patch: Partial<Pick<CustomClonedVoiceRecord, "name" | "gender" | "ageGroup" | "refText" | "language">>
): CustomClonedVoiceRecord | null {
  if (!SAFE_ID_RE.test(id)) return null;
  const list = listCustomVoices();
  const idx = list.findIndex((v) => v.id === id);
  if (idx === -1) return null;
  const current = list[idx];
  const updated: CustomClonedVoiceRecord = {
    ...current,
    name: patch.name?.trim() ? patch.name.trim() : current.name,
    gender: patch.gender === "male" || patch.gender === "female" ? patch.gender : current.gender,
    ageGroup:
      patch.ageGroup === "child" ||
      patch.ageGroup === "teen" ||
      patch.ageGroup === "adult" ||
      patch.ageGroup === "senior"
        ? patch.ageGroup
        : current.ageGroup,
    language: patch.language || current.language,
    refText: typeof patch.refText === "string" ? patch.refText.trim() : current.refText,
  };
  updated.khmerRole = `សំឡេង Clone · ${
    updated.gender === "female" ? "ស្រី" : "ប្រុស"
  } (${updated.durationSec.toFixed(1)}s)`;
  updated.prebuiltVoice = updated.gender === "female" ? "Zephyr" : "Charon";
  list[idx] = updated;
  writeManifest(list);
  return updated;
}

export function inferVoiceLanguageLabel(
  hint: string,
  text?: string
): "Khmer" | "English" | "Chinese" {
  if (hint === "km") return "Khmer";
  if (hint === "zh") return "Chinese";
  if (hint === "en") return "English";
  if (text && text.trim()) {
    const detected = detectTextLanguageHint(text);
    if (detected === "km") return "Khmer";
    if (detected === "zh") return "Chinese";
    return "English";
  }
  return "Khmer";
}

export function inferAcousticProfileFromPcm(pcm: Float32Array): {
  pitchHz: number;
  gender: "female" | "male";
  ageGroup: "child" | "teen" | "adult" | "senior";
} {
  const windows = detectVadWindows(pcm, 16000);
  const pitches = windows
    .map((w) => w.medianPitchHz)
    .filter((p) => Number.isFinite(p) && p >= 65 && p <= 360)
    .sort((a, b) => a - b);

  const pitchHz =
    pitches.length > 0 ? Math.round(pitches[Math.floor(pitches.length / 2)]) : 175;
  const gender: "female" | "male" = pitchHz >= 162 ? "female" : "male";
  const ageGroup: "child" | "teen" | "adult" | "senior" =
    pitchHz >= 245
      ? "child"
      : pitchHz >= 215
      ? "teen"
      : pitchHz > 0 && pitchHz <= 105
      ? "senior"
      : "adult";

  return { pitchHz, gender, ageGroup };
}

export async function prepareCleanCloneSampleWav(params: {
  inputBuffer: Buffer;
  extHint?: string;
  trimStartSec?: number;
  trimEndSec?: number;
  maxDurationSec?: number;
}): Promise<{
  wavBuffer: Buffer;
  pcm16k: Float32Array;
  durationSec: number;
  waveformPeaks: number[];
  pitchHz: number;
  detectedGender: "female" | "male";
  detectedAgeGroup: "child" | "teen" | "adult" | "senior";
}> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-vclone-prep-"));
  const safeExt = (params.extHint || ".wav").startsWith(".")
    ? params.extHint || ".wav"
    : `.${params.extHint}`;
  const inPath = path.join(tmpDir, `raw${safeExt || ".wav"}`);
  const outWavPath = path.join(tmpDir, "clean48k.wav");

  try {
    fs.writeFileSync(inPath, params.inputBuffer);
    const maxDur = Math.max(4, Math.min(28, params.maxDurationSec ?? 22));
    const hasStart =
      typeof params.trimStartSec === "number" &&
      Number.isFinite(params.trimStartSec) &&
      params.trimStartSec > 0;
    const hasEnd =
      typeof params.trimEndSec === "number" &&
      Number.isFinite(params.trimEndSec) &&
      params.trimEndSec > (hasStart ? params.trimStartSec! : 0) + 0.5;

    const args: string[] = ["-y"];
    if (hasStart) {
      args.push("-ss", params.trimStartSec!.toFixed(3));
    }
    if (hasEnd) {
      const cappedEnd = Math.min(
        params.trimEndSec!,
        (hasStart ? params.trimStartSec! : 0) + maxDur
      );
      args.push("-to", cappedEnd.toFixed(3));
    } else {
      args.push("-t", String(maxDur));
    }
    args.push(
      "-i",
      inPath,
      "-vn",
      "-af",
      "highpass=f=75,loudnorm=I=-16:TP=-1.5:LRA=11",
      "-ar",
      "48000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      outWavPath
    );

    await execFileAsync("ffmpeg", args, { timeout: 60000 });
    const wavBuffer = fs.readFileSync(outWavPath);
    if (wavBuffer.length <= 44) {
      throw new Error("មិនអាចដំណើរការឯកសារសំឡេងនេះបានទេ (សំឡេងទទេ)។");
    }

    const decoded16k = await decodeMediaBufferTo16kPcm(wavBuffer, ".wav");
    const acoustic = inferAcousticProfileFromPcm(decoded16k.pcm);
    const waveformPeaks = computeWaveformPeaksFromPcm(decoded16k.pcm, 16000, 35);

    return {
      wavBuffer,
      pcm16k: decoded16k.pcm,
      durationSec: decoded16k.durationSec,
      waveformPeaks,
      pitchHz: acoustic.pitchHz,
      detectedGender: acoustic.gender,
      detectedAgeGroup: acoustic.ageGroup,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export async function createCustomClonedVoice(params: {
  inputBuffer: Buffer;
  extHint?: string;
  name: string;
  gender?: "auto" | "female" | "male";
  ageGroup?: "auto" | "child" | "teen" | "adult" | "senior";
  languageHint?: SttLanguage;
  refText?: string;
  trimStartSec?: number;
  trimEndSec?: number;
  autoTranscribe?: boolean;
}): Promise<CustomClonedVoiceRecord> {
  const prepared = await prepareCleanCloneSampleWav({
    inputBuffer: params.inputBuffer,
    extHint: params.extHint,
    trimStartSec: params.trimStartSec,
    trimEndSec: params.trimEndSec,
    maxDurationSec: 20,
  });

  if (prepared.durationSec < 1.2) {
    throw new Error("សំឡេងគំរូខ្លីពេក — សូមផ្តល់សំឡេងយ៉ាងតិច ២–១៥ វិនាទី ដើម្បី Clone បានច្បាស់។");
  }

  let refText = (params.refText || "").trim();
  if (!refText && params.autoTranscribe !== false) {
    try {
      const langHint = params.languageHint || "auto";
      const sttRes = await transcribeAudioKeyless({
        pcm: prepared.pcm16k,
        durationSec: prepared.durationSec,
        language: langHint,
        modelMode: langHint === "km" ? "khmer" : "balanced",
        diarize: false,
        translateTo: "none",
        waveformPeaks: prepared.waveformPeaks,
        peaksPerSec: 35,
      });
      refText = sttRes.segments
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join(" ")
        .trim();
    } catch {
      // Non-fatal: Pure Reference Cloning still works even without refText
    }
  }

  const resolvedGender: "female" | "male" =
    params.gender === "female" || params.gender === "male"
      ? params.gender
      : prepared.detectedGender;
  const resolvedAgeGroup: "child" | "teen" | "adult" | "senior" =
    params.ageGroup === "child" ||
    params.ageGroup === "teen" ||
    params.ageGroup === "adult" ||
    params.ageGroup === "senior"
      ? params.ageGroup
      : prepared.detectedAgeGroup;

  const id = `clone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const dir = getCustomVoicesDir();
  const wavFilename = `${id}.wav`;
  const wavAbsPath = path.join(dir, wavFilename);
  fs.writeFileSync(wavAbsPath, prepared.wavBuffer);

  const cleanName = params.name.trim() || `សំឡេង Clone #${listCustomVoices().length + 1}`;
  const languageLabel = inferVoiceLanguageLabel(params.languageHint || "auto", refText);
  const ageYears =
    resolvedAgeGroup === "child"
      ? 8
      : resolvedAgeGroup === "teen"
      ? 16
      : resolvedAgeGroup === "senior"
      ? 68
      : 28;
  const ageLabelText =
    resolvedAgeGroup === "child"
      ? "កុមារ (Clone)"
      : resolvedAgeGroup === "teen"
      ? "យុវវ័យ (Clone)"
      : resolvedAgeGroup === "senior"
      ? "មនុស្សចាស់ (Clone)"
      : "ពេញវ័យ (Clone)";

  const record: CustomClonedVoiceRecord = {
    id,
    name: cleanName,
    language: languageLabel,
    gender: resolvedGender,
    ageGroup: resolvedAgeGroup,
    ageYears,
    category: "Custom Clone",
    format: "wav",
    filePath: wavFilename,
    sampleUrl: `/assets/custom-voices/${wavFilename}`,
    refText,
    recommendedPreset: "storyteller",
    khmerRole: `សំឡេង Clone ផ្ទាល់ខ្លួន · ${
      resolvedGender === "female" ? "ស្រី" : "ប្រុស"
    } (${prepared.durationSec.toFixed(1)}s)`,
    conversationalPersona: `Zero-shot cloned custom speaker (${resolvedGender}, ${prepared.pitchHz}Hz pitch) with authentic natural timbre and human breathing`,
    conversationalSample:
      refText ||
      "នេះជាគំរូសំឡេងដែលបាន Clone ដោយស្វ័យប្រវត្តិសម្រាប់អានអត្ថបទ និងបញ្ចូលសំឡេងរឿង។",
    prebuiltVoice: resolvedGender === "female" ? "Zephyr" : "Charon",
    ageLabel: ageLabelText,
    durationSec: prepared.durationSec,
    pitchHz: prepared.pitchHz,
    waveformPeaks: prepared.waveformPeaks,
    createdAt: new Date().toISOString(),
    isCustomClone: true,
  };

  const existing = listCustomVoices();
  writeManifest([record, ...existing]);
  return record;
}

export async function applySpeedAndPitchToWav(
  wavBuffer: Buffer,
  speedRate = 1.0,
  pitchSemitones = 0
): Promise<Buffer> {
  const safeSpeed = Math.max(0.7, Math.min(1.4, Number(speedRate) || 1.0));
  const safeSemi = Math.max(-6, Math.min(6, Number(pitchSemitones) || 0));
  if (Math.abs(safeSpeed - 1.0) < 0.015 && Math.abs(safeSemi) < 0.15) {
    return wavBuffer;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-vclone-fx-"));
  const inPath = path.join(tmpDir, "in.wav");
  const outPath = path.join(tmpDir, "out.wav");
  try {
    fs.writeFileSync(inPath, wavBuffer);
    const pitchFactor = Math.pow(2, safeSemi / 12);
    const shiftedRate = Math.round(48000 * pitchFactor);
    const combinedTempo = safeSpeed / pitchFactor;

    // Split atempo if outside [0.5, 2.0] just in case
    const tempoFilters: string[] = [];
    let remaining = combinedTempo;
    while (remaining > 1.95) {
      tempoFilters.push("atempo=1.95");
      remaining /= 1.95;
    }
    while (remaining < 0.52) {
      tempoFilters.push("atempo=0.52");
      remaining /= 0.52;
    }
    tempoFilters.push(`atempo=${remaining.toFixed(4)}`);

    const filters = [
      "aresample=48000",
      `asetrate=${shiftedRate}`,
      "aresample=48000",
      ...tempoFilters,
    ];

    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-i",
        inPath,
        "-af",
        filters.join(","),
        "-ar",
        "48000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        outPath,
      ],
      { timeout: 25000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

export async function transcodeWavToMp3(wavBuffer: Buffer): Promise<Buffer> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "apsaradub-vclone-mp3-"));
  const inPath = path.join(tmpDir, "in.wav");
  const outPath = path.join(tmpDir, "out.mp3");
  try {
    fs.writeFileSync(inPath, wavBuffer);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", inPath, "-vn", "-ar", "48000", "-ac", "1", "-b:a", "192k", outPath],
      { timeout: 25000 }
    );
    return fs.readFileSync(outPath);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}
