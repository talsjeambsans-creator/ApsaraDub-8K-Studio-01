import type { BreathLevel, EmotionKey, PresetKey } from "../data/apsaraCatalog";
import apsaraLogoImg from "../assets/images/apsara_dub_logo_1796616969810.jpg";

export const APSARA_LOGO_IMAGE_URL = apsaraLogoImg;

export type DramaGenre = "palace" | "wuxia" | "modern";
export type DubEngine = "auto" | "edge" | "voxcpm2";
export type WorkspaceTab = "studio" | "clone" | "voices" | "script" | "story" | "theater";
export type SpeakerAgeGroup = "child" | "teen" | "adult" | "senior";
export type TranscribeSpeedMode = "lightning" | "turbo" | "accurate";

export interface SubtitleTransform {
  xPct: number;
  yPct: number;
  scale: number;
}

export const DEFAULT_SUBTITLE_TRANSFORM: SubtitleTransform = {
  xPct: 50,
  yPct: 84,
  scale: 1,
};

export interface SubtitleBgStyle {
  color: string; // hex color or "transparent"
  opacity: number; // 0..0.95
}

export const DEFAULT_SUBTITLE_BG: SubtitleBgStyle = {
  color: "#000000",
  opacity: 0.72,
};

export const SUBTITLE_BG_PRESETS: Array<{ label: string; color: string }> = [
  { label: "ខ្មៅស្រមោល", color: "#000000" },
  { label: "ខៀវរាត្រី", color: "#0F172A" },
  { label: "មាសរាជវាំង", color: "#78350F" },
  { label: "ក្រហមចាស់", color: "#7F1D1D" },
  { label: "បៃតងចាស់", color: "#064E3B" },
  { label: "ស្វាយចាស់", color: "#3B0764" },
  { label: "ថ្លាគ្មានពណ៌", color: "transparent" },
];

export interface CharacterProfile {
  id: string;
  name: string;
  gender: "female" | "male";
  ageGroup?: SpeakerAgeGroup;
  roleLabel: string;
  defaultVoiceId: string;
  defaultEmotion: EmotionKey;
}

export interface DramaCue {
  id: string;
  startSec: number;
  endSec: number;
  speakerId: string;
  speakerName: string;
  speakerGender?: "female" | "male";
  speakerAgeGroup?: SpeakerAgeGroup;
  chineseText: string;
  khmerText: string;
  voiceId: string;
  emotion: EmotionKey;
  breathLevel: BreathLevel;
  preset: PresetKey;
  fitToCue: boolean;
  dubAudioBase64?: string;
  dubAudioUrl?: string;
  dubDurationSec?: number;
  dubEngineUsed?: string;
  isSynthesizing?: boolean;
  synthError?: string;
  lastSynthKey?: string;
}

export interface StoryCharacterInsight {
  name: string;
  role: string;
  relationship: string;
  honorifics: string;
}

export interface StoryRefinedCue {
  id: string;
  refinedKhmerText: string;
  reason: string;
  suggestedEmotion?: EmotionKey;
}

export interface StoryNarrationSegment {
  startSec: number;
  endSec: number;
  title: string;
  narrationKhmer: string;
  emotion?: EmotionKey;
}

export interface StoryAnalysisResult {
  plotSummary: string;
  toneAnalysis: string;
  characters: StoryCharacterInsight[];
  refinedCues: StoryRefinedCue[];
  narrationSegments: StoryNarrationSegment[];
  fullRecapScript: string;
  modelUsed?: string;
}

export interface SampleSceneSlide {
  id: string;
  startSec: number;
  endSec: number;
  imageUrl: string;
  sceneTitle: string;
}

export type PlatformFormat = "auto" | "youtube" | "tiktok" | "facebook" | "instagram";
export type ResolutionTier = "hd" | "fhd" | "2k" | "4k" | "8k";
export type VideoFitMode = "blur-fit" | "crop-fill";

export interface PlatformPresetInfo {
  key: PlatformFormat;
  label: string;
  ratioLabel: string;
  aspectRatio: number; // width / height
}

export const PLATFORM_PRESETS: Record<PlatformFormat, PlatformPresetInfo> = {
  auto: {
    key: "auto",
    label: "ស្វ័យប្រវត្តិ",
    ratioLabel: "Auto",
    aspectRatio: 16 / 9,
  },
  youtube: {
    key: "youtube",
    label: "YouTube",
    ratioLabel: "16:9",
    aspectRatio: 16 / 9,
  },
  tiktok: {
    key: "tiktok",
    label: "TikTok / Reels",
    ratioLabel: "9:16",
    aspectRatio: 9 / 16,
  },
  facebook: {
    key: "facebook",
    label: "Facebook",
    ratioLabel: "4:5",
    aspectRatio: 4 / 5,
  },
  instagram: {
    key: "instagram",
    label: "Instagram",
    ratioLabel: "1:1",
    aspectRatio: 1,
  },
};

