import React, { useMemo, useRef, useState } from "react";
import { Download, Eye, EyeOff, Film, FileAudio, FileText, FolderOpen, Loader2, Music, X, Zap } from "lucide-react";
import {
  AD_LAYOUT_PRESETS,
  AD_MEDIA_ANIMATION_PRESETS,
  LOGO_ANIMATION_PRESETS,
  LOGO_SHAPE_PRESETS,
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
import { exportCuesToSrt } from "../utils/audioMedia";
import { fetchBinarySafe } from "../utils/safeFetchJson";
import {
  isAbortError,
  renderVideoToMp4,
  triggerBrowserDownload,
  type RenderSpeedMode,
} from "../utils/turboMp4Renderer";

interface Export1080ModalProps {
  isOpen: boolean;
  onClose: () => void;
  cues: DramaCue[];
  duration: number;
  videoUrl: string | null;
  bgmAudioUrl: string | null;
  useBgmOnly: boolean;
  sampleSlides: SampleSceneSlide[];
  showSubtitles: boolean;
  onToggleShowSubtitles: (next: boolean) => void;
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
  onChangePlatformFormat: (next: PlatformFormat) => void;
  onChangeResolutionTier: (next: ResolutionTier) => void;
  onChangeVideoFitMode: (next: VideoFitMode) => void;
  onDownloadCleanBgm: () => void;
  logoConfig: LogoOverlayConfig;
  adBannerConfig: AdBannerConfig;
  textMaskConfig: TextMaskConfig;
  autoCleanupAfterDownload: boolean;
  onToggleAutoCleanupAfterDownload: (next: boolean) => void;
  onAfterVideoDownloaded: (filename: string) => void;
  downloadFolderLabel: string;
  onOpenDownloadFolderModal: () => void;
}

export const Export1080Modal: React.FC<Export1080ModalProps> = ({
  isOpen,
  onClose,
  cues,
  duration,
  videoUrl,
  bgmAudioUrl,
  useBgmOnly,
  sampleSlides,
  showSubtitles,
  onToggleShowSubtitles,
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
  onChangePlatformFormat,
  onChangeResolutionTier,
  onChangeVideoFitMode,
  onDownloadCleanBgm,
  logoConfig,
  adBannerConfig,
  textMaskConfig,
  autoCleanupAfterDownload,
  onToggleAutoCleanupAfterDownload,
  onAfterVideoDownloaded,
  downloadFolderLabel,
  onOpenDownloadFolderModal,
}) => {
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [renderSpeed, setRenderSpeed] = useState<RenderSpeedMode>("turbo");
  const exportAbortRef = useRef<AbortController | null>(null);

  const renderDims = useMemo(
    () =>
      resolveRenderDimensions(
        platformFormat,
        resolutionTier,
        sourceVideoSize?.width,
        sourceVideoSize?.height
      ),
    [platformFormat, resolutionTier, sourceVideoSize]
  );

  if (!isOpen) return null;

  const dubbedCues = cues.filter((c) => Boolean(c.dubAudioBase64));

  const handleDownloadSrt = (mode: "khmer" | "bilingual") => {
    const content = exportCuesToSrt(cues, mode);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    triggerBrowserDownload(
      blob,
      mode === "bilingual"
        ? `apsaradub-bilingual-${renderDims.width}x${renderDims.height}.srt`
        : `apsaradub-khmer-${renderDims.width}x${renderDims.height}.srt`
    );
  };

  const handleExportMasterWav = async () => {
    if (dubbedCues.length === 0) {
      setExportStatus("សូមបង្កើតសំឡេងខ្មែរយ៉ាងហោចណាស់ ១ ឃ្លាជាមុនសិន។");
      return;
    }
    setIsExportingWav(true);
    setExportStatus("កំពុងច្របាច់សំឡេងខ្មែរកម្រិត 48kHz WAV តាមទីតាំង Timeline...");
    try {
      const segments = dubbedCues.map((c) => {
        const cueDur = Math.max(0.4, c.endSec - c.startSec);
        const rate =
          c.fitToCue && c.dubDurationSec
            ? Math.min(1.65, Math.max(0.92, c.dubDurationSec / cueDur))
            : 1.0;
        return {
          startSec: c.startSec,
          endSec: c.endSec,
          audioBase64: c.dubAudioBase64,
          playbackRate: rate,
        };
      });

      const wavResult = await fetchBinarySafe(
        "/api/dub/export-wav",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ segments, totalDurationSec: duration }),
        },
        {
          expectedKind: "wav",
          maxRetries: 2,
          fallbackError: "បរាជ័យក្នុងការនាំចេញ Master WAV",
        }
      );

      triggerBrowserDownload(wavResult.blob, "apsaradub-khmer-master-48khz.wav");
      setExportStatus("នាំចេញ Master Audio 48kHz WAV រួចរាល់!");
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "បរាជ័យក្នុងការនាំចេញ WAV");
    } finally {
      setIsExportingWav(false);
    }
  };

  const handleCancelExportVideo = () => {
    exportAbortRef.current?.abort();
  };

  const handleExportVideo = async () => {
    const controller = new AbortController();
    exportAbortRef.current?.abort();
    exportAbortRef.current = controller;
    setIsExportingVideo(true);
    setVideoProgress(0);
    const tierInfo = RESOLUTION_PRESETS[resolutionTier];

    try {
      const result = await renderVideoToMp4({
        cues,
        duration,
        videoUrl,
        bgmAudioUrl,
        useBgmOnly,
        sampleSlides,
        showSubtitles,
        showBilingual,
        subtitleTransform,
        subtitleBg,
        subtitleStyle,
        waveformPeaks,
        peaksPerSec,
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
        signal: controller.signal,
        onProgress: setVideoProgress,
        onStatus: setExportStatus,
      });

      triggerBrowserDownload(result.blob, result.filename);
      void fetch("/api/system/cleanup-temp", { method: "POST" }).catch(() => {});

      if (autoCleanupAfterDownload) {
        onAfterVideoDownloaded(result.filename);
        onClose();
        return;
      }

      const platInfo = PLATFORM_PRESETS[result.resolvedPlatform];
      setExportStatus(
        `⚡ នាំចេញវីដេអូ ${platInfo.label} ${tierInfo.label} (${result.width}×${result.height} .${result.ext.toUpperCase()}) រួចរាល់ក្នុង ${result.elapsedSec} វិនាទី!`
      );
    } catch (err) {
      if (isAbortError(err)) {
        setExportStatus("បានបោះបង់ការ Render វីដេអូភ្លាមៗ។");
      } else {
        setExportStatus(
          err instanceof Error ? err.message : "បរាជ័យក្នុងការ Render វីដេអូ"
        );
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      setIsExportingVideo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#121722] border border-white/15 rounded-lg overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0F141E]">
          <div>
            <h3 className="text-base font-semibold text-white">
              នាំចេញវីដេអូ MP4 & សំឡេងខ្មែរ
            </h3>
            <p className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
              {PLATFORM_PRESETS[renderDims.resolvedPlatform].label} ({renderDims.ratioLabel}) · {RESOLUTION_PRESETS[resolutionTier].label} {renderDims.width}×{renderDims.height} · {dubbedCues.length}/{cues.length} ឃ្លា
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportAbortRef.current?.abort();
              onClose();
            }}
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[85vh] overflow-y-auto">
          {/* Save Folder Selector Bar */}
          <div className="px-3.5 py-2.5 rounded-lg bg-[#0B0E14] border border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">
                  ទីតាំង Folder រក្សាទុកឯកសារទាញយក
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {downloadFolderLabel}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenDownloadFolderModal}
              className="px-3 py-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>ជ្រើស Folder</span>
            </button>
          </div>

          {/* Platform Aspect Ratio Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                ទំហំបណ្តាញសង្គម (Platform Aspect Ratio)
              </span>
              <span className="font-mono-tabular text-amber-300">
                {renderDims.width}×{renderDims.height} ({renderDims.ratioLabel})
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {Object.values(PLATFORM_PRESETS).map((plat) => {
                const isSelected = platformFormat === plat.key;
                return (
                  <button
                    key={plat.key}
                    type="button"
                    onClick={() => onChangePlatformFormat(plat.key)}
                    className={`px-2.5 py-2 rounded border text-xs font-medium transition-colors whitespace-nowrap ${
                      isSelected
                        ? "bg-amber-500 text-slate-950 border-amber-400 font-semibold"
                        : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {plat.key === "auto"
                      ? `ស្វ័យប្រវត្តិ`
                      : `${plat.label} ${plat.ratioLabel}`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Resolution Quality Tier Selector: HD, FHD, 2K, 4K, 8K */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                កម្រិតច្បាស់ (Resolution Quality)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeVideoFitMode(
                      videoFitMode === "blur-fit" ? "crop-fill" : "blur-fit"
                    )
                  }
                  className="px-2 py-0.5 rounded border border-white/10 bg-[#0B0E14] text-[11px] text-slate-300 hover:text-white"
                >
                  ស៊ុម៖ {videoFitMode === "blur-fit" ? "ព្រាលស្អាត (Blur Fit)" : "កាត់ពេញ (Crop Fill)"}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {Object.values(RESOLUTION_PRESETS).map((tier) => {
                const isSelected = resolutionTier === tier.key;
                const dims = resolveRenderDimensions(
                  platformFormat,
                  tier.key,
                  sourceVideoSize?.width,
                  sourceVideoSize?.height
                );
                return (
                  <button
                    key={tier.key}
                    type="button"
                    onClick={() => onChangeResolutionTier(tier.key)}
                    className={`px-2 py-2 rounded border text-center transition-colors ${
                      isSelected
                        ? "bg-amber-500/20 border-amber-400 text-amber-300"
                        : "bg-[#0B0E14] border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    <div className="text-xs font-bold font-mono-tabular">{tier.label}</div>
                    <div className="text-[10px] font-mono-tabular opacity-75">
                      {dims.width}×{dims.height}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Option 1: MP4 Render */}
          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-1.5 text-xs text-slate-200 font-medium">
                <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>ល្បឿន Render MP4</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isExportingVideo}
                  onClick={() => setRenderSpeed("turbo")}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    renderSpeed === "turbo"
                      ? "bg-amber-500 text-slate-950 border-amber-400 font-semibold"
                      : "bg-[#121722] border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  ⚡ លឿនដូចរន្ទះបាញ់ (Turbo MP4)
                </button>
                <button
                  type="button"
                  disabled={isExportingVideo}
                  onClick={() => setRenderSpeed("standard")}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    renderSpeed === "standard"
                      ? "bg-amber-500/20 text-amber-300 border-amber-400 font-semibold"
                      : "bg-[#121722] border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  ស្តង់ដាច្បាស់លម្អិត
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Film className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-semibold text-white">
                    Render វីដេអូ .MP4 ({PLATFORM_PRESETS[renderDims.resolvedPlatform].label} · {RESOLUTION_PRESETS[resolutionTier].label})
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    ទំហំ {renderDims.width}×{renderDims.height} ({renderDims.ratioLabel}) · {showSubtitles ? "ភ្ជាប់អក្សររត់ខ្មែរ" : "គ្មានអក្សរលើវីដេអូ"} · សំឡេង ApsaraVox
                    {logoConfig.enabled && (logoConfig.imageUrl || logoConfig.brandText.trim())
                      ? ` · Logo (${LOGO_SHAPE_PRESETS.find((s) => s.key === logoConfig.shape)?.label || ""} · ${LOGO_ANIMATION_PRESETS.find((a) => a.key === logoConfig.animation)?.label || ""})`
                      : ""}
                    {adBannerConfig.enabled
                      ? ` · ពាណិជ្ជកម្ម (${AD_LAYOUT_PRESETS.find((l) => l.key === adBannerConfig.layout)?.label || ""}${adBannerConfig.imageAnimation && adBannerConfig.imageAnimation !== "none" ? ` · ${AD_MEDIA_ANIMATION_PRESETS.find((m) => m.key === adBannerConfig.imageAnimation)?.label || ""}` : ""})`
                      : ""}
                    {textMaskConfig.enabled ? " · លុបអក្សរដើម" : ""}
                    ។
                  </p>
                  {isExportingVideo && (
                    <div className="mt-2 w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-amber-500 h-full transition-all"
                        style={{ width: `${videoProgress}%` }}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isExportingVideo}
                  onClick={handleExportVideo}
                  className="px-4 py-2 rounded bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  {isExportingVideo ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="font-mono-tabular">{videoProgress}%</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Render {RESOLUTION_PRESETS[resolutionTier].label}</span>
                    </>
                  )}
                </button>
                {isExportingVideo && (
                  <button
                    type="button"
                    onClick={handleCancelExportVideo}
                    className="px-3 py-2 rounded border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 font-semibold text-xs flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>បោះបង់</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-200">
                {showSubtitles ? (
                  <Eye className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                )}
                <span>បង្ហាញអក្សរក្នុងវីដេអូ (ខ្មែរ / ចិន / ឈ្មោះតួ)</span>
              </div>
              <button
                type="button"
                disabled={isExportingVideo}
                onClick={() => onToggleShowSubtitles(!showSubtitles)}
                aria-pressed={showSubtitles}
                className={`px-3 py-1 rounded border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 disabled:opacity-50 ${
                  showSubtitles
                    ? "bg-amber-500/20 border-amber-400/70 text-amber-200 hover:bg-amber-500/30"
                    : "bg-[#121722] border-white/15 text-slate-300 hover:border-white/30 hover:text-white"
                }`}
              >
                {showSubtitles ? (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>បើកអក្សរ (ON)</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3 h-3 text-rose-400" />
                    <span>បិទអក្សរ (OFF)</span>
                  </>
                )}
              </button>
            </div>

            <label className="pt-2 border-t border-white/10 flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoCleanupAfterDownload}
                onChange={(e) => onToggleAutoCleanupAfterDownload(e.target.checked)}
                className="accent-emerald-500 rounded"
              />
              <span>
                លុបឯកសារបណ្តោះអាសន្នទាំងអស់ក្រោយទាញយកវីដេអូរួច (កុំឱ្យកម្មវិធីដំណើរការយឺត)
              </span>
            </label>
          </div>

          {/* Option 2: Clean BGM WAV */}
          {bgmAudioUrl && (
            <div className="p-4 rounded-lg bg-[#0B0E14] border border-emerald-500/30 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Music className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-semibold text-white">
                    ភ្លេងសុទ្ធ (ដកសំឡេងនិយាយចេញស្អាត · 48kHz .WAV)
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    ទាញយកភ្លេងដើមរបស់រឿងភាគដោយគ្មានសំឡេងនិយាយ សម្រាប់កាត់ត ឬចាក់ផ្ទាល់។
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onDownloadCleanBgm}
                className="px-4 py-2 rounded border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-medium text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ទាញយកភ្លេង</span>
              </button>
            </div>
          )}

          {/* Option 3: Master 48kHz WAV */}
          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileAudio className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-white">
                  សំឡេងបញ្ចូលខ្មែរ Master 48kHz (.WAV)
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  ច្របាច់សំឡេងតួអង្គទាំងអស់តាមទីតាំងដែលបានអូសបន្លាយលើ Timeline។
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isExportingWav || dubbedCues.length === 0}
              onClick={handleExportMasterWav}
              className="px-4 py-2 rounded border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white font-medium text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {isExportingWav ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>ទាញយក WAV</span>
            </button>
          </div>

          {/* Option 4: SRT Subtitles */}
          <div className="p-4 rounded-lg bg-[#0B0E14] border border-white/10 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FileText className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-semibold text-white">
                  ឯកសារអក្សររត់ Subtitles (.SRT)
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  នាំចេញពេលវេលាអក្សរខ្មែរសុទ្ធ ឬចិន+ខ្មែរ ដើម្បីប្រើក្នុងកម្មវិធីកាត់តផ្សេងទៀត។
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownloadSrt("khmer")}
                className="px-3 py-2 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-white text-xs font-medium whitespace-nowrap"
              >
                SRT ខ្មែរ
              </button>
              <button
                type="button"
                onClick={() => handleDownloadSrt("bilingual")}
                className="px-3 py-2 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-white text-xs font-medium whitespace-nowrap"
              >
                SRT ចិន+ខ្មែរ
              </button>
            </div>
          </div>

          {exportStatus && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-3 py-2">
              {exportStatus}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
