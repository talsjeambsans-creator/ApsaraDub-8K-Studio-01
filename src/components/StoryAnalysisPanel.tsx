import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  Copy,
  Download,
  Film,
  Loader2,
  Mic,
  Pause,
  Play,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import {
  APSARA_VOICES,
  EMOTION_MODES,
  VOICE_PRESETS,
  type ApsaraVoice,
  type EmotionKey,
} from "../data/apsaraCatalog";
import type {
  DramaCue,
  DramaGenre,
  DubEngine,
  StoryAnalysisResult,
  StoryNarrationSegment,
  StoryRefinedCue,
} from "../types/drama";
import { formatTimecode } from "../utils/audioMedia";
import { saveDownloadedFile } from "../utils/downloadFolder";
import { fetchJsonSafe } from "../utils/safeFetchJson";

interface StoryAnalysisPanelProps {
  cues: DramaCue[];
  voices?: ApsaraVoice[];
  dramaGenre: DramaGenre;
  dubEngine: DubEngine;
  videoUrl: string | null;
  mediaTitle: string;
  duration: number;
  analysis: StoryAnalysisResult | null;
  extraNotes: string;
  isAnalyzing: boolean;
  analysisError: string | null;
  onChangeDramaGenre: (genre: DramaGenre) => void;
  onChangeExtraNotes: (notes: string) => void;
  onChangeAnalysis: (next: StoryAnalysisResult | null) => void;
  onRunAnalysis: (includeVideoFrames: boolean) => void;
  onApplyRefinedCues: (
    updates: Array<{ id: string; khmerText: string; emotion?: EmotionKey }>
  ) => void;
  onSendNarrationToTimeline: (
    segments: StoryNarrationSegment[],
    narratorVoiceId: string
  ) => void;
}

const GENRE_LABELS: Record<DramaGenre, string> = {
  palace: "បុរាណ / រាជវាំង",
  wuxia: "គុននិយម / ទេពអប្សរ",
  modern: "សម័យទំនើប",
};

export async function extractVideoKeyframesForStory(
  videoUrl: string,
  durationSec: number,
  frameCount = 4
): Promise<Array<{ timeSec: number; imageBase64: string; mimeType: string }>> {
  if (!videoUrl || typeof document === "undefined") return [];

  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    let finished = false;
    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };
    const finish = (
      frames: Array<{ timeSec: number; imageBase64: string; mimeType: string }>
    ) => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(frames);
    };

    const timeout = window.setTimeout(() => finish([]), 8000);

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish([]);
    };

    video.onloadedmetadata = async () => {
      try {
        const dur = Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : Math.max(2, durationSec);
        const targetW = Math.min(480, Math.max(240, video.videoWidth || 480));
        const ratio =
          video.videoWidth > 0 && video.videoHeight > 0
            ? video.videoHeight / video.videoWidth
            : 9 / 16;
        const targetH = Math.max(135, Math.round(targetW * ratio));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          window.clearTimeout(timeout);
          finish([]);
          return;
        }

        const frames: Array<{
          timeSec: number;
          imageBase64: string;
          mimeType: string;
        }> = [];
        const stamps = Array.from({ length: frameCount }, (_, i) =>
          Math.min(
            Math.max(0.15, ((i + 0.5) / frameCount) * dur),
            Math.max(0.2, dur - 0.15)
          )
        );

        for (const t of stamps) {
          await new Promise<void>((resSeek) => {
            let resolved = false;
            const done = () => {
              if (!resolved) {
                resolved = true;
                resSeek();
              }
            };
            const tmr = window.setTimeout(done, 1500);
            video.onseeked = () => {
              window.clearTimeout(tmr);
              done();
            };
            video.currentTime = t;
          });
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.65);
          const b64 = dataUrl.split(",")[1] || "";
          if (b64.length > 32) {
            frames.push({
              timeSec: Number(t.toFixed(1)),
              imageBase64: b64,
              mimeType: "image/jpeg",
            });
          }
        }
        window.clearTimeout(timeout);
        finish(frames);
      } catch {
        window.clearTimeout(timeout);
        finish([]);
      }
    };

    video.src = videoUrl;
  });
}