export interface ResolutionPresetInfo {
  key: ResolutionTier;
  label: string;
  shortEdge: number;
}

export const RESOLUTION_PRESETS: Record<ResolutionTier, ResolutionPresetInfo> = {
  hd: { key: "hd", label: "HD", shortEdge: 720 },
  fhd: { key: "fhd", label: "FHD", shortEdge: 1080 },
  "2k": { key: "2k", label: "2K", shortEdge: 1440 },
  "4k": { key: "4k", label: "4K", shortEdge: 2160 },
  "8k": { key: "8k", label: "8K", shortEdge: 4320 },
};

function roundEven(n: number): number {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

export function detectAutoPlatform(
  sourceWidth?: number | null,
  sourceHeight?: number | null
): Exclude<PlatformFormat, "auto"> {
  if (!sourceWidth || !sourceHeight || sourceHeight <= 0) return "youtube";
  const ratio = sourceWidth / sourceHeight;
  if (ratio < 0.72) return "tiktok";
  if (ratio < 0.92) return "facebook";
  if (ratio <= 1.15) return "instagram";
  return "youtube";
}

export function resolveRenderDimensions(
  platform: PlatformFormat,
  resolution: ResolutionTier,
  sourceWidth?: number | null,
  sourceHeight?: number | null
): {
  resolvedPlatform: Exclude<PlatformFormat, "auto">;
  ratioLabel: string;
  width: number;
  height: number;
} {
  const hasSource = Boolean(sourceWidth && sourceHeight && sourceHeight > 0);
  const resolvedPlatform =
    platform === "auto"
      ? detectAutoPlatform(sourceWidth, sourceHeight)
      : platform;
  const preset = PLATFORM_PRESETS[resolvedPlatform];
  const shortEdge = RESOLUTION_PRESETS[resolution].shortEdge;
  const targetRatio =
    platform === "auto" && hasSource
      ? sourceWidth! / sourceHeight!
      : preset.aspectRatio;

  let width: number;
  let height: number;
  if (targetRatio >= 1) {
    height = shortEdge;
    width = roundEven(shortEdge * targetRatio);
  } else {
    width = shortEdge;
    height = roundEven(shortEdge / targetRatio);
  }

  const ratioLabel =
    platform === "auto" && hasSource
      ? Math.abs(targetRatio - preset.aspectRatio) < 0.04
        ? preset.ratioLabel
        : `${sourceWidth}×${sourceHeight}`
      : preset.ratioLabel;

  return {
    resolvedPlatform,
    ratioLabel,
    width,
    height,
  };
}

export type LogoShapeStyle =
  | "original"
  | "circle"
  | "rounded"
  | "square"
  | "badge"
  | "diamond";

export type LogoAnimationStyle =
  | "none"
  | "float"
  | "pulse"
  | "spin"
  | "bounce"
  | "swing"
  | "shimmer";

export type LogoPositionPreset =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"
  | "custom";

export interface LogoOverlayConfig {
  enabled: boolean;
  imageUrl: string | null;
  brandText: string;
  textColor: string;
  shape: LogoShapeStyle;
  animation: LogoAnimationStyle;
  positionPreset: LogoPositionPreset;
  xPct: number;
  yPct: number;
  sizePct: number;
  opacity: number;
}

export const LOGO_SHAPE_PRESETS: Array<{ key: LogoShapeStyle; label: string }> = [
  { key: "original", label: "ដើម" },
  { key: "circle", label: "រង្វង់" },
  { key: "rounded", label: "កែងមូល" },
  { key: "square", label: "ការ៉េ" },
  { key: "badge", label: "ស្លាកមាស" },
  { key: "diamond", label: "ពេជ្រ" },
];

export const LOGO_ANIMATION_PRESETS: Array<{
  key: LogoAnimationStyle;
  label: string;
}> = [
  { key: "none", label: "ស្ងៀម" },
  { key: "float", label: "អណ្តែត" },
  { key: "pulse", label: "លោតបេះដូង" },
  { key: "spin", label: "វិលជុំ" },
  { key: "bounce", label: "លោតស្រាល" },
  { key: "swing", label: "យោល" },
  { key: "shimmer", label: "ភ្លឺរលោង" },
];

export const LOGO_POSITION_PRESETS: Array<{
  key: Exclude<LogoPositionPreset, "custom">;
  label: string;
  xPct: number;
  yPct: number;
}> = [
  { key: "top-left", label: "លើឆ្វេង", xPct: 10, yPct: 11 },
  { key: "top-center", label: "លើកណ្តាល", xPct: 50, yPct: 10 },
  { key: "top-right", label: "លើស្តាំ", xPct: 90, yPct: 11 },
  { key: "bottom-left", label: "ក្រោមឆ្វេង", xPct: 10, yPct: 88 },
  { key: "bottom-center", label: "ក្រោមកណ្តាល", xPct: 50, yPct: 89 },
  { key: "bottom-right", label: "ក្រោមស្តាំ", xPct: 90, yPct: 88 },
];

export const DEFAULT_LOGO_CONFIG: LogoOverlayConfig = {
  enabled: false,
  imageUrl: apsaraLogoImg,
  brandText: "ApsaraDub 8K",
  textColor: "#FCD34D",
  shape: "circle",
  animation: "float",
  positionPreset: "top-right",
  xPct: 90,
  yPct: 11,
  sizePct: 18,
  opacity: 0.95,
};

export type AdBannerLayoutStyle =
  | "lower_strip"
  | "ticker"
  | "corner_card"
  | "top_ribbon"
  | "image_banner";

export type AdMediaAnimationStyle =
  | "none"
  | "float"
  | "pulse_zoom"
  | "bounce"
  | "swing"
  | "shimmer"
  | "slide_in";

export type AdBannerMotionStyle =
  | "none"
  | "slide_in"
  | "float"
  | "pulse"
  | "shimmer";

export type AdBannerThemeKey =
  | "dark_gold"
  | "broadcast_blue"
  | "crimson_promo"
  | "emerald_fresh"
  | "clean_light";

export type AdBannerPositionPreset =
  | "top-center"
  | "bottom-center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "custom";

export interface AdBannerConfig {
  enabled: boolean;
  layout: AdBannerLayoutStyle;
  theme: AdBannerThemeKey;
  imageUrl: string | null;
  mediaKind?: "image" | "video";
  imageScale?: number;
  imageAnimation: AdMediaAnimationStyle;
  bannerAnimation: AdBannerMotionStyle;
  sponsorBadge: string;
  headline: string;
  subtext: string;
  ctaText: string;
  positionPreset: AdBannerPositionPreset;
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
  timingMode: "always" | "range";
  startSec: number;
  endSec: number;
}

export const AD_LAYOUT_PRESETS: Array<{
  key: AdBannerLayoutStyle;
  label: string;
  defaultPos: Exclude<AdBannerPositionPreset, "custom">;
  xPct: number;
  yPct: number;
}> = [
  { key: "lower_strip", label: "របារក្រោមស្តង់ដា", defaultPos: "bottom-center", xPct: 50, yPct: 91 },
  { key: "ticker", label: "អក្សររត់ Ticker", defaultPos: "top-center", xPct: 50, yPct: 6 },
  { key: "corner_card", label: "កាតជ្រុង", defaultPos: "top-left", xPct: 22, yPct: 15 },
  { key: "top_ribbon", label: "របារលើស្តង់ដា", defaultPos: "top-center", xPct: 50, yPct: 9 },
  { key: "image_banner", label: "ផ្ទាំង Banner រូបភាព", defaultPos: "bottom-center", xPct: 50, yPct: 86 },
];

export const AD_MEDIA_ANIMATION_PRESETS: Array<{
  key: AdMediaAnimationStyle;
  label: string;
}> = [
  { key: "none", label: "ស្ងៀម" },
  { key: "pulse_zoom", label: "ពង្រីកបង្រួម" },
  { key: "float", label: "អណ្តែត" },
  { key: "bounce", label: "លោតស្រាល" },
  { key: "swing", label: "យោល" },
  { key: "shimmer", label: "ភ្លឺរលោង" },
  { key: "slide_in", label: "រអិលចូល" },
];

export const AD_BANNER_MOTION_PRESETS: Array<{
  key: AdBannerMotionStyle;
  label: string;
}> = [
  { key: "none", label: "ស្ងៀម" },
  { key: "slide_in", label: "រអិលចូល" },
  { key: "float", label: "អណ្តែត" },
  { key: "pulse", label: "លោតបេះដូង" },
  { key: "shimmer", label: "ភ្លឺរលោង" },
];

export const AD_THEME_PRESETS: Record<
  AdBannerThemeKey,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    subtext: string;
    accentBg: string;
    accentText: string;
  }
