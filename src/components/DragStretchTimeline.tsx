import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  GripHorizontal,
  GripVertical,
  Lock,
  Magnet,
  MoveHorizontal,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sparkles,
  Wand2,
  Waves,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { APSARA_VOICES, type ApsaraVoice } from "../data/apsaraCatalog";
import type { CharacterProfile, DramaCue } from "../types/drama";
import { findNearestWaveformSnap, formatTimecode } from "../utils/audioMedia";
import { findOverlappingCueIds, smartClampCueDrag } from "../utils/cueTiming";

interface DragStretchTimelineProps {
  cues: DramaCue[];
  characters: CharacterProfile[];
  voices?: ApsaraVoice[];
  selectedCueId: string | null;
  currentTime: number;
  duration: number;
  waveformPeaks: number[];
  peaksPerSec: number;
  antiOverlapEnabled: boolean;
  allowKhmerTranslation: boolean;
  onToggleAntiOverlap: () => void;
  onToggleKhmerTranslation: () => void;
  onSmartAutoArrange: () => void;
  onSelectCue: (id: string) => void;
  onUpdateCueTiming: (id: string, startSec: number, endSec: number) => void;
  onStretchCueToDub: (id: string) => void;
  onSeek: (timeSec: number) => void;
  onAddCueAtPlayhead: () => void;
  onSplitCueAtPlayhead: () => void;
}

type DragMode = "move" | "stretch-left" | "stretch-right";

interface DragState {
  cueId: string;
  mode: DragMode;
  startX: number;
  origStart: number;
  origEnd: number;
  previewStart: number;
  previewEnd: number;
}

type TimelineResizeMode = "col-width" | "row-scale" | "both-corner" | "zoom-scrub";

interface TimelineResizeState {
  mode: TimelineResizeMode;
  startX: number;
  startY: number;
  origLabelWidth: number;
  origTrackScale: number;
  origPxPerSec: number;
}

interface CharacterColorTheme {
  dot: string;
  labelText: string;
  subBlock: string;
  dubBlock: string;
  audioBar: string;
}

const CHARACTER_THEMES: CharacterColorTheme[] = [
  {
    dot: "bg-amber-400",
    labelText: "text-amber-300",
    subBlock: "border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/20",
    dubBlock: "border-amber-400/55 bg-amber-500/15 text-amber-100 hover:bg-amber-500/20",
    audioBar: "bg-amber-400/75",
  },
  {
    dot: "bg-sky-400",
    labelText: "text-sky-300",
    subBlock: "border-sky-400/60 bg-sky-500/15 hover:bg-sky-500/20",
    dubBlock: "border-sky-400/55 bg-sky-500/15 text-sky-100 hover:bg-sky-500/20",
    audioBar: "bg-sky-400/75",
  },
  {
    dot: "bg-emerald-400",
    labelText: "text-emerald-300",
    subBlock: "border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/20",
    dubBlock: "border-emerald-400/55 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/20",
    audioBar: "bg-emerald-400/75",
  },
  {
    dot: "bg-violet-400",
    labelText: "text-violet-300",
    subBlock: "border-violet-400/60 bg-violet-500/15 hover:bg-violet-500/20",
    dubBlock: "border-violet-400/55 bg-violet-500/15 text-violet-100 hover:bg-violet-500/20",
    audioBar: "bg-violet-400/75",
  },
  {
    dot: "bg-cyan-400",
    labelText: "text-cyan-300",
    subBlock: "border-cyan-400/60 bg-cyan-500/15 hover:bg-cyan-500/20",
    dubBlock: "border-cyan-400/55 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/20",
    audioBar: "bg-cyan-400/75",
  },
  {
    dot: "bg-pink-400",
    labelText: "text-pink-300",
    subBlock: "border-pink-400/60 bg-pink-500/15 hover:bg-pink-500/20",
    dubBlock: "border-pink-400/55 bg-pink-500/15 text-pink-100 hover:bg-pink-500/20",
    audioBar: "bg-pink-400/75",
  },
  {
    dot: "bg-orange-400",
    labelText: "text-orange-300",
    subBlock: "border-orange-400/60 bg-orange-500/15 hover:bg-orange-500/20",
    dubBlock: "border-orange-400/55 bg-orange-500/15 text-orange-100 hover:bg-orange-500/20",
    audioBar: "bg-orange-400/75",
  },
  {
    dot: "bg-lime-400",
    labelText: "text-lime-300",
    subBlock: "border-lime-400/60 bg-lime-500/15 hover:bg-lime-500/20",
    dubBlock: "border-lime-400/55 bg-lime-500/15 text-lime-100 hover:bg-lime-500/20",
    audioBar: "bg-lime-400/75",
  },
];

interface CharacterLane {
  key: string;
  speakerName: string;
  voiceLabel: string;
  theme: CharacterColorTheme;
  cues: DramaCue[];
}

