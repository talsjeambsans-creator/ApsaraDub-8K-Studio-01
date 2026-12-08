import React, { useEffect, useState } from "react";
import {
  AudioLines,
  Film,
  FolderOpen,
  Palette,
  RotateCcw,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import {
  LISTEN_MODEL_PROFILES,
  PLATFORM_PRESETS,
  RESOLUTION_PRESETS,
  type DramaGenre,
  type DubEngine,
  type ListenModelProfile,
  type PlatformFormat,
  type ResolutionTier,
  type TranscribeSpeedMode,
  type VideoFitMode,
} from "../types/drama";

export type SettingsPanelThemeId =
  | "midnight"
  | "crystal"
  | "royal"
  | "cyber"
  | "emerald";
export type SettingsButtonStyleId =
  | "orb3d"
  | "neon"
  | "gold"
  | "minimal"
  | "square3d";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetDefaults: () => void;
  // AI & Listen
  listenModelProfile: ListenModelProfile;
  onChangeListenModelProfile: (val: ListenModelProfile) => void;
  transcribeSpeed: TranscribeSpeedMode;
  onChangeTranscribeSpeed: (val: TranscribeSpeedMode) => void;
  dramaGenre: DramaGenre;
  onChangeDramaGenre: (val: DramaGenre) => void;
  autoExtractOnUpload: boolean;
  onToggleAutoExtractOnUpload: (val: boolean) => void;
  allowKhmerTranslation: boolean;
  onToggleAllowKhmerTranslation: (val: boolean) => void;
  liveMonitorAudio: boolean;
  onToggleLiveMonitorAudio: (val: boolean) => void;
  // Audio & Dubbing
  dubEngine: DubEngine;
  onChangeDubEngine: (val: DubEngine) => void;
  vocalRemovalMode: "clean" | "deep" | "karaoke";
  onChangeVocalRemovalMode: (val: "clean" | "deep" | "karaoke") => void;
  autoRemoveVocalsOnUpload: boolean;
  onToggleAutoRemoveVocalsOnUpload: (val: boolean) => void;
  autoDucking: boolean;
  onToggleAutoDucking: (val: boolean) => void;
  antiOverlapEnabled: boolean;
  onToggleAntiOverlapEnabled: (val: boolean) => void;
  originalVolume: number;
  onChangeOriginalVolume: (val: number) => void;
  dubVolume: number;
  onChangeDubVolume: (val: number) => void;
  // Video & Export
  resolutionTier: ResolutionTier;
  onChangeResolutionTier: (val: ResolutionTier) => void;
  platformFormat: PlatformFormat;
  onChangePlatformFormat: (val: PlatformFormat) => void;
  videoFitMode: VideoFitMode;
  onChangeVideoFitMode: (val: VideoFitMode) => void;
  showSubtitles: boolean;
  onToggleShowSubtitles: (val: boolean) => void;
  showBilingual: boolean;
  onToggleShowBilingual: (val: boolean) => void;
  subtitleStyle: "kinetic" | "classic";
  onChangeSubtitleStyle: (val: "kinetic" | "classic") => void;
  autoRenderFhdOnDub: boolean;
  onToggleAutoRenderFhdOnDub: (val: boolean) => void;
  batchAutoStart: boolean;
  onToggleBatchAutoStart: (val: boolean) => void;
  batchAutoRemoveVocals: boolean;
  onToggleBatchAutoRemoveVocals: (val: boolean) => void;
  batchAutoRenderFhd: boolean;
  onToggleBatchAutoRenderFhd: (val: boolean) => void;
  autoCleanupAfterDownload: boolean;
  onToggleAutoCleanupAfterDownload: (val: boolean) => void;
  // Appearance
  panelTheme: SettingsPanelThemeId;
  onChangePanelTheme: (val: SettingsPanelThemeId) => void;
  buttonStyle: SettingsButtonStyleId;
  onChangeButtonStyle: (val: SettingsButtonStyleId) => void;
  panelThemeOptions: Array<{
    id: SettingsPanelThemeId;
    label: string;
    bgPreview: string;
    accentPreview: string;
  }>;
  buttonStyleOptions: Array<{
    id: SettingsButtonStyleId;
    label: string;
    previewClass: string;
  }>;
  downloadFolderLabel: string;
  onOpenDownloadFolderModal: () => void;
}