> = {
  dark_gold: {
    label: "មាសរាជវាំង",
    bg: "rgba(11, 14, 20, 0.9)",
    border: "rgba(251, 191, 36, 0.78)",
    text: "#FFFFFF",
    subtext: "#CBD5E1",
    accentBg: "#F59E0B",
    accentText: "#090D16",
  },
  broadcast_blue: {
    label: "ខៀវទូរទស្សន៍",
    bg: "rgba(15, 23, 42, 0.9)",
    border: "rgba(56, 189, 248, 0.75)",
    text: "#FFFFFF",
    subtext: "#BAE6FD",
    accentBg: "#0284C7",
    accentText: "#FFFFFF",
  },
  crimson_promo: {
    label: "ក្រហមប្រូម៉ូសិន",
    bg: "rgba(69, 10, 10, 0.92)",
    border: "rgba(248, 113, 113, 0.8)",
    text: "#FFFFFF",
    subtext: "#FECACA",
    accentBg: "#EF4444",
    accentText: "#FFFFFF",
  },
  emerald_fresh: {
    label: "បៃតងធម្មជាតិ",
    bg: "rgba(6, 46, 36, 0.9)",
    border: "rgba(52, 211, 153, 0.75)",
    text: "#FFFFFF",
    subtext: "#A7F3D0",
    accentBg: "#10B981",
    accentText: "#052E16",
  },
  clean_light: {
    label: "សស្តង់ដា",
    bg: "rgba(255, 255, 255, 0.94)",
    border: "rgba(203, 213, 225, 0.95)",
    text: "#0F172A",
    subtext: "#475569",
    accentBg: "#D97706",
    accentText: "#FFFFFF",
  },
};