export const DragStretchTimeline: React.FC<DragStretchTimelineProps> = ({
  cues,
  characters,
  voices = APSARA_VOICES,
  selectedCueId,
  currentTime,
  duration,
  waveformPeaks,
  peaksPerSec,
  antiOverlapEnabled,
  allowKhmerTranslation,
  onToggleAntiOverlap,
  onToggleKhmerTranslation,
  onSmartAutoArrange,
  onSelectCue,
  onUpdateCueTiming,
  onStretchCueToDub,
  onSeek,
  onAddCueAtPlayhead,
  onSplitCueAtPlayhead,
}) => {
  const [pxPerSec, setPxPerSec] = useState(58);
  const [labelColWidth, setLabelColWidth] = useState(176);
  const [trackScale, setTrackScale] = useState(1);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [timelineResizeState, setTimelineResizeState] = useState<TimelineResizeState | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Hidden-by-default waterfall reveal state
  const [isWaterfallOpen, setIsWaterfallOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [veilBurstId, setVeilBurstId] = useState(0);
  const closeTimerRef = useRef<number | null>(null);
  const isInteractingRef = useRef(false);

  const isInteracting = Boolean(dragState || timelineResizeState || isScrubbing);
  useEffect(() => {
    isInteractingRef.current = isInteracting;
  }, [isInteracting]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const cancelScheduledClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const openWaterfall = () => {
    cancelScheduledClose();
    setIsWaterfallOpen((prev) => {
      if (!prev) {
        setVeilBurstId((n) => n + 1);
      }
      return true;
    });
  };

  const scheduleCloseWaterfall = () => {
    cancelScheduledClose();
    if (isPinned || isInteractingRef.current) return;
    closeTimerRef.current = window.setTimeout(() => {
      if (!isInteractingRef.current) {
        setIsWaterfallOpen(false);
      }
    }, 380);
  };

  const handleToggleWaterfallByTouchOrClick = () => {
    cancelScheduledClose();
    if (isWaterfallOpen) {
      setIsPinned(false);
      setIsWaterfallOpen(false);
    } else {
      setIsPinned(true);
      setVeilBurstId((n) => n + 1);
      setIsWaterfallOpen(true);
    }
  };

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const timeRulerRef = useRef<HTMLDivElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const rulerH = Math.max(24, Math.round(30 * trackScale));
  const waveH = Math.max(46, Math.round(74 * trackScale));
  const subH = Math.max(48, Math.round(72 * trackScale));
  const laneH = Math.max(40, Math.round(58 * trackScale));
  const isCompactScale = trackScale < 0.82;
  const isCustomLayout =
    labelColWidth !== 176 || Math.abs(trackScale - 1) > 0.02 || pxPerSec !== 58;

  const safeDuration = Math.max(duration, 12);
  const totalWidth = Math.max(900, Math.ceil(safeDuration * pxPerSec) + 140);

  // Detect any overlapping spoken cues across all tracks
  const overlapSummary = useMemo(() => findOverlappingCueIds(cues, 0.02), [cues]);

  // Build 1 dedicated ApsaraVox Khmer Voice lane per character
  const { characterLanes, themeByCueId } = useMemo(() => {
    const lanesMap = new Map<
      string,
      {
        key: string;
        speakerName: string;
        voiceId: string;
        cues: DramaCue[];
      }
    >();

    // Seed with known characters that appear in cues or all characters if few
    for (const ch of characters) {
      const key = ch.id || ch.name.trim().toLowerCase();
      lanesMap.set(key, {
        key,
        speakerName: ch.name,
        voiceId: ch.defaultVoiceId,
        cues: [],
      });
    }

    // Map cues to their matching character lane (by speakerId or normalized speakerName)
    for (const cue of cues) {
      const normName = cue.speakerName.trim().toLowerCase();
      let targetLane = lanesMap.get(cue.speakerId);
      if (!targetLane) {
        targetLane = Array.from(lanesMap.values()).find(
          (ln) => ln.speakerName.trim().toLowerCase() === normName
        );
      }
      if (!targetLane) {
        const key = cue.speakerId || `spk_${normName || cue.id}`;
        targetLane = {
          key,
          speakerName: cue.speakerName || "តួអង្គ",
          voiceId: cue.voiceId,
          cues: [],
        };
        lanesMap.set(key, targetLane);
      }
      targetLane.cues.push(cue);
    }

    // Keep lanes that have cues (or keep all if cues is empty)
    const activeEntries = Array.from(lanesMap.values()).filter(
      (ln) => ln.cues.length > 0 || cues.length === 0
    );

    const cueThemeMap = new Map<string, CharacterColorTheme>();
    const lanes: CharacterLane[] = activeEntries.map((entry, idx) => {
      const theme = CHARACTER_THEMES[idx % CHARACTER_THEMES.length];
      const voice = voices.find((v) => v.id === entry.voiceId);
      for (const c of entry.cues) {
        cueThemeMap.set(c.id, theme);
      }
      return {
        key: entry.key,
        speakerName: entry.speakerName,
        voiceLabel: voice ? voice.name : "ApsaraVox",
        theme,
        cues: [...entry.cues].sort((a, b) => a.startSec - b.startSec),
      };
    });

    return { characterLanes: lanes, themeByCueId: cueThemeMap };
  }, [cues, characters, voices]);

  // Draw Character Voice Waveform onto Canvas
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas) return;
    const height = waveH;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = totalWidth * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${totalWidth}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, totalWidth, height);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(totalWidth, height / 2);
    ctx.stroke();

    if (!waveformPeaks.length) return;

    const barWidth = Math.max(1.5, pxPerSec / peaksPerSec - 0.8);
    for (let i = 0; i < waveformPeaks.length; i++) {
      const t = i / peaksPerSec;
      const x = t * pxPerSec;
      if (x > totalWidth) break;
      const amp = waveformPeaks[i];
      const barH = Math.max(3, amp * Math.max(16, height - 14));
      const y = (height - barH) / 2;

      const insideCue = cues.some((c) => t >= c.startSec && t <= c.endSec);
      ctx.fillStyle = insideCue
        ? "rgba(245, 158, 11, 0.78)"
        : "rgba(148, 163, 184, 0.35)";
      ctx.fillRect(x, y, barWidth, barH);
    }
  }, [waveformPeaks, peaksPerSec, pxPerSec, totalWidth, cues, waveH]);

  // Global pointer listeners for resizing TIME / TIMECODE column, row scale, and zoom
  useEffect(() => {
    if (!timelineResizeState) return;

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - timelineResizeState.startX;
      const dy = e.clientY - timelineResizeState.startY;

      if (timelineResizeState.mode === "col-width") {
        const nextW = Math.round(
          Math.max(108, Math.min(360, timelineResizeState.origLabelWidth + dx))
        );
        setLabelColWidth(nextW);
      } else if (timelineResizeState.mode === "row-scale") {
        const nextScale = Number(
          Math.max(0.65, Math.min(1.85, timelineResizeState.origTrackScale + dy / 170)).toFixed(2)
        );
        setTrackScale(nextScale);
      } else if (timelineResizeState.mode === "zoom-scrub") {
        const nextPx = Math.round(
          Math.max(20, Math.min(240, timelineResizeState.origPxPerSec + dx * 0.45))
        );
        setPxPerSec(nextPx);
      } else if (timelineResizeState.mode === "both-corner") {
        const nextPx = Math.round(
          Math.max(20, Math.min(240, timelineResizeState.origPxPerSec + dx * 0.35))
        );
        const nextScale = Number(
          Math.max(0.65, Math.min(1.85, timelineResizeState.origTrackScale + dy / 170)).toFixed(2)
        );
        setPxPerSec(nextPx);
        setTrackScale(nextScale);
      }
    };

    const onUp = () => setTimelineResizeState(null);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [timelineResizeState]);

  // Mouse wheel directly on the TIME / TIMECODE ruler zooms timeline scale (shrink/expand)
  useEffect(() => {
    const el = timeRulerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY !== 0 ? e.deltaY : e.deltaX;
      setPxPerSec((prev) =>
        Math.round(Math.max(20, Math.min(240, prev + (delta < 0 ? 8 : -8))))
      );
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, []);

  // Global pointer listeners for Drag & Stretch operations (with Smart Anti-Overlap clamping)
  useEffect(() => {
    if (!dragState) return;

    const handleMove = (e: PointerEvent) => {
      const deltaSec = (e.clientX - dragState.startX) / pxPerSec;
      let nextStart = dragState.origStart;
      let nextEnd = dragState.origEnd;
      const minLen = 0.45;

      if (dragState.mode === "move") {
        const len = dragState.origEnd - dragState.origStart;
        nextStart = Math.max(0, Math.min(safeDuration - len, dragState.origStart + deltaSec));
        if (snapEnabled) {
          const snapped = findNearestWaveformSnap(nextStart, waveformPeaks, peaksPerSec, 0.16);
          if (snapped !== null && Math.abs(snapped - nextStart) < 0.16) {
            nextStart = Math.max(0, Math.min(safeDuration - len, snapped));
          }
        }
        nextEnd = nextStart + len;
      } else if (dragState.mode === "stretch-left") {
        nextStart = Math.max(
          0,
          Math.min(dragState.origEnd - minLen, dragState.origStart + deltaSec)
        );
        if (snapEnabled) {
          const snapped = findNearestWaveformSnap(nextStart, waveformPeaks, peaksPerSec, 0.15);
          if (snapped !== null && snapped < dragState.origEnd - minLen) {
            nextStart = Math.max(0, snapped);
          }
        }
      } else if (dragState.mode === "stretch-right") {
        nextEnd = Math.min(
          safeDuration,
          Math.max(dragState.origStart + minLen, dragState.origEnd + deltaSec)
        );
        if (snapEnabled) {
          const snapped = findNearestWaveformSnap(nextEnd, waveformPeaks, peaksPerSec, 0.15);
          if (snapped !== null && snapped > dragState.origStart + minLen) {
            nextEnd = Math.min(safeDuration, snapped);
          }
        }
      }

      if (antiOverlapEnabled) {
        const clamped = smartClampCueDrag(
          cues,
          dragState.cueId,
          nextStart,
          nextEnd,
          dragState.mode,
          safeDuration,
          0.06
        );
        nextStart = clamped.startSec;
        nextEnd = clamped.endSec;
      } else {
        nextStart = Number(nextStart.toFixed(2));
        nextEnd = Number(nextEnd.toFixed(2));
      }

      setDragState((prev) =>
        prev ? { ...prev, previewStart: nextStart, previewEnd: nextEnd } : null
      );
      onUpdateCueTiming(dragState.cueId, nextStart, nextEnd);
    };

    const handleUp = () => {
      setDragState(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [
    dragState,
    pxPerSec,
    safeDuration,
    snapEnabled,
    antiOverlapEnabled,
    cues,
    waveformPeaks,
    peaksPerSec,
    onUpdateCueTiming,
  ]);

  // Scrubbing ruler pointer handler
  useEffect(() => {
    if (!isScrubbing) return;
    const updateFromClientX = (clientX: number) => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const x = clientX - rect.left + container.scrollLeft;
      const t = Math.max(0, Math.min(safeDuration, x / pxPerSec));
      onSeek(Number(t.toFixed(2)));
    };

    const onMove = (e: PointerEvent) => updateFromClientX(e.clientX);
    const onUp = () => setIsScrubbing(false);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [isScrubbing, pxPerSec, safeDuration, onSeek]);

  const startDrag = (
    e: React.PointerEvent,
    cue: DramaCue,
    mode: DragMode
  ) => {
    e.stopPropagation();
    onSelectCue(cue.id);
    setDragState({
      cueId: cue.id,
      mode,
      startX: e.clientX,
      origStart: cue.startSec,
      origEnd: cue.endSec,
      previewStart: cue.startSec,
      previewEnd: cue.endSec,
    });
  };

  const scrollToCue = (cueId: string) => {
    const target = cues.find((c) => c.id === cueId);
    if (!target) return;
    onSelectCue(target.id);
    onSeek(target.startSec);
    const container = scrollContainerRef.current;
    if (container) {
      const leftPx = Math.max(0, target.startSec * pxPerSec - 140);
      container.scrollTo({ left: leftPx, behavior: "smooth" });
    }
  };

  // Build ruler ticks
  const stepSec = pxPerSec >= 90 ? 1 : pxPerSec >= 45 ? 2 : 5;
  const ticks: number[] = [];
  for (let t = 0; t <= Math.ceil(safeDuration); t += stepSec) {
    ticks.push(t);
  }

  const playheadPct = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  return (
    <div
      className="flex flex-col bg-[#121722] border border-white/10 rounded-lg overflow-hidden relative shadow-[0_10px_30px_rgba(2,8,23,0.45)]"
      onMouseEnter={openWaterfall}
      onMouseLeave={scheduleCloseWaterfall}
    >
      {/* Top luminous waterfall shimmer edge */}
      <div
        className={`h-[2px] w-full timeline-waterfall-edge transition-opacity duration-300 ${
          isWaterfallOpen ? "opacity-100" : "opacity-60"
        }`}
      />

      {/* Compact Always-Visible Trigger Bar (Hidden-by-default dock header) */}
      <button
        type="button"
        onClick={handleToggleWaterfallByTouchOrClick}
        aria-expanded={isWaterfallOpen}
        aria-label="បើក ឬលាក់ផ្ទាំងតារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ"
        className={`w-full flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 bg-[#0F141E] hover:bg-[#131b29] transition-colors text-left cursor-pointer relative group/wfbar ${
          isWaterfallOpen ? "border-b border-white/10" : ""
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-full glass-3d-orb glass-3d-orb-sky flex items-center justify-center shrink-0 text-sky-300 group-hover/wfbar:scale-105 transition-transform">
            <Waves className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
            <MoveHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">តារាងអូសបន្លាយអត្ថបទតាមសំឡេងតួអង្គ</span>
          </div>

          <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap">
            {cues.length} ឃ្លា · {characterLanes.length} តួអង្គ
          </span>

          {overlapSummary.overlapCount > 0 ? (
            <span
              onClick={(e) => {
                e.stopPropagation();
                openWaterfall();
                setIsPinned(true);
                if (overlapSummary.firstOverlapCueId) {
                  scrollToCue(overlapSummary.firstOverlapCueId);
                }
              }}
              className="px-2.5 py-0.5 glass-3d-orb glass-3d-orb-rose text-[10.5px] text-rose-200 font-medium inline-flex items-center gap-1 hover:scale-105 whitespace-nowrap shrink-0"
              title="ចុចដើម្បីមើលឃ្លាដែលជាន់គ្នា"
            >
              <AlertTriangle className="w-3 h-3 text-rose-300" />
              <span className="font-mono-tabular">ជាន់គ្នា {overlapSummary.overlapCount} ឃ្លា</span>
            </span>
          ) : (
            <span className="text-[11px] text-emerald-300/90 inline-flex items-center gap-1 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">គ្មានការជាន់គ្នា</span>
            </span>
          )}

          {!allowKhmerTranslation && (
            <span className="text-[11px] text-rose-300 inline-flex items-center gap-1 whitespace-nowrap">
              <Lock className="w-3 h-3 text-rose-300 shrink-0" />
              <span>បិទអត្ថបទខ្មែរ · ហាមសំឡេងរួម</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-[11px] font-mono-tabular text-amber-200/90 hidden sm:inline">
            {formatTimecode(currentTime)} / {formatTimecode(safeDuration)}
          </span>

          {isPinned && isWaterfallOpen && (
            <span className="text-[10px] text-sky-300 bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 rounded-full whitespace-nowrap">
              ជាប់អេក្រង់
            </span>
          )}

          <span className="inline-flex items-center gap-1 text-[11px] text-sky-200/90 group-hover/wfbar:text-sky-100 whitespace-nowrap">
            <span>{isWaterfallOpen ? "បិទ / លាក់" : "ប៉ះដើម្បីបើក"}</span>
            {isWaterfallOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-sky-300" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-sky-300 animate-waterfall-hint" />
            )}
          </span>
        </div>

        {/* Micro live playhead progress strip when collapsed */}
        {!isWaterfallOpen && (
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/5 pointer-events-none">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-amber-400 to-amber-300 transition-[width] duration-100"
              style={{ width: `${playheadPct}%` }}
            />
          </div>
        )}
      </button>

      {/* Collapsible Waterfall Body */}
      <div
        className={`timeline-waterfall-shell ${isWaterfallOpen ? "is-open" : ""}`}
        aria-hidden={!isWaterfallOpen}
      >
        <div className="timeline-waterfall-inner">
          {/* Translucent silky water veil sweeping top-to-bottom on each open */}
          {isWaterfallOpen && veilBurstId > 0 && (
            <div key={`wf_veil_${veilBurstId}`} className="timeline-waterfall-veil" />
          )}

          {/* Timeline Toolbar (Waterfall Tier 1) */}
          <div
            style={{ ["--wf-delay" as string]: "20ms" }}
            className="timeline-wf-tier flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 border-b border-white/10 bg-[#0D121C]"
          >
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>អូស ឬទាញគែមប្រអប់អត្ថបទដើម្បីផ្គូផ្គងតាមរលកសំឡេង</span>
            </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddCueAtPlayhead}
            className="px-3.5 py-1.5 glass-3d-orb text-xs font-medium text-slate-100 flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-amber-300" />
            <span>បន្ថែមឃ្លា</span>
          </button>

          <button
            type="button"
            onClick={onSplitCueAtPlayhead}
            className="px-3.5 py-1.5 glass-3d-orb text-xs font-medium text-slate-100 flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0"
            title="កាត់ឃ្លានៅត្រង់បន្ទាត់ Playhead"
          >
            <Scissors className="w-3.5 h-3.5 text-sky-300" />
            <span>កាត់ឃ្លា</span>
          </button>

          <button
            type="button"
            onClick={() => setSnapEnabled((s) => !s)}
            className={`px-3.5 py-1.5 glass-3d-orb text-xs font-medium flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0 ${
              snapEnabled
                ? "glass-3d-orb-amber text-amber-200"
                : "text-slate-300"
            }`}
            title="ទាញចាប់តាមចំណុចចាប់ផ្តើមសំឡេងតួអង្គដោយស្វ័យប្រវត្តិ"
          >
            <Magnet className="w-3.5 h-3.5" />
            <span>ចាប់តាមរលកសំឡេង</span>
          </button>

          <button
            type="button"
            onClick={onToggleAntiOverlap}
            className={`px-3.5 py-1.5 glass-3d-orb text-xs font-medium flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0 ${
              antiOverlapEnabled
                ? "glass-3d-orb-emerald text-emerald-200"
                : "text-slate-300"
            }`}
            title="ការពារមិនអោយអូស ឬបន្លាយឃ្លានិយាយជាន់គ្នាដោយស្វ័យប្រវត្តិ"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>ការពារជាន់គ្នា</span>
          </button>

          <button
            type="button"
            onClick={onSmartAutoArrange}
            className="px-3.5 py-1.5 glass-3d-orb glass-3d-orb-amber text-xs font-semibold text-amber-200 flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0"
            title="តម្រៀបប្រអប់អត្ថបទ និងសំឡេងខ្មែរ ApsaraVox តាមលំដាប់ពេលដោយស្វ័យប្រវត្តិ កុំអោយជាន់គ្នា"
          >
            <Wand2 className="w-3.5 h-3.5 text-amber-300" />
            <span>តម្រៀបឆ្លាតវៃ</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={allowKhmerTranslation}
            onClick={onToggleKhmerTranslation}
            className={`px-3.5 py-1.5 glass-3d-orb text-xs font-medium flex items-center gap-1.5 hover:scale-105 whitespace-nowrap shrink-0 ${
              allowKhmerTranslation
                ? "glass-3d-orb-amber text-amber-200"
                : "glass-3d-orb-rose text-rose-200"
            }`}
            title={
              allowKhmerTranslation
                ? "ចុចដើម្បីបិទផ្ទាំង អត្ថបទខ្មែរ (អូស/បន្លាយ) និងហាមបង្កើតសំឡេងរួម (តួអង្គផ្សេងៗបកប្រែ និងបង្កើតសំឡេងបានធម្មតា)"
                : "ចុចដើម្បីបើកផ្ទាំង អត្ថបទខ្មែរ (អូស/បន្លាយ) និងអនុញ្ញាតការបង្កើតសំឡេងរួម"
            }
          >
            {allowKhmerTranslation ? (
              <Eye className="w-3.5 h-3.5 text-amber-300" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-rose-300" />
            )}
            <span>
              {allowKhmerTranslation
                ? "អត្ថបទខ្មែរ៖ បើក"
                : "អត្ថបទខ្មែរ៖ បិទ (ហាមសំឡេងរួម)"}
            </span>
          </button>

          <div className="flex items-center gap-1.5 pl-2 border-l border-white/10">
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.max(20, z - 12))}
              className="w-8 h-8 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
              title="បង្រួម Timeline"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                setTimelineResizeState({
                  mode: "zoom-scrub",
                  startX: e.clientX,
                  startY: e.clientY,
                  origLabelWidth: labelColWidth,
                  origTrackScale: trackScale,
                  origPxPerSec: pxPerSec,
                });
              }}
              onDoubleClick={() => setPxPerSec(58)}
              className="px-2.5 py-1 glass-3d-orb font-mono-tabular text-[11px] text-slate-200 hover:text-amber-200 cursor-ew-resize whitespace-nowrap"
              title="ចាប់អូសឆ្វេង/ស្តាំ ដើម្បីបង្រួមតូច ឬពង្រីកធំ Timeline"
            >
              <span>{pxPerSec}px/s</span>
            </button>
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.min(240, z + 12))}
              className="w-8 h-8 glass-3d-orb text-slate-200 hover:text-white flex items-center justify-center hover:scale-105"
              title="ពង្រីក Timeline"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            {isCustomLayout && (
              <button
                type="button"
                onClick={() => {
                  setLabelColWidth(176);
                  setTrackScale(1);
                  setPxPerSec(58);
                }}
                className="w-8 h-8 glass-3d-orb text-slate-300 hover:text-amber-200 flex items-center justify-center hover:scale-105"
                title="កំណត់ទំហំតារាង TIME / TIMECODE ទៅស្តង់ដាដើម"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsPinned((p) => !p)}
              className={`w-8 h-8 glass-3d-orb flex items-center justify-center hover:scale-105 ${
                isPinned
                  ? "glass-3d-orb-sky text-sky-200"
                  : "text-slate-300 hover:text-sky-200"
              }`}
              title={
                isPinned
                  ? "ដោះខ្ទាស់ (លាក់វិញដោយស្វ័យប្រវត្តិពេលដកម៉ៅ)"
                  : "ខ្ទាស់ផ្ទាំងអោយបើកជាប់អេក្រង់"
              }
            >
              {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Multi-Track Body */}
      <div className="flex relative">
        {/* Left Sticky Track Labels (Draggable Width & Track Scale) */}
        <div
          style={{ width: `${labelColWidth}px` }}
          className="shrink-0 bg-[#0F141E] border-r border-white/10 z-20 select-none relative"
        >
          <div
            style={{ height: `${rulerH}px` }}
            className="border-b border-white/10 px-2.5 flex items-center justify-between gap-1.5 relative group/timehdr"
          >
            <span className="text-[11px] font-mono-tabular text-slate-400 truncate">
              TIME / TIMECODE
            </span>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTimelineResizeState({
                  mode: "both-corner",
                  startX: e.clientX,
                  startY: e.clientY,
                  origLabelWidth: labelColWidth,
                  origTrackScale: trackScale,
                  origPxPerSec: pxPerSec,
                });
              }}
              onDoubleClick={() => {
                setTrackScale(1);
                setPxPerSec(58);
              }}
              title="ចាប់អូសដើម្បីបង្រួមតូច ឬពង្រីកធំជួរ TIME / TIMECODE (ចុចពីរដងដើម្បីកំណត់ដើម)"
              className="px-1.5 py-0.5 glass-3d-orb text-[9px] font-mono-tabular text-amber-300 cursor-nwse-resize shrink-0"
            >
              <span>{Math.round(trackScale * 100)}%</span>
            </button>

            {/* Bottom-edge Drag Handle on TIME / TIMECODE row to resize track heights */}
            <div
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setTimelineResizeState({
                  mode: "row-scale",
                  startX: e.clientX,
                  startY: e.clientY,
                  origLabelWidth: labelColWidth,
                  origTrackScale: trackScale,
                  origPxPerSec: pxPerSec,
                });
              }}
              title="អូសឡើង/ចុះ ដើម្បីបង្រួមតូច ឬពង្រីកធំកម្ពស់ជួរ"
              className="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize hover:bg-amber-400/60 transition-colors"
            />
          </div>

          <div
            style={{ height: `${waveH}px`, ["--wf-delay" as string]: "95ms" }}
            className="timeline-wf-tier border-b border-white/10 px-3 flex flex-col justify-center overflow-hidden"
          >
            <span className={`font-medium text-slate-200 truncate ${isCompactScale ? "text-[11px]" : "text-xs"}`}>
              រលកសំឡេងតួអង្គ
            </span>
            {!isCompactScale && (
              <span className="text-[11px] text-slate-500 truncate">Character Voice</span>
            )}
          </div>
          {allowKhmerTranslation && (
            <div
              style={{ height: `${subH}px`, ["--wf-delay" as string]: "145ms" }}
              className="timeline-wf-tier border-b border-white/10 px-3 flex flex-col justify-center overflow-hidden"
            >
              <span className={`font-medium text-amber-300 truncate ${isCompactScale ? "text-[11px]" : "text-xs"}`}>
                អត្ថបទខ្មែរ (អូស/បន្លាយ)
              </span>
              {!isCompactScale && (
                <span className="text-[11px] text-slate-500 truncate">Subtitles · រួមទាំងអស់</span>
              )}
            </div>
          )}

          {/* Per-Character ApsaraVox Khmer Voice Labels (1 Character = 1 Box/Lane) */}
          {characterLanes.map((lane, laneIdx) => (
            <div
              key={`label_${lane.key}`}
              style={{
                height: `${laneH}px`,
                ["--wf-delay" as string]: `${190 + Math.min(laneIdx, 6) * 45}ms`,
              }}
              className="timeline-wf-tier border-b last:border-b-0 border-white/10 px-3 flex flex-col justify-center overflow-hidden"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${lane.theme.dot}`} />
                <span
                  className={`font-semibold truncate ${lane.theme.labelText} ${
                    isCompactScale ? "text-[11px]" : "text-xs"
                  }`}
                >
                  {lane.speakerName}
                </span>
              </div>
              {!isCompactScale && (
                <span className="text-[10px] text-slate-400 truncate mt-0.5 font-mono-tabular">
                  ApsaraVox · {lane.voiceLabel} · {lane.cues.length} ឃ្លា
                </span>
              )}
            </div>
          ))}

          {/* Draggable Right Vertical Divider Handle for TIME / TIMECODE Label Column */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="អូសប្តូរទំហំជួរ TIME / TIMECODE"
            onPointerDown={(e) => {
              e.preventDefault();
              setTimelineResizeState({
                mode: "col-width",
                startX: e.clientX,
                startY: e.clientY,
                origLabelWidth: labelColWidth,
                origTrackScale: trackScale,
                origPxPerSec: pxPerSec,
              });
            }}
            onDoubleClick={() => setLabelColWidth(176)}
            title="ចាប់អូសឆ្វេង/ស្តាំ ដើម្បីបង្រួមតូច ឬពង្រីកធំផ្ទាំង TIME / TIMECODE (ចុចពីរដងដើម្បីកំណត់ដើម)"
            className="absolute top-0 bottom-0 -right-1.5 w-3 cursor-col-resize z-30 flex items-center justify-center group/colresize"
          >
            <div
              className={`w-0.5 h-full transition-colors ${
                timelineResizeState?.mode === "col-width"
                  ? "bg-amber-400"
                  : "bg-transparent group-hover/colresize:bg-amber-400/75"
              }`}
            />
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-3 h-10 rounded-full border flex items-center justify-center transition-opacity ${
                timelineResizeState?.mode === "col-width"
                  ? "opacity-100 bg-amber-500 border-amber-300 text-slate-950"
                  : "opacity-0 group-hover/colresize:opacity-100 bg-[#1A2130] border-white/25 text-slate-200"
              }`}
            >
              <GripVertical className="w-2.5 h-2.5" />
            </div>
          </div>
        </div>

        {/* Horizontally Scrollable Tracks */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-x-auto relative bg-[#0B0E14]"
        >
          <div style={{ width: `${totalWidth}px` }} className="relative">
            {/* 1. Time Ruler (Click/Drag to Seek, Wheel or Bottom Edge to Resize) */}
            <div
              ref={timeRulerRef}
              style={{ height: `${rulerH}px`, ["--wf-delay" as string]: "55ms" }}
              className="timeline-wf-tier border-b border-white/10 bg-[#0F141E] relative cursor-ew-resize select-none group/ruler"
              title="អូសដើម្បីរំកិលពេលវេលា · បង្វិល Mouse Wheel ដើម្បីបង្រួមតូច/ពង្រីកធំ TIME / TIMECODE"
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const t = Math.max(0, Math.min(safeDuration, (e.clientX - rect.left) / pxPerSec));
                onSeek(Number(t.toFixed(2)));
                setIsScrubbing(true);
              }}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: `${t * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/15 pl-1.5 flex items-center text-[11px] font-mono-tabular text-slate-400 pointer-events-none"
                >
                  {formatTimecode(t)}
                </div>
              ))}

              {/* Bottom-edge Drag Handle on Time Ruler to resize row heights */}
              <div
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTimelineResizeState({
                    mode: "row-scale",
                    startX: e.clientX,
                    startY: e.clientY,
                    origLabelWidth: labelColWidth,
                    origTrackScale: trackScale,
                    origPxPerSec: pxPerSec,
                  });
                }}
                title="អូសឡើង/ចុះ ដើម្បីបង្រួមតូច ឬពង្រីកធំជួរ TIME / TIMECODE"
                className="absolute bottom-0 left-0 right-0 h-1.5 cursor-ns-resize hover:bg-amber-400/60 transition-colors"
              />
            </div>

            {/* 2. Character Voice Waveform Track */}
            <div
              style={{ height: `${waveH}px`, ["--wf-delay" as string]: "95ms" }}
              className="timeline-wf-tier border-b border-white/10 relative cursor-pointer"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const t = Math.max(0, Math.min(safeDuration, (e.clientX - rect.left) / pxPerSec));
                onSeek(Number(t.toFixed(2)));
              }}
            >
              <canvas ref={waveformCanvasRef} className="block" />
            </div>

            {/* 3. Master Draggable & Stretchable Subtitle Blocks Track */}
            {allowKhmerTranslation && (
              <div
                style={{ height: `${subH}px`, ["--wf-delay" as string]: "145ms" }}
                className="timeline-wf-tier border-b border-white/10 relative bg-[#0E131D]"
              >
                {cues.map((cue) => {
                  const isSelected = cue.id === selectedCueId;
                  const isOverlap = overlapSummary.overlappingIds.has(cue.id);
                  const leftPx = cue.startSec * pxPerSec;
                  const widthPx = Math.max(24, (cue.endSec - cue.startSec) * pxPerSec);
                  const theme = themeByCueId.get(cue.id) || CHARACTER_THEMES[0];
                  const isDraggingThis = dragState?.cueId === cue.id;

                  return (
                    <div
                      key={cue.id}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      onPointerDown={(e) => startDrag(e, cue, "move")}
                      className={`absolute top-2 bottom-2 rounded border transition-shadow select-none cursor-grab active:cursor-grabbing flex items-center overflow-hidden ${
                        isOverlap
                          ? "border-rose-400 bg-rose-500/20 hover:bg-rose-500/25"
                          : theme.subBlock
                      } ${isSelected ? "ring-2 ring-amber-400 shadow-lg z-10" : ""}`}
                    >
                      {/* Left Stretch Handle */}
                      <div
                        onPointerDown={(e) => startDrag(e, cue, "stretch-left")}
                        title="អូសបន្លាយខាងឆ្វេង"
                        className="w-2.5 h-full shrink-0 cursor-ew-resize bg-white/10 hover:bg-amber-400/80 flex items-center justify-center transition-colors"
                      >
                        <span className="w-0.5 h-5 bg-white/60 rounded-full" />
                      </div>

                      {/* Center Cue Content */}
                      <div className="flex-1 min-w-0 px-2 py-1 pointer-events-none">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tabular text-slate-300">
                          <span className={`truncate font-sans font-medium ${isOverlap ? "text-rose-200" : theme.labelText}`}>
                            {cue.speakerName}
                            {isOverlap ? " · ជាន់គ្នា" : ""}
                          </span>
                          <span className="shrink-0 text-slate-400">
                            {(cue.endSec - cue.startSec).toFixed(2)}s
                          </span>
                        </div>
                        <p className="text-xs text-white font-medium truncate leading-snug mt-0.5">
                          {cue.khmerText || cue.chineseText}
                        </p>
                      </div>

                      {/* Right Stretch Handle */}
                      <div
                        onPointerDown={(e) => startDrag(e, cue, "stretch-right")}
                        title="អូសបន្លាយខាងស្តាំ"
                        className="w-2.5 h-full shrink-0 cursor-ew-resize bg-white/10 hover:bg-amber-400/80 flex items-center justify-center transition-colors"
                      >
                        <span className="w-0.5 h-5 bg-white/60 rounded-full" />
                      </div>

                      {/* Live Drag / Stretch Timecode HUD */}
                      {isDraggingThis && (
                        <div className="absolute -top-7 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-slate-950 border border-amber-400/60 text-[10px] font-mono-tabular text-amber-300 whitespace-nowrap shadow z-30 pointer-events-none">
                          {formatTimecode(dragState.previewStart)} →{" "}
                          {formatTimecode(dragState.previewEnd)} (
                          {(dragState.previewEnd - dragState.previewStart).toFixed(2)}s)
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 4+. Dedicated Per-Character ApsaraVox Khmer Voice Lanes (1 Character = 1 Box/Row) */}
            {characterLanes.map((lane, laneIdx) => (
              <div
                key={`lane_${lane.key}`}
                style={{
                  height: `${laneH}px`,
                  ["--wf-delay" as string]: `${190 + Math.min(laneIdx, 6) * 45}ms`,
                }}
                className="timeline-wf-tier border-b last:border-b-0 border-white/10 relative bg-[#0B0E14]"
              >
                {lane.cues.map((cue) => {
                  const cueDur = Math.max(0.45, cue.endSec - cue.startSec);
                  const audioDur = cue.dubDurationSec || cueDur;
                  const displayDur = Math.max(cueDur, cue.dubDurationSec || 0);
                  const leftPx = cue.startSec * pxPerSec;
                  const boxWidthPx = Math.max(24, displayDur * pxPerSec);
                  const audioRatioPct = Math.min(100, Math.round((audioDur / displayDur) * 100));
                  const isSelected = cue.id === selectedCueId;
                  const isOverlap = overlapSummary.overlappingIds.has(cue.id);
                  const isOverflow = Boolean(
                    cue.dubDurationSec && cue.dubDurationSec > cueDur + 0.15
                  );

                  return (
                    <div
                      key={`dub_${cue.id}`}
                      style={{ left: `${leftPx}px`, width: `${boxWidthPx}px` }}
                      onPointerDown={(e) => startDrag(e, cue, "move")}
                      className={`group absolute top-2 bottom-2 rounded border transition-shadow select-none cursor-grab active:cursor-grabbing flex items-center overflow-hidden ${
                        isOverlap
                          ? "bg-rose-500/20 border-rose-400 text-rose-100"
                          : cue.dubAudioBase64
                          ? isOverflow
                            ? "bg-amber-500/20 border-amber-400/70 text-amber-100"
                            : lane.theme.dubBlock
                          : "bg-slate-800/40 border-white/10 border-dashed text-slate-400"
                      } ${isSelected ? "ring-2 ring-amber-400 shadow z-10" : ""}`}
                    >
                      {/* Left Stretch Handle */}
                      <div
                        onPointerDown={(e) => startDrag(e, cue, "stretch-left")}
                        title="អូសបន្លាយសំឡេងខាងឆ្វេង"
                        className="w-2 h-full shrink-0 cursor-ew-resize bg-white/10 hover:bg-amber-400/80 transition-colors"
                      />

                      {/* Voice Box Body */}
                      <div className="flex-1 min-w-0 px-2 py-1 flex items-center justify-between gap-1.5 pointer-events-none">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-medium truncate text-white/95 leading-tight">
                            {cue.khmerText || cue.chineseText}
                          </div>
                          <div className="text-[10px] font-mono-tabular opacity-80 truncate">
                            {cue.isSynthesizing
                              ? "កំពុងបង្កើតសំឡេង..."
                              : cue.dubAudioBase64
                              ? `${audioDur.toFixed(2)}s · ${
                                  cue.dubEngineUsed === "apsaravox-voxcpm2"
                                    ? "VoxCPM2"
                                    : "ApsaraVox"
                                }${isOverlap ? " · ជាន់គ្នា" : ""}`
                              : `មិនទាន់មានសំឡេង (${cueDur.toFixed(2)}s)`}
                          </div>
                        </div>

                        {isOverflow && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onStretchCueToDub(cue.id);
                            }}
                            className="pointer-events-auto px-2 py-0.5 glass-3d-orb glass-3d-orb-amber text-amber-200 font-semibold text-[10px] shrink-0 flex items-center gap-0.5 whitespace-nowrap"
                            title="អូសបន្លាយប្រអប់អត្ថបទឱ្យត្រូវនឹងប្រវែងសំឡេងខ្មែរ (កុំអោយជាន់គ្នា)"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>បន្លាយ</span>
                          </button>
                        )}
                      </div>

                      {/* Right Stretch Handle */}
                      <div
                        onPointerDown={(e) => startDrag(e, cue, "stretch-right")}
                        title="អូសបន្លាយសំឡេងខាងស្តាំ"
                        className="w-2 h-full shrink-0 cursor-ew-resize bg-white/10 hover:bg-amber-400/80 transition-colors"
                      />

                      {/* Audio Fill Bar */}
                      {cue.dubAudioBase64 && (
                        <div
                          className={`absolute bottom-0 left-0 h-0.5 pointer-events-none ${
                            isOverlap
                              ? "bg-rose-400"
                              : isOverflow
                              ? "bg-amber-400"
                              : lane.theme.audioBar
                          }`}
                          style={{ width: `${audioRatioPct}%` }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}

            {/* Playhead Needle across all tracks */}
            <div
              style={{ transform: `translateX(${currentTime * pxPerSec}px)` }}
              className="absolute top-0 bottom-0 left-0 w-px bg-amber-400 pointer-events-none z-30 will-change-transform"
            >
              <div className="w-3 h-3 -ml-[5.5px] bg-amber-400 rotate-45 -mt-1" />
            </div>
          </div>
        </div>

        {/* Live Resize / Zoom HUD Overlay */}
        {timelineResizeState && (
          <div className="absolute top-2 right-3 z-40 px-2.5 py-1 rounded-full bg-slate-950/95 border border-amber-400/60 text-[11px] font-mono-tabular text-amber-300 shadow-lg pointer-events-none">
            {timelineResizeState.mode === "col-width"
              ? `ទទឹងជួរ TIME: ${labelColWidth}px`
              : timelineResizeState.mode === "row-scale"
              ? `កម្ពស់ជួរ: ${Math.round(trackScale * 100)}%`
              : timelineResizeState.mode === "zoom-scrub"
              ? `មាត្រដ្ឋានពេល: ${pxPerSec}px/s`
              : `ទំហំ ${Math.round(trackScale * 100)}% · ${pxPerSec}px/s`}
          </div>
        )}
      </div>

      {/* Bottom Draggable Resize Bar & Corner 2D Shrink/Expand Handle */}
      <div className="relative h-6 bg-[#0F141E] border-t border-white/10 flex items-center justify-center select-none">
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="អូសបង្រួមតូច ឬពង្រីកធំតារាង TIME / TIMECODE"
          onPointerDown={(e) => {
            e.preventDefault();
            setTimelineResizeState({
              mode: "row-scale",
              startX: e.clientX,
              startY: e.clientY,
              origLabelWidth: labelColWidth,
              origTrackScale: trackScale,
              origPxPerSec: pxPerSec,
            });
          }}
          onDoubleClick={() => setTrackScale(1)}
          title="ចាប់អូសឡើង/ចុះ ដើម្បីបង្រួមតូច ឬពង្រីកធំតារាង TIME / TIMECODE (ចុចពីរដងដើម្បីកំណត់ដើម)"
          className="flex-1 h-full cursor-ns-resize flex items-center justify-center group/bottomresize"
        >
          <div
            className={`px-3 py-0.5 glass-3d-orb flex items-center gap-1.5 text-[10px] font-mono-tabular ${
              timelineResizeState?.mode === "row-scale"
                ? "glass-3d-orb-amber text-amber-200"
                : "text-slate-300 group-hover/bottomresize:text-amber-200"
            }`}
          >
            <GripHorizontal className="w-3 h-3" />
            <span>{Math.round(trackScale * 100)}%</span>
          </div>
        </div>

        {/* Bottom-Right Corner 2D Resize Handle (Vertical Scale + Horizontal Time Zoom) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setTimelineResizeState({
              mode: "both-corner",
              startX: e.clientX,
              startY: e.clientY,
              origLabelWidth: labelColWidth,
              origTrackScale: trackScale,
              origPxPerSec: pxPerSec,
            });
          }}
          onDoubleClick={() => {
            setTrackScale(1);
            setPxPerSec(58);
          }}
          title="ចាប់អូសជ្រុង ដើម្បីបង្រួមតូច ឬពង្រីកធំទាំងកម្ពស់ និងទំហំពេលវេលា"
          className="w-8 h-full cursor-nwse-resize flex items-center justify-center text-slate-300 hover:text-amber-300 border-l border-white/10 shrink-0"
        >
          <svg viewBox="0 0 12 12" className="w-3 h-3" aria-hidden="true">
            <path
              d="M11 3L3 11M11 7L7 11"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
        </div>
      </div>
    </div>
  );
};