type SettingsTabId = "ai" | "audio" | "export" | "appearance";

const SETTING_TABS: Array<{
  id: SettingsTabId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "ai", label: "AI & ស្តាប់ឃ្លា", Icon: Sparkles },
  { id: "audio", label: "សំឡេង & ភ្លេង", Icon: AudioLines },
  { id: "export", label: "វីដេអូ & នាំចេញ", Icon: Film },
  { id: "appearance", label: "រូបរាង Studio", Icon: Palette },
];

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <div className="py-3 flex items-center justify-between gap-4 border-b border-white/10 last:border-b-0">
    <div className="min-w-0">
      <div className="text-xs font-semibold text-slate-100">{label}</div>
      <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
        {description}
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`shrink-0 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
        checked
          ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
          : "bg-[#0B0E14] border-white/15 text-slate-400 hover:text-white"
      }`}
    >
      {checked ? "បើក" : "បិទ"}
    </button>
  </div>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  onResetDefaults,
  listenModelProfile,
  onChangeListenModelProfile,
  transcribeSpeed,
  onChangeTranscribeSpeed,
  dramaGenre,
  onChangeDramaGenre,
  autoExtractOnUpload,
  onToggleAutoExtractOnUpload,
  allowKhmerTranslation,
  onToggleAllowKhmerTranslation,
  liveMonitorAudio,
  onToggleLiveMonitorAudio,
  dubEngine,
  onChangeDubEngine,
  vocalRemovalMode,
  onChangeVocalRemovalMode,
  autoRemoveVocalsOnUpload,
  onToggleAutoRemoveVocalsOnUpload,
  autoDucking,
  onToggleAutoDucking,
  antiOverlapEnabled,
  onToggleAntiOverlapEnabled,
  originalVolume,
  onChangeOriginalVolume,
  dubVolume,
  onChangeDubVolume,
  resolutionTier,
  onChangeResolutionTier,
  platformFormat,
  onChangePlatformFormat,
  videoFitMode,
  onChangeVideoFitMode,
  showSubtitles,
  onToggleShowSubtitles,
  showBilingual,
  onToggleShowBilingual,
  subtitleStyle,
  onChangeSubtitleStyle,
  autoRenderFhdOnDub,
  onToggleAutoRenderFhdOnDub,
  batchAutoStart,
  onToggleBatchAutoStart,
  batchAutoRemoveVocals,
  onToggleBatchAutoRemoveVocals,
  batchAutoRenderFhd,
  onToggleBatchAutoRenderFhd,
  autoCleanupAfterDownload,
  onToggleAutoCleanupAfterDownload,
  panelTheme,
  onChangePanelTheme,
  buttonStyle,
  onChangeButtonStyle,
  panelThemeOptions,
  buttonStyleOptions,
  downloadFolderLabel,
  onOpenDownloadFolderModal,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>("ai");

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedModelMeta =
    LISTEN_MODEL_PROFILES.find((p) => p.key === listenModelProfile) ||
    LISTEN_MODEL_PROFILES[0];

  return (
    <div
      className="fixed inset-0 z-[135] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Setting · ការកំណត់កម្មវិធី"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-xl bg-[#101520] border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
              <Settings className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                Setting · ការកំណត់កម្មវិធី
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                គ្រប់គ្រងម៉ូដែល AI សំឡេង ApsaraVox ការនាំចេញ MP4 និងរូបរាង Studio
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetDefaults}
              className="px-3 py-1.5 rounded-md border border-white/15 bg-[#0B0E14] hover:bg-white/10 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>កំណត់ដើម</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="បិទផ្ទាំង Setting"
              className="p-2 rounded-md border border-white/10 bg-[#0B0E14] hover:bg-white/10 text-slate-300 hover:text-white transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="px-5 py-2.5 border-b border-white/10 bg-[#0B0E14]/70 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {SETTING_TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? "bg-amber-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:text-white hover:bg-white/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {activeTab === "ai" && (
            <div className="space-y-4">
              <div className="space-y-2 pb-4 border-b border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="setting-model-profile"
                    className="text-xs font-semibold text-slate-100"
                  >
                    ភ្ជាប់ដ៏ឆ្លាតវៃ (Gemini Live &amp; Transcribe)
                  </label>
                  <span className="text-[11px] text-sky-300">
                    {selectedModelMeta.shortLabel}
                  </span>
                </div>
                <select
                  id="setting-model-profile"
                  value={listenModelProfile}
                  onChange={(e) =>
                    onChangeListenModelProfile(e.target.value as ListenModelProfile)
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs font-medium text-slate-100 focus:outline-none focus:border-amber-400"
                >
                  {LISTEN_MODEL_PROFILES.map((prof) => (
                    <option key={prof.key} value={prof.key}>
                      {prof.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {selectedModelMeta.description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-white/10">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-100">
                    ល្បឿនស្តាប់ &amp; បកប្រែ
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["lightning", "រន្ទះបាញ់"],
                        ["turbo", "Turbo"],
                        ["accurate", "ច្បាស់"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeTranscribeSpeed(mode)}
                        className={`px-2 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                          transcribeSpeed === mode
                            ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                            : "bg-[#0B0E14] border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-100">
                    ប្រភេទរឿងភាគលំនាំដើម
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["palace", "បុរាណ/រាជវាំង"],
                        ["wuxia", "គុននិយម"],
                        ["modern", "សម័យទំនើប"],
                      ] as const
                    ).map(([genre, label]) => (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => onChangeDramaGenre(genre)}
                        className={`px-2 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors truncate ${
                          dramaGenre === genre
                            ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                            : "bg-[#0B0E14] border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <ToggleRow
                  label="បើកផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» & បង្កើតសំឡេងរួម"
                  description="ពេលចុចបិទ នឹងលាក់ជួរអត្ថបទខ្មែររួមលើ Timeline និងហាមបង្កើតសំឡេងរួមទាំងអស់ តែផ្ទាំងតួអង្គផ្សេងៗនៅតែបកប្រែ និងបង្កើតសំឡេងបានធម្មតា។"
                  checked={allowKhmerTranslation}
                  onChange={onToggleAllowKhmerTranslation}
                />
                <ToggleRow
                  label="ស្តាប់ & បំបែកឃ្លាស្វ័យប្រវត្តិពេលផ្ទុកវីដេអូ"
                  description="ចាប់ផ្តើមវិភាគសំឡេង និងបកប្រែចិនទៅខ្មែរភ្លាមៗបន្ទាប់ពីផ្ទុកវីដេអូចូល។"
                  checked={autoExtractOnUpload}
                  onChange={onToggleAutoExtractOnUpload}
                />
                <ToggleRow
                  label="ស្តាប់សំឡេង Live Audio Return (Mic Mode)"
                  description="ចាក់សំឡេងឆ្លើយតបពី Gemini Live ពេលកំពុងប្រើមីក្រូហ្វូនផ្ទាល់។"
                  checked={liveMonitorAudio}
                  onChange={onToggleLiveMonitorAudio}
                />
              </div>
            </div>
          )}

          {activeTab === "audio" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-white/10">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-100">
                    ម៉ាស៊ីនសំឡេងលំនាំដើម
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["auto", "ApsaraVox 47"],
                        ["voxcpm2", "VoxCPM2"],
                        ["edge", "Neural ខ្មែរ"],
                      ] as const
                    ).map(([engine, label]) => (
                      <button
                        key={engine}
                        type="button"
                        onClick={() => onChangeDubEngine(engine)}
                        className={`px-2 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors truncate ${
                          dubEngine === engine
                            ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                            : "bg-[#0B0E14] border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-100">
                    កម្រិតដកសំឡេងនិយាយ
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["clean", "ស្អាតបំផុត"],
                        ["deep", "ដកខ្លាំង"],
                        ["karaoke", "ភ្លេង & ស្គរ"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeVocalRemovalMode(mode)}
                        className={`px-2 py-2 rounded-md border text-xs font-medium whitespace-nowrap transition-colors truncate ${
                          vocalRemovalMode === mode
                            ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                            : "bg-[#0B0E14] border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-white/10">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">
                      កម្រិតសំឡេងវីដេអូដើម
                    </span>
                    <span className="font-mono-tabular text-amber-300">
                      {Math.round(originalVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={originalVolume}
                    onChange={(e) => onChangeOriginalVolume(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">
                      កម្រិតសំឡេងបញ្ចូលខ្មែរ
                    </span>
                    <span className="font-mono-tabular text-sky-300">
                      {Math.round(dubVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={dubVolume}
                    onChange={(e) => onChangeDubVolume(Number(e.target.value))}
                    className="w-full accent-sky-400"
                  />
                </div>
              </div>

              <div>
                <ToggleRow
                  label="ដកសំឡេងនិយាយស្វ័យប្រវត្តិ (ទុកតែភ្លេង)"
                  description="ដកសំឡេងចិនដើមដោយស្វ័យប្រវត្តិពេលផ្ទុកវីដេអូចូល Studio។"
                  checked={autoRemoveVocalsOnUpload}
                  onChange={onToggleAutoRemoveVocalsOnUpload}
                />
                <ToggleRow
                  label="Auto Ducking (បន្ថយសំឡេងដើមពេលតួនិយាយ)"
                  description="បន្ទាបសំឡេងភ្លេង/សំឡេងដើមបន្តិចនៅពេលមានឃ្លាបញ្ចូលសំឡេងខ្មែរ។"
                  checked={autoDucking}
                  onChange={onToggleAutoDucking}
                />
                <ToggleRow
                  label="ការពារឃ្លាសំឡេងជាន់គ្នា (Anti-Overlap)"
                  description="រុញ និងតម្រៀបឃ្លាលើ Timeline ដោយស្វ័យប្រវត្តិកុំឱ្យសំឡេងតួអង្គជាន់គ្នា។"
                  checked={antiOverlapEnabled}
                  onChange={onToggleAntiOverlapEnabled}
                />
              </div>
            </div>
          )}

          {activeTab === "export" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-white/10">
                <div className="space-y-2">
                  <label
                    htmlFor="setting-resolution-tier"
                    className="text-xs font-semibold text-slate-100 block"
                  >
                    កម្រិតគុណភាពវីដេអូ (Resolution)
                  </label>
                  <select
                    id="setting-resolution-tier"
                    value={resolutionTier}
                    onChange={(e) =>
                      onChangeResolutionTier(e.target.value as ResolutionTier)
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs font-medium text-slate-100 focus:outline-none focus:border-amber-400"
                  >
                    {Object.values(RESOLUTION_PRESETS).map((preset) => (
                      <option key={preset.key} value={preset.key}>
                        {preset.label} ({preset.shortEdge}p)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="setting-platform-format"
                    className="text-xs font-semibold text-slate-100 block"
                  >
                    ទម្រង់ Platform / Aspect Ratio
                  </label>
                  <select
                    id="setting-platform-format"
                    value={platformFormat}
                    onChange={(e) =>
                      onChangePlatformFormat(e.target.value as PlatformFormat)
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-white/15 text-xs font-medium text-slate-100 focus:outline-none focus:border-amber-400"
                  >
                    {Object.values(PLATFORM_PRESETS).map((preset) => (
                      <option key={preset.key} value={preset.key}>
                        {preset.label} ({preset.ratioLabel})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-white/10">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-100">
                    ការរៀបចំស៊ុមវីដេអូ (Fit Mode)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ["blur-fit", "ព្រិលផ្ទៃក្រោយ (ពេញស៊ុម)"],
                        ["crop-fill", "កាត់ពេញអេក្រង់ (Fill)"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeVideoFitMode(mode)}
                        className={`px-2 py-2 rounded-md border text-xs font-medium transition-colors truncate ${
                          videoFitMode === mode
                            ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                            : "bg-[#0B0E14] border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-100">
                    ស្ទីលអក្សររត់ (Subtitle Style)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ["kinetic", "Kinetic លោតតាមពាក្យ"],
                        ["classic", "Classic ស្តង់ដារ"],
                      ] as const
                    ).map(([st, label]) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onChangeSubtitleStyle(st)}
                        className={`px-2 py-2 rounded-md border text-xs font-medium transition-colors truncate ${
                          subtitleStyle === st
                            ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                            : "bg-[#0B0E14] border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <ToggleRow
                  label="បង្ហាញអក្សរក្នុងវីដេអូ (Subtitles ON/OFF)"
                  description="បើក ឬបិទអក្សររត់ទាំងអស់ (ខ្មែរ ចិន និងឈ្មោះតួអង្គ) ទាំងលើ Stage មើលសាកល្បង និងពេល Export MP4។"
                  checked={showSubtitles}
                  onChange={onToggleShowSubtitles}
                />
                <ToggleRow
                  label="បង្ហាញអក្សរ ២ ភាសា (ចិន + ខ្មែរ)"
                  description="បង្ហាញទាំងអក្សរដើមភាសាចិន និងអក្សរបកប្រែភាសាខ្មែរលើវីដេអូ និង SRT។"
                  checked={showBilingual}
                  onChange={onToggleShowBilingual}
                />
                <ToggleRow
                  label="Render MP4 ស្វ័យប្រវត្តិក្រោយបញ្ចូលសំឡេង"
                  description="ចាប់ផ្តើម Turbo MP4 Render ភ្លាមៗបន្ទាប់ពីបង្កើតសំឡេង ApsaraVox ចប់។"
                  checked={autoRenderFhdOnDub}
                  onChange={onToggleAutoRenderFhdOnDub}
                />
                <ToggleRow
                  label="ដំណើរការ Batch Queue ស្វ័យប្រវត្តិ"
                  description="ចាប់ផ្តើមបកប្រែ និងបញ្ចូលសំឡេងវីដេអូច្រើនភាគភ្លាមៗពេលបញ្ចូលក្នុងបញ្ជី។"
                  checked={batchAutoStart}
                  onChange={onToggleBatchAutoStart}
                />
                <ToggleRow
                  label="ដកសំឡេងនិយាយ & Render ស្វ័យប្រវត្តិក្នុង Batch"
                  description="ដកភ្លេងសុទ្ធ និងនាំចេញ MP4 ស្វ័យប្រវត្តិសម្រាប់ភាគនីមួយៗក្នុង Batch។"
                  checked={batchAutoRemoveVocals && batchAutoRenderFhd}
                  onChange={(val) => {
                    onToggleBatchAutoRemoveVocals(val);
                    onToggleBatchAutoRenderFhd(val);
                  }}
                />
                <ToggleRow
                  label="សម្អាតអង្គចងចាំស្វ័យប្រវត្តិក្រោយទាញយក"
                  description="បញ្ចេញទិន្នន័យសំឡេង និង Blob បណ្តោះអាសន្នក្រោយទាញយក MP4 រួចរាល់។"
                  checked={autoCleanupAfterDownload}
                  onChange={onToggleAutoCleanupAfterDownload}
                />
                <div className="py-3 flex items-center justify-between gap-4 border-t border-white/10">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100">
                      Folder រក្សាទុកឯកសារទាញយក
                    </div>
                    <div className="text-[11px] text-amber-300/90 mt-0.5 truncate">
                      ទីតាំងបច្ចុប្បន្ន៖ {downloadFolderLabel}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenDownloadFolderModal}
                    className="shrink-0 px-3 py-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>ជ្រើស Folder...</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "appearance" && (
            <div className="space-y-5">
              <div className="space-y-2 pb-4 border-b border-white/10">
                <div className="text-xs font-semibold text-slate-100">
                  ស្ទីលផ្ទាំងកម្មវិធី (៥ ស្ទីល)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {panelThemeOptions.map((opt) => {
                    const active = panelTheme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangePanelTheme(opt.id)}
                        className={`px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? "bg-amber-500/20 border-amber-400/70 text-amber-200 font-semibold"
                            : "bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-4 h-4 rounded border border-white/30 shrink-0 flex items-center justify-center"
                            style={{ backgroundColor: opt.bgPreview }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: opt.accentPreview }}
                            />
                          </span>
                          <span className="truncate">{opt.label}</span>
                        </span>
                        <span className="text-[10px] shrink-0">
                          {active ? "កំពុងប្រើ" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-100">
                  ស្ទីលប៊ូតុង (៥ ស្ទីល)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {buttonStyleOptions.map((opt) => {
                    const active = buttonStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeButtonStyle(opt.id)}
                        className={`px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? "bg-sky-500/20 border-sky-400/70 text-sky-200 font-semibold"
                            : "bg-[#0B0E14] border-white/10 text-slate-200 hover:border-white/25"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-4 h-4 shrink-0 ${opt.previewClass}`} />
                          <span className="truncate">{opt.label}</span>
                        </span>
                        <span className="text-[10px] shrink-0">
                          {active ? "កំពុងប្រើ" : ""}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#0B0E14]/80 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-400">
            ការផ្លាស់ប្តូរត្រូវបានរក្សាទុកស្វ័យប្រវត្តិ
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap transition-colors"
          >
            រួចរាល់
          </button>
        </div>
      </div>
    </div>
  );
};