export const AD_POSITION_PRESETS: Array<{
  key: Exclude<AdBannerPositionPreset, "custom">;
  label: string;
  xPct: number;
  yPct: number;
}> = [
  { key: "top-left", label: "លើឆ្វេង", xPct: 22, yPct: 13 },
  { key: "top-center", label: "លើកណ្តាល", xPct: 50, yPct: 9 },
  { key: "top-right", label: "លើស្តាំ", xPct: 78, yPct: 13 },
  { key: "bottom-left", label: "ក្រោមឆ្វេង", xPct: 22, yPct: 87 },
  { key: "bottom-center", label: "ក្រោមកណ្តាល", xPct: 50, yPct: 91 },
  { key: "bottom-right", label: "ក្រោមស្តាំ", xPct: 78, yPct: 87 },
];

export const DEFAULT_AD_BANNER_CONFIG: AdBannerConfig = {
  enabled: false,
  layout: "lower_strip",
  theme: "dark_gold",
  imageUrl: null,
  mediaKind: "image",
  imageScale: 1,
  imageAnimation: "pulse_zoom",
  bannerAnimation: "slide_in",
  sponsorBadge: "ឧបត្ថម្ភដោយ",
  headline: "មជ្ឈមណ្ឌលផលិតផលសុខភាព និងសម្រស់",
  subtext: "ទំនាក់ទំនងផ្សាយពាណិជ្ជកម្ម៖ 012 345 678 · Telegram @ApsaraSponsor",
  ctaText: "ទិញឥឡូវ",
  positionPreset: "bottom-center",
  xPct: 50,
  yPct: 91,
  scale: 1,
  opacity: 0.95,
  timingMode: "always",
  startSec: 0,
  endSec: 15,
};

export function isAdBannerVisibleAt(
  ad: AdBannerConfig,
  timeSec: number
): boolean {
  if (!ad.enabled) return false;
  if (!ad.headline.trim() && !ad.subtext.trim() && !ad.imageUrl) return false;
  if (ad.timingMode === "always") return true;
  return timeSec >= ad.startSec && timeSec <= Math.max(ad.startSec + 0.5, ad.endSec);
}

export type TextMaskPositionPreset = "bottom" | "lower-mid" | "top" | "custom";

export interface TextMaskConfig {
  enabled: boolean;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  blurStrength: number;
  featherPct: number;
  opacity: number;
  positionPreset: TextMaskPositionPreset;
}

export const TEXT_MASK_PRESETS: Array<{
  key: Exclude<TextMaskPositionPreset, "custom">;
  label: string;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
}> = [
  { key: "bottom", label: "ក្រោម (អក្សរដើម)", xPct: 50, yPct: 87, widthPct: 78, heightPct: 12 },
  { key: "lower-mid", label: "ក្រោមកណ្តាល", xPct: 50, yPct: 77, widthPct: 74, heightPct: 13 },
  { key: "top", label: "លើ (ចំណងជើង)", xPct: 50, yPct: 12, widthPct: 72, heightPct: 11 },
];