export const StoryAnalysisPanel: React.FC<StoryAnalysisPanelProps> = ({
  cues,
  voices = APSARA_VOICES,
  dramaGenre,
  dubEngine,
  videoUrl,
  mediaTitle,
  duration,
  analysis,
  extraNotes,
  isAnalyzing,
  analysisError,
  onChangeDramaGenre,
  onChangeExtraNotes,
  onChangeAnalysis,
  onRunAnalysis,
  onApplyRefinedCues,
  onSendNarrationToTimeline,
}) => {
  const [outputMode, setOutputMode] = useState<"dialogue" | "recap">("dialogue");
  const [includeVideoFrames, setIncludeVideoFrames] = useState<boolean>(true);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [appliedFlash, setAppliedFlash] = useState<string | null>(null);
  const [copiedRecap, setCopiedRecap] = useState(false);

  // Narrator TTS preview state
  const defaultNarratorVoice = useMemo(
    () =>
      voices.find((v) => v.gender === "male" && v.ageGroup === "adult")?.id ||
      voices[0]?.id ||
      "",
    [voices]
  );
  const [narratorVoiceId, setNarratorVoiceId] = useState<string>(defaultNarratorVoice);
  const [narratorEmotion, setNarratorEmotion] = useState<EmotionKey>("natural");
  const [isSynthPreview, setIsSynthPreview] = useState(false);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!narratorVoiceId && defaultNarratorVoice) {
      setNarratorVoiceId(defaultNarratorVoice);
    }
  }, [narratorVoiceId, defaultNarratorVoice]);

  useEffect(() => {
    if (!analysis?.refinedCues) return;
    const next: Record<string, boolean> = {};
    for (const rc of analysis.refinedCues) {
      next[rc.id] = true;
    }
    setSelectedIds(next);
  }, [analysis]);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
    };
  }, []);

  const cueById = useMemo(() => {
    const map = new Map<string, DramaCue>();
    for (const c of cues) map.set(c.id, c);
    return map;
  }, [cues]);

  const refinedList: StoryRefinedCue[] = analysis?.refinedCues ?? [];
  const selectedCount = useMemo(
    () => refinedList.filter((rc) => selectedIds[rc.id]).length,
    [refinedList, selectedIds]
  );

  const handleToggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const rc of refinedList) next[rc.id] = checked;
    setSelectedIds(next);
  };

  const handleEditRefinedLine = (id: string, nextText: string) => {
    if (!analysis) return;
    onChangeAnalysis({
      ...analysis,
      refinedCues: analysis.refinedCues.map((rc) =>
        rc.id === id ? { ...rc, refinedKhmerText: nextText } : rc
      ),
    });
  };

  const handleEditSegment = (
    idx: number,
    patch: Partial<StoryNarrationSegment>
  ) => {
    if (!analysis) return;
    const nextSegments = analysis.narrationSegments.map((seg, i) =>
      i === idx ? { ...seg, ...patch } : seg
    );
    onChangeAnalysis({
      ...analysis,
      narrationSegments: nextSegments,
      fullRecapScript: nextSegments.map((s) => s.narrationKhmer).join("\n\n"),
    });
  };

  const handleApplySelected = () => {
    const updates = refinedList
      .filter((rc) => selectedIds[rc.id] && rc.refinedKhmerText.trim())
      .map((rc) => ({
        id: rc.id,
        khmerText: rc.refinedKhmerText.trim(),
        emotion: rc.suggestedEmotion,
      }));
    if (updates.length === 0) return;
    onApplyRefinedCues(updates);
    setAppliedFlash(`បានអនុវត្ត ${updates.length} ឃ្លាទៅលើ Timeline រួចរាល់`);
    window.setTimeout(() => setAppliedFlash(null), 3500);
  };

  const handleApplyAll = () => {
    const updates = refinedList
      .filter((rc) => rc.refinedKhmerText.trim())
      .map((rc) => ({
        id: rc.id,
        khmerText: rc.refinedKhmerText.trim(),
        emotion: rc.suggestedEmotion,
      }));
    if (updates.length === 0) return;
    onApplyRefinedCues(updates);
    setAppliedFlash(`បានអនុវត្តទាំង ${updates.length} ឃ្លាទៅលើ Timeline រួចរាល់`);
    window.setTimeout(() => setAppliedFlash(null), 3500);
  };

  const handleCopyRecap = async () => {
    if (!analysis?.fullRecapScript) return;
    try {
      await navigator.clipboard.writeText(analysis.fullRecapScript);
      setCopiedRecap(true);
      window.setTimeout(() => setCopiedRecap(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadRecapTxt = () => {
    if (!analysis?.fullRecapScript) return;
    const lines: string[] = [];
    if (analysis.plotSummary) {
      lines.push("=== សង្ខេបសាច់រឿង ===", analysis.plotSummary, "");
    }
    lines.push("=== អត្ថបទសម្រាយសាច់រឿង ===", analysis.fullRecapScript);
    if (analysis.narrationSegments.length > 0) {
      lines.push("", "=== ផ្នែកតាមពេលវេលា ===");
      analysis.narrationSegments.forEach((seg, idx) => {
        lines.push(
          `[${idx + 1}] ${formatTimecode(seg.startSec)} - ${formatTimecode(seg.endSec)} | ${seg.title}`,
          seg.narrationKhmer,
          ""
        );
      });
    }
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    void saveDownloadedFile(blob, "apsaradub-story-recap-khmer.txt");
  };

  const handlePreviewNarratorAudio = async () => {
    if (!analysis?.fullRecapScript.trim()) return;
    if (isPlayingPreview && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
      return;
    }

    const voice = voices.find((v) => v.id === narratorVoiceId) || voices[0];
    if (!voice) return;

    setPreviewError(null);
    setIsSynthPreview(true);
    try {
      const sampleText =
        analysis.narrationSegments[0]?.narrationKhmer ||
        analysis.fullRecapScript.slice(0, 450);
      const activeEngine =
        dubEngine === "auto"
          ? voice.sampleUrl
            ? "auto"
            : "edge"
          : dubEngine;
      const presetConfig = VOICE_PRESETS.storyteller;

      const data = await fetchJsonSafe<{
        audioBase64: string;
        mimeType?: string;
      }>(
        "/api/dub/synthesize",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: sampleText,
            voiceName: voice.name,
            sampleUrl: voice.sampleUrl,
            refText: voice.refText,
            gender: voice.gender,
            ageGroup: voice.ageGroup,
            ageYears: voice.ageYears,
            emotion: narratorEmotion,
            breathLevel: "natural",
            preset: presetConfig.key,
            style: presetConfig.style,
            persona: voice.conversationalPersona,
            engine: activeEngine,
            targetPitchHz: voice.pitchHz,
          }),
        },
        { fallbackError: "មិនអាចបង្កើតសំឡេងអ្នកនិទានរឿងបានទេ" }
      );

      const url = `data:${data.mimeType || "audio/wav"};base64,${data.audioBase64}`;
      setPreviewAudioUrl(url);
      if (previewAudioRef.current) {
        previewAudioRef.current.src = url;
        await previewAudioRef.current.play();
        setIsPlayingPreview(true);
      }
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : "បរាជ័យក្នុងការសាកសំឡេងអ្នកនិទានរឿង"
      );
    } finally {
      setIsSynthPreview(false);
    }
  };

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 md:px-6 py-5 space-y-5">
      <audio
        ref={previewAudioRef}
        onEnded={() => setIsPlayingPreview(false)}
        onPause={() => setIsPlayingPreview(false)}
        className="hidden"
      />

      {/* Top Context & Analysis Launcher Card */}
      <section className="rounded-lg bg-[#121722] border border-white/10 overflow-hidden">
        <div className="px-5 py-3.5 bg-[#0F141E] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <span>វិភាគសាច់រឿង &amp; សម្រាយន័យឱ្យស៊ីនឹងសាច់រឿង</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span>ប្រភព៖ {cues.length} ឃ្លាលើ Timeline</span>
              <span aria-hidden="true">·</span>
              <span>
                {videoUrl
                  ? `វីដេអូ៖ ${mediaTitle || "បានភ្ជាប់"}`
                  : "មិនទាន់មានវីដេអូ (វិភាគពីឃ្លា & អត្ថបទ)"}
              </span>
              <span aria-hidden="true">·</span>
              <span>សំនួនវោហារ៖ {GENRE_LABELS[dramaGenre]}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Genre Switcher synced with Studio */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10">
              {(["palace", "wuxia", "modern"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => onChangeDramaGenre(g)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    dramaGenre === g
                      ? "bg-amber-500 text-slate-950 font-semibold"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {GENRE_LABELS[g]}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isAnalyzing || (cues.length === 0 && !extraNotes.trim())}
              onClick={() => onRunAnalysis(includeVideoFrames && Boolean(videoUrl))}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>កំពុងវិភាគសាច់រឿង...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>វិភាគសាច់រឿង &amp; សម្រាយន័យ</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 space-y-1.5">
            <label
              htmlFor="story-extra-notes"
              className="text-xs font-medium text-slate-300 block"
            >
              ព័ត៌មានសាច់រឿង ឬអត្ថបទបន្ថែម (ស្រេចចិត្ត)
            </label>
            <textarea
              id="story-extra-notes"
              rows={2}
              value={extraNotes}
              onChange={(e) => onChangeExtraNotes(e.target.value)}
              placeholder="បិទភ្ជាប់សាច់រឿងសង្ខេប ឈ្មោះតួអង្គ ទំនាក់ទំនង (ឧ. ព្រះនាង និងអង្គរក្ស) ឬអត្ថបទភាសាចិន/ខ្មែរបន្ថែម..."
              className="w-full rounded-lg bg-[#0B0E14] border border-white/15 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 resize-y"
            />
          </div>

          <div className="space-y-2.5 pt-1 lg:pt-5">
            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeVideoFrames && Boolean(videoUrl)}
                disabled={!videoUrl}
                onChange={(e) => setIncludeVideoFrames(e.target.checked)}
                className="mt-0.5 accent-amber-500 rounded"
              />
              <span className={!videoUrl ? "opacity-50" : ""}>
                <span className="font-medium block">
                  ភ្ជាប់រូបភាពឈុតឆាកវីដេអូ (៤ ស៊ុម)
                </span>
                <span className="text-[11px] text-slate-400">
                  {videoUrl
                    ? "ជួយ AI មើលបរិយាកាស ឈុតសម្លៀកបំពាក់ និងទឹកមុខតួអង្គ។"
                    : "សូមផ្ទុកវីដេអូជាមុន ដើម្បីប្រើការវិភាគរូបភាព។"}
                </span>
              </span>
            </label>

            {appliedFlash && (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{appliedFlash}</span>
              </div>
            )}

            {analysisError && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                {analysisError}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Results Split or Empty State */}
      {!analysis && !isAnalyzing ? (
        <div className="rounded-lg bg-[#121722] border border-white/10 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center mx-auto">
            <Wand2 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-semibold text-white">
            ត្រៀមវិភាគសាច់រឿង និងសម្រាយន័យឱ្យស៊ីសង្វាក់គ្នា
          </h3>
          <p className="text-xs text-slate-400 max-w-xl mx-auto leading-relaxed">
            ចុចប៊ូតុង <strong className="text-amber-300">វិភាគសាច់រឿង &amp; សម្រាយន័យ</strong> ខាងលើ
            ដើម្បីឱ្យ AI យល់ដឹងពីទំនាក់ទំនងតួអង្គ ពាក្យគោរព ({GENRE_LABELS[dramaGenre]})
            និងបង្កើតទាំងឃ្លាបកប្រែលើ Timeline ឡើងវិញ ព្រមទាំងអត្ថបទសម្រាយសាច់រឿងសម្រាប់អានបញ្ចូលសំឡេង។
          </p>
        </div>
      ) : isAnalyzing && !analysis ? (
        <div className="rounded-lg bg-[#121722] border border-white/10 p-12 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-amber-400 mx-auto" />
          <p className="text-sm font-medium text-white">
            កំពុងវិភាគសាច់រឿង ទំនាក់ទំនងតួអង្គ និងសម្រាយន័យជាភាសាខ្មែរ...
          </p>
          <p className="text-xs text-slate-400">
            ប្រើសំនួនវោហារ៖ {GENRE_LABELS[dramaGenre]}
          </p>
        </div>
      ) : analysis ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Plot Summary, Tone & Character Relationships */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-lg bg-[#121722] border border-white/10 overflow-hidden">
              <div className="px-4 py-3 bg-[#0F141E] border-b border-white/10 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white">
                  សង្ខេបសាច់រឿង &amp; អារម្មណ៍ឈុតឆាក
                </h3>
                {analysis.modelUsed && (
                  <span className="text-[11px] font-mono-tabular text-slate-400">
                    {analysis.modelUsed}
                  </span>
                )}
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <div className="text-[11px] font-medium text-amber-300 mb-1">
                    ខ្លឹមសារសាច់រឿង
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                    {analysis.plotSummary || "—"}
                  </p>
                </div>
                <div className="pt-3 border-t border-white/10">
                  <div className="text-[11px] font-medium text-sky-300 mb-1">
                    បរិយាកាស និងរបៀបប្រើពាក្យ
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {analysis.toneAnalysis || "—"}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-[#121722] border border-white/10 overflow-hidden">
              <div className="px-4 py-3 bg-[#0F141E] border-b border-white/10 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  <span>តួអង្គ &amp; ពាក្យគោរពសមស្រប</span>
                </h3>
                <span className="text-[11px] font-mono-tabular text-slate-400">
                  {analysis.characters.length} តួអង្គ
                </span>
              </div>
              <div className="divide-y divide-white/10">
                {analysis.characters.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400">
                    មិនទាន់រកឃើញព័ត៌មានតួអង្គលម្អិតទេ។
                  </p>
                ) : (
                  analysis.characters.map((ch, idx) => (
                    <div key={`${ch.name}-${idx}`} className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">{ch.name}</span>
                        <span className="text-[11px] text-amber-300">{ch.role}</span>
                      </div>
                      <p className="text-[11px] text-slate-400">{ch.relationship}</p>
                      <p className="text-[11px] text-emerald-300">
                        ពាក្យគោរព៖ {ch.honorifics}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </aside>

          {/* Right Column: Dual Output Workspace */}
          <div className="lg:col-span-8 rounded-lg bg-[#121722] border border-white/10 overflow-hidden">
            <div className="px-4 py-3 bg-[#0F141E] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
              {/* Segmented Output Switcher */}
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/10">
                <button
                  type="button"
                  onClick={() => setOutputMode("dialogue")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    outputMode === "dialogue"
                      ? "bg-amber-500 text-slate-950 font-semibold"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  កែសម្រួលឃ្លាតាមសាច់រឿង ({refinedList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOutputMode("recap")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    outputMode === "recap"
                      ? "bg-sky-500 text-slate-950 font-semibold"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  អត្ថបទសម្រាយសាច់រឿង ({analysis.narrationSegments.length})
                </button>
              </div>

              {outputMode === "dialogue" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleAll(selectedCount < refinedList.length)
                    }
                    className="px-2.5 py-1.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-200 whitespace-nowrap shrink-0"
                  >
                    {selectedCount < refinedList.length
                      ? "ជ្រើសទាំងអស់"
                      : "ដកការជ្រើស"}
                  </button>
                  <button
                    type="button"
                    disabled={selectedCount === 0}
                    onClick={handleApplySelected}
                    className="px-3 py-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-45 text-xs font-medium text-emerald-200 whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>អនុវត្តឃ្លាជ្រើស ({selectedCount})</span>
                  </button>
                  <button
                    type="button"
                    disabled={refinedList.length === 0}
                    onClick={handleApplyAll}
                    className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>អនុវត្តទាំងអស់លើ Timeline</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyRecap()}
                    className="px-2.5 py-1.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-200 whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    {copiedRecap ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>បានចម្លង</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>ចម្លងអត្ថបទ</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadRecapTxt}
                    className="px-2.5 py-1.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-slate-200 whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ទាញយក .TXT</span>
                  </button>
                  <button
                    type="button"
                    disabled={analysis.narrationSegments.length === 0}
                    onClick={() =>
                      onSendNarrationToTimeline(
                        analysis.narrationSegments,
                        narratorVoiceId
                      )
                    }
                    className="px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    <span>បញ្ជូនទៅ Timeline ជាឃ្លាសម្រាយរឿង</span>
                  </button>
                </div>
              )}
            </div>

            {outputMode === "dialogue" ? (
              <div className="divide-y divide-white/10 max-h-[68vh] overflow-y-auto">
                {refinedList.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    មិនមានឃ្លាលើ Timeline សម្រាប់កែសម្រួលទេ (អ្នកអាចមើល «អត្ថបទសម្រាយសាច់រឿង» នៅផ្ទាំងបន្ទាប់)។
                  </div>
                ) : (
                  refinedList.map((rc, idx) => {
                    const orig = cueById.get(rc.id);
                    const checked = Boolean(selectedIds[rc.id]);
                    const emoLabel =
                      rc.suggestedEmotion && EMOTION_MODES[rc.suggestedEmotion]
                        ? EMOTION_MODES[rc.suggestedEmotion].khmerLabel
                        : null;
                    return (
                      <div
                        key={rc.id}
                        className={`p-4 space-y-2.5 transition-colors ${
                          checked ? "bg-amber-500/[0.03]" : "opacity-70"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedIds((prev) => ({
                                  ...prev,
                                  [rc.id]: e.target.checked,
                                }))
                              }
                              className="accent-amber-500 rounded"
                            />
                            <span className="font-mono-tabular text-slate-400">
                              #{idx + 1}
                            </span>
                            {orig && (
                              <span className="font-mono-tabular text-amber-300">
                                {formatTimecode(orig.startSec)} –{" "}
                                {formatTimecode(orig.endSec)}
                              </span>
                            )}
                            <span className="font-medium text-white">
                              {orig?.speakerName || "តួអង្គ"}
                            </span>
                          </label>
                          {emoLabel && (
                            <span className="text-[11px] text-sky-300">
                              អារម្មណ៍៖ {emoLabel}
                            </span>
                          )}
                        </div>

                        {orig && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                            <div className="p-2.5 rounded bg-[#0B0E14] border border-white/10 space-y-1">
                              <div className="text-[10px] text-slate-400">
                                ឃ្លាដើម (ចិន &amp; ខ្មែរមុនកែ)
                              </div>
                              {orig.chineseText && (
                                <p className="text-slate-400 text-[11px]">
                                  {orig.chineseText}
                                </p>
                              )}
                              <p className="text-slate-200">
                                {orig.khmerText || "—"}
                              </p>
                            </div>

                            <div className="space-y-1">
                              <div className="text-[10px] text-amber-300">
                                ឃ្លាសម្រាយន័យថ្មី (ស៊ីនឹងសាច់រឿង)
                              </div>
                              <textarea
                                rows={2}
                                value={rc.refinedKhmerText}
                                onChange={(e) =>
                                  handleEditRefinedLine(rc.id, e.target.value)
                                }
                                className="w-full rounded bg-[#0B0E14] border border-amber-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                              />
                            </div>
                          </div>
                        )}

                        {rc.reason && (
                          <p className="text-[11px] text-emerald-300/90">
                            មូលហេតុសម្រាយន័យ៖ {rc.reason}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="p-4 space-y-4 max-h-[68vh] overflow-y-auto">
                {/* Narrator Voice Audition Strip */}
                <div className="p-3 rounded-lg bg-[#0B0E14] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Mic className="w-4 h-4 text-sky-400 shrink-0" />
                    <select
                      value={narratorVoiceId}
                      onChange={(e) => setNarratorVoiceId(e.target.value)}
                      aria-label="ជ្រើសសំឡេងអ្នកនិទានរឿង"
                      className="px-2.5 py-1.5 rounded bg-[#121722] border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                    >
                      {voices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.khmerRole})
                        </option>
                      ))}
                    </select>
                    <select
                      value={narratorEmotion}
                      onChange={(e) =>
                        setNarratorEmotion(e.target.value as EmotionKey)
                      }
                      aria-label="ជ្រើសអារម្មណ៍អ្នកនិទានរឿង"
                      className="px-2.5 py-1.5 rounded bg-[#121722] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
                    >
                      {Object.values(EMOTION_MODES).map((em) => (
                        <option key={em.key} value={em.key}>
                          {em.khmerLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSynthPreview || !analysis.fullRecapScript.trim()}
                      onClick={() => void handlePreviewNarratorAudio()}
                      className="px-3 py-1.5 rounded bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {isSynthPreview ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>កំពុងបង្កើតសំឡេង...</span>
                        </>
                      ) : isPlayingPreview ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>ផ្អាកសំឡេង</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>សាកស្តាប់សំឡេងអ្នកនិទាន</span>
                        </>
                      )}
                    </button>
                    {previewAudioUrl && !isSynthPreview && (
                      <span className="text-[11px] text-emerald-300">
                        រួចរាល់
                      </span>
                    )}
                  </div>
                </div>

                {previewError && (
                  <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded px-3 py-2">
                    {previewError}
                  </p>
                )}

                {/* Full Story Recap Script */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-200 block">
                    អត្ថបទសម្រាយសាច់រឿងទាំងមូល (អាចកែសម្រួលផ្ទាល់)
                  </label>
                  <textarea
                    rows={6}
                    value={analysis.fullRecapScript}
                    onChange={(e) =>
                      onChangeAnalysis({
                        ...analysis,
                        fullRecapScript: e.target.value,
                      })
                    }
                    className="w-full rounded-lg bg-[#0B0E14] border border-white/15 p-3 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-sky-400"
                  />
                </div>

                {/* Timed Narration Segments */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200 flex items-center gap-1.5">
                      <Film className="w-3.5 h-3.5 text-amber-400" />
                      <span>បំណែកអត្ថបទសម្រាយរឿងតាមពេលវេលា</span>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      បញ្ជូនទៅ Timeline ដើម្បីបង្កើតសំឡេង &amp; Render MP4
                    </span>
                  </div>

                  <div className="divide-y divide-white/10 rounded-lg border border-white/10 bg-[#0B0E14]">
                    {analysis.narrationSegments.map((seg, idx) => (
                      <div key={idx} className="p-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tabular text-amber-300">
                              {formatTimecode(seg.startSec)} –{" "}
                              {formatTimecode(seg.endSec)}
                            </span>
                            <input
                              type="text"
                              value={seg.title}
                              onChange={(e) =>
                                handleEditSegment(idx, { title: e.target.value })
                              }
                              className="bg-transparent border-b border-white/15 focus:border-amber-400 text-white font-medium focus:outline-none px-1 py-0.5"
                            />
                          </div>
                          {seg.emotion && EMOTION_MODES[seg.emotion] && (
                            <span className="text-sky-300">
                              {EMOTION_MODES[seg.emotion].khmerLabel}
                            </span>
                          )}
                        </div>
                        <textarea
                          rows={2}
                          value={seg.narrationKhmer}
                          onChange={(e) =>
                            handleEditSegment(idx, {
                              narrationKhmer: e.target.value,
                            })
                          }
                          className="w-full rounded bg-[#121722] border border-white/10 px-2.5 py-1.5 text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-sky-400"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
