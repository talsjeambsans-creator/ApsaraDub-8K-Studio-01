import React, { useRef, useState } from "react";
import {
  AudioLines,
  Languages,
  Loader2,
  MoveHorizontal,
  Play,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  APSARA_VOICES,
  EMOTION_MODES,
  VOICE_PRESETS,
  type ApsaraVoice,
  type BreathLevel,
  type EmotionKey,
  type PresetKey,
} from "../data/apsaraCatalog";
import type { CharacterProfile, DramaCue } from "../types/drama";
import { formatTimecode } from "../utils/audioMedia";

interface CueInspectorProps {
  cue: DramaCue | null;
  characters: CharacterProfile[];
  voices?: ApsaraVoice[];
  onUpdateCue: (id: string, patch: Partial<DramaCue>) => void;
  onRetranslateCue: (id: string) => void;
  onSynthesizeCue: (id: string) => void;
  onStretchCueToDub: (id: string) => void;
  onDeleteCue: (id: string) => void;
  isTranslatingCueId: string | null;
  allowKhmerTranslation?: boolean;
  onClose?: () => void;
}

export const CueInspector: React.FC<CueInspectorProps> = ({
  cue,
  characters,
  voices = APSARA_VOICES,
  onUpdateCue,
  onRetranslateCue,
  onSynthesizeCue,
  onStretchCueToDub,
  onDeleteCue,
  isTranslatingCueId,
  onClose,
}) => {
  const [previewPlayingUrl, setPreviewPlayingUrl] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  if (!cue) {
    return (
      <div className="relative bg-[#121722] border border-white/10 rounded-lg p-5 flex flex-col items-center justify-center text-center flex-1 min-h-[240px]">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 w-7 h-7 glass-3d-orb text-slate-300 hover:text-white flex items-center justify-center"
            title="បិទ"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <AudioLines className="w-8 h-8 text-slate-600 mb-3" />
        <h3 className="text-sm font-semibold text-slate-200 mb-1">
          ជ្រើសរើសឃ្លាអត្ថបទដើម្បីកែសម្រួល
        </h3>
        <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
          ចុចលើប្រអប់អត្ថបទណាមួយក្នុង Timeline ខាងក្រោម ដើម្បីអូសបន្លាយ កែការបកប្រែ ឬជ្រើសរើសសំឡេងតួអង្គពី ApsaraVox Studio។
        </p>
      </div>
    );
  }

  const selectedVoice =
    voices.find((v) => v.id === cue.voiceId) || voices[0];
  const cueDuration = Math.max(0.4, cue.endSec - cue.startSec);

  const handleToggleSamplePreview = (url: string) => {
    if (previewPlayingUrl === url && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewPlayingUrl(null);
      return;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    setPreviewPlayingUrl(url);
    audio.onended = () => setPreviewPlayingUrl(null);
    audio.onerror = () => setPreviewPlayingUrl(null);
    void audio.play().catch(() => setPreviewPlayingUrl(null));
  };

  const nudgeTiming = (edge: "start" | "end", delta: number) => {
    if (edge === "start") {
      const nextStart = Math.max(0, Math.min(cue.endSec - 0.4, cue.startSec + delta));
      onUpdateCue(cue.id, { startSec: Number(nextStart.toFixed(2)) });
    } else {
      const nextEnd = Math.max(cue.startSec + 0.4, cue.endSec + delta);
      onUpdateCue(cue.id, { endSec: Number(nextEnd.toFixed(2)) });
    }
  };

  return (
    <div className="bg-[#121722] border border-white/10 rounded-lg flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#0F141E]">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white truncate">
            កែសម្រួលឃ្លា & សំឡេងតួអង្គ
          </h3>
          <p className="text-xs font-mono-tabular text-slate-400 mt-0.5">
            {formatTimecode(cue.startSec)} → {formatTimecode(cue.endSec)} · {cueDuration.toFixed(2)}s
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onDeleteCue(cue.id)}
            className="w-8 h-8 glass-3d-orb text-slate-300 hover:text-rose-300 flex items-center justify-center shrink-0"
            title="លុបឃ្លានេះ"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 glass-3d-orb text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              title="បិទផ្ទាំង"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        {/* Precision Timing & Stretch */}
        <div className="space-y-2 pb-3 border-b border-white/10">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-200">ពេលវេលា & អូសបន្លាយ</span>
            <span className="font-mono-tabular text-amber-300">
              ប្រវែង {cueDuration.toFixed(2)}s
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="bg-[#0B0E14] border border-white/10 rounded px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">ចាប់ផ្តើម</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => nudgeTiming("start", -0.1)}
                  className="px-2 py-0.5 text-[11px] font-mono-tabular glass-3d-orb text-slate-200"
                >
                  <span>-0.1</span>
                </button>
                <span className="text-xs font-mono-tabular text-white px-1">
                  {cue.startSec.toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={() => nudgeTiming("start", 0.1)}
                  className="px-2 py-0.5 text-[11px] font-mono-tabular glass-3d-orb text-slate-200"
                >
                  <span>+0.1</span>
                </button>
              </div>
            </div>

            <div className="bg-[#0B0E14] border border-white/10 rounded px-2.5 py-1.5 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">បញ្ចប់</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => nudgeTiming("end", -0.1)}
                  className="px-2 py-0.5 text-[11px] font-mono-tabular glass-3d-orb text-slate-200"
                >
                  <span>-0.1</span>
                </button>
                <span className="text-xs font-mono-tabular text-white px-1">
                  {cue.endSec.toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={() => nudgeTiming("end", 0.1)}
                  className="px-2 py-0.5 text-[11px] font-mono-tabular glass-3d-orb text-slate-200"
                >
                  <span>+0.1</span>
                </button>
              </div>
            </div>
          </div>

          {cue.dubDurationSec && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cue.fitToCue}
                  onChange={(e) => onUpdateCue(cue.id, { fitToCue: e.target.checked })}
                  className="accent-amber-500 rounded"
                />
                <span>សម្រួលល្បឿនសំឡេងឱ្យត្រូវប្រវែងឃ្លា</span>
              </label>
              <button
                type="button"
                onClick={() => onStretchCueToDub(cue.id)}
                className="px-2.5 py-1 text-[11px] font-medium glass-3d-orb glass-3d-orb-amber text-amber-200 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <MoveHorizontal className="w-3 h-3" />
                <span>បន្លាយ {cue.dubDurationSec.toFixed(2)}s</span>
              </button>
            </div>
          )}
        </div>

        {/* Character & ApsaraVox Voice Selection */}
        <div className="space-y-2.5 pb-3 border-b border-white/10">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">តួអង្គក្នុងរឿង</label>
              <select
                value={cue.speakerId}
                onChange={(e) => {
                  const char = characters.find((c) => c.id === e.target.value);
                  if (char) {
                    onUpdateCue(cue.id, {
                      speakerId: char.id,
                      speakerName: char.name,
                      speakerGender: char.gender,
                      speakerAgeGroup: char.ageGroup,
                      voiceId: char.defaultVoiceId,
                      emotion: char.defaultEmotion,
                    });
                  }
                }}
                className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.gender === "female" ? "ស្រី" : "ប្រុស"}
                    {c.ageGroup === "child"
                      ? " · ក្មេង"
                      : c.ageGroup === "teen"
                      ? " · យុវវ័យ"
                      : c.ageGroup === "senior"
                      ? " · ចាស់"
                      : ""}
                    )
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                សំឡេង ApsaraVox & Clone ({voices.length})
              </label>
              <div className="flex items-center gap-1.5">
                <select
                  value={cue.voiceId}
                  onChange={(e) => onUpdateCue(cue.id, { voiceId: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                >
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.isCustomClone ? `★ ${v.name}` : v.name} (
                      {v.gender === "female" ? "ស្រី" : "ប្រុស"} ·{" "}
                      {v.ageLabel || v.category})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleToggleSamplePreview(selectedVoice.sampleUrl)}
                  className="w-8 h-8 glass-3d-orb glass-3d-orb-amber text-amber-300 flex items-center justify-center shrink-0"
                  title={`ស្ដាប់សំឡេងគំរូ ${selectedVoice.name}`}
                >
                  {previewPlayingUrl === selectedVoice.sampleUrl ? (
                    <Square className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">អារម្មណ៍សំឡេង</label>
              <select
                value={cue.emotion}
                onChange={(e) =>
                  onUpdateCue(cue.id, { emotion: e.target.value as EmotionKey })
                }
                className="w-full px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
              >
                {Object.values(EMOTION_MODES).map((em) => (
                  <option key={em.key} value={em.key}>
                    {em.khmerLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">កម្រិតដកដង្ហើម</label>
              <select
                value={cue.breathLevel}
                onChange={(e) =>
                  onUpdateCue(cue.id, { breathLevel: e.target.value as BreathLevel })
                }
                className="w-full px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
              >
                <option value="subtle">តិច (Subtle)</option>
                <option value="natural">ធម្មជាតិ (Natural)</option>
                <option value="expressive">ច្បាស់ (Expressive)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">ស្ទីលអាន</label>
              <select
                value={cue.preset}
                onChange={(e) =>
                  onUpdateCue(cue.id, { preset: e.target.value as PresetKey })
                }
                className="w-full px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
              >
                {Object.values(VOICE_PRESETS).map((pr) => (
                  <option key={pr.key} value={pr.key}>
                    {pr.khmerLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Chinese & Khmer Dialogue Editors */}
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-400">អត្ថបទដើម (ភាសាចិន)</label>
              <button
                type="button"
                disabled={isTranslatingCueId === cue.id || !cue.chineseText.trim()}
                onClick={() => onRetranslateCue(cue.id)}
                title="បកប្រែឃ្លានេះឡើងវិញ"
                className="text-[11px] font-medium text-amber-300 hover:text-amber-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
              >
                {isTranslatingCueId === cue.id ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>កំពុងបកប្រែ...</span>
                  </>
                ) : (
                  <>
                    <Languages className="w-3 h-3" />
                    <span>បកប្រែឃ្លានេះឡើងវិញ</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={2}
              value={cue.chineseText}
              onChange={(e) => onUpdateCue(cue.id, { chineseText: e.target.value })}
              placeholder="បញ្ចូលអត្ថបទភាសាចិន..."
              className="w-full px-3 py-2 rounded bg-[#0B0E14] border border-white/10 focus:border-amber-500/60 focus:outline-none text-xs text-slate-200 resize-none"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              អត្ថបទបកប្រែខ្មែរ (សម្រាប់អានបញ្ចូលសំឡេង & Subtitle)
            </label>
            <textarea
              rows={3}
              value={cue.khmerText}
              onChange={(e) => onUpdateCue(cue.id, { khmerText: e.target.value })}
              placeholder="បញ្ចូលអត្ថបទភាសាខ្មែរ..."
              className="w-full px-3 py-2 rounded bg-[#0B0E14] border border-white/10 focus:border-amber-500/60 focus:outline-none text-sm text-white leading-relaxed resize-none"
            />
          </div>
        </div>

        {/* Synthesize Dub Button & Status */}
        <div className="pt-1 space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={cue.isSynthesizing || !(cue.khmerText || cue.chineseText).trim()}
              onClick={() => onSynthesizeCue(cue.id)}
              className="flex-1 px-4 py-2.5 glass-3d-orb glass-3d-orb-amber disabled:opacity-50 text-amber-200 font-semibold text-xs flex items-center justify-center gap-2 hover:scale-[1.01] whitespace-nowrap"
            >
              {cue.isSynthesizing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>កំពុងបង្កើតសំឡេងខ្មែរ...</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span>បង្កើតសំឡេងខ្មែរ ({selectedVoice.name})</span>
                </>
              )}
            </button>

            {cue.dubAudioUrl && (
              <button
                type="button"
                onClick={() => handleToggleSamplePreview(cue.dubAudioUrl!)}
                className="px-3.5 py-2.5 glass-3d-orb glass-3d-orb-emerald text-emerald-200 text-xs font-medium flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0"
              >
                {previewPlayingUrl === cue.dubAudioUrl ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span>បញ្ឈប់</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>ស្ដាប់</span>
                  </>
                )}
              </button>
            )}
          </div>

          {cue.synthError && (
            <p className="text-xs text-rose-400 leading-snug">{cue.synthError}</p>
          )}
        </div>
      </div>
    </div>
  );
};