export const DEFAULT_TEXT_MASK_CONFIG: TextMaskConfig = {
  enabled: false,
  xPct: 50,
  yPct: 87,
  widthPct: 78,
  heightPct: 12,
  blurStrength: 20,
  featherPct: 30,
  opacity: 0.96,
  positionPreset: "bottom",
};

export type ListenModelProfile =
  | "smart_auto"
  | "gemini_4_live"
  | "gemini_4_live_translate"
  | "gemini_3_8_live"
  | "gemini_3_8_live_thinking"
  | "gemini_3_5_transcribe_live"
  | "gemini_3_5_live_translate"
  | "gemini_3_flash_live";

export interface ListenModelProfileMeta {
  key: ListenModelProfile;
  label: string;
  shortLabel: string;
  description: string;
  liveApiModel: "gemini-4-live" | "gemini-4-live-translate" | "gemini-3.5-transcribe-live";
  fileModel: "gemini-3.5-transcribe" | "gemini-3.1-flash-lite" | "gemini-4-hydrogen";
  isThinking?: boolean;
  isTranslate?: boolean;
}

export const LISTEN_MODEL_PROFILES: ListenModelProfileMeta[] = [
  {
    key: "smart_auto",
    label: "ភ្ជាប់ដ៏ឆ្លាតវៃ (Smart Auto)",
    shortLabel: "Smart Auto",
    description: "ជ្រើសម៉ូដែល Gemini ល្អបំផុតដោយស្វ័យប្រវត្តិ (File & Live Mic)",
    liveApiModel: "gemini-3.5-transcribe-live",
    fileModel: "gemini-3.1-flash-lite",
  },
  {
    key: "gemini_4_live",
    label: "Gemini 4 Live",
    shortLabel: "4 Live",
    description: "ស្តាប់ផ្ទាល់ល្បឿនលឿន & បំបែកឃ្លា Native Audio",
    liveApiModel: "gemini-4-live",
    fileModel: "gemini-4-hydrogen",
  },
  {
    key: "gemini_4_live_translate",
    label: "Gemini 4 Live Translate",
    shortLabel: "4 Translate",
    description: "បកប្រែសំឡេងផ្ទាល់ពេលកំពុងនិយាយ (Live Speech Translate)",
    liveApiModel: "gemini-4-live-translate",
    fileModel: "gemini-4-hydrogen",
    isTranslate: true,
  },
  {
    key: "gemini_3_8_live",
    label: "Gemini 3.8 Live",
    shortLabel: "3.8 Live",
    description: "ស្តាប់ការសន្ទនាផ្ទាល់រលូន និងរក្សាតួអង្គ",
    liveApiModel: "gemini-4-live",
    fileModel: "gemini-4-hydrogen",
  },
  {
    key: "gemini_3_8_live_thinking",
    label: "Gemini 3.8 Live Extended Thinking",
    shortLabel: "3.8 Thinking",
    description: "វិភាគបរិបទស៊ីជម្រៅ (Extended Thinking) សម្រាប់ឃ្លាស្មុគស្មាញ",
    liveApiModel: "gemini-4-live",
    fileModel: "gemini-4-hydrogen",
    isThinking: true,
  },
  {
    key: "gemini_3_5_transcribe_live",
    label: "Gemini 3.5 Transcribe Live",
    shortLabel: "3.5 Transcribe",
    description: "ស្តាប់ & បំបែកឃ្លាអត្ថបទរហ័សទាន់ចិត្ត (Live STT + Transcribe)",
    liveApiModel: "gemini-3.5-transcribe-live",
    fileModel: "gemini-3.5-transcribe",
  },
  {
    key: "gemini_3_5_live_translate",
    label: "Gemini 3.5 Live Translate",
    shortLabel: "3.5 Translate",
    description: "បកប្រែសំឡេង & ចំណងជើងរងផ្ទាល់ពីមីក្រូហ្វូន",
    liveApiModel: "gemini-4-live-translate",
    fileModel: "gemini-3.1-flash-lite",
    isTranslate: true,
  },
  {
    key: "gemini_3_flash_live",
    label: "Gemini 3 Flash Live",
    shortLabel: "3 Flash Live",
    description: "ល្បឿនរន្ទះបាញ់ Latency ទាបបំផុត",
    liveApiModel: "gemini-4-live",
    fileModel: "gemini-3.1-flash-lite",
  },
];




