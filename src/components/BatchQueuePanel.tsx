import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Film,
  FilePlus2,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  RotateCcw,
  Square,
  X,
} from "lucide-react";
import type { CharacterProfile, DramaCue } from "../types/drama";
import { formatTimecode, type DecodedMediaAnalysis } from "../utils/audioMedia";

export type BatchVideoStatus =
  | "queued"
  | "analyzing"
  | "removing_vocals"
  | "transcribing"
  | "synthesizing"
  | "rendering"
  | "done"
  | "error";

export interface BatchVideoItem {
  id: string;
  file: File | null;
  fileSizeBytes: number;
  title: string;
  videoUrl: string;
  bgmAudioUrl: string | null;
  useBgmOnly: boolean;
  durationSec: number;
  analysis: DecodedMediaAnalysis | null;
  cues: DramaCue[];
  characters: CharacterProfile[];
  sourceVideoSize: { width: number; height: number } | null;
  status: BatchVideoStatus;
  stepLabel: string;
  progressPct: number;
  phraseCount: number;
  voicedCount: number;
  renderedMp4Url?: string | null;
  renderedFilename?: string | null;
  isCleanedUp?: boolean;
  errorMessage?: string;
}

interface BatchQueuePanelProps {
  items: BatchVideoItem[];
  activeItemId: string | null;
  isRunning: boolean;
  autoStartOnAdd: boolean;
  autoRemoveVocals: boolean;
  autoRenderFhd: boolean;
  autoCleanupAfterDownload: boolean;
  onToggleAutoStartOnAdd: (next: boolean) => void;
  onToggleAutoRemoveVocals: (next: boolean) => void;
  onToggleAutoRenderFhd: (next: boolean) => void;
  onToggleAutoCleanupAfterDownload: (next: boolean) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onStartBatch: () => void;
  onStopBatch: () => void;
  onSelectItem: (id: string) => void;
  onRetryItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onClearCompleted: () => void;
  onExportItemMp4: (id: string) => void;
  onDownloadItemSrt: (id: string) => void;
  onClosePanel: () => void;
  downloadFolderLabel: string;
  onOpenDownloadFolderModal: () => void;
}

export const BatchQueuePanel: React.FC<BatchQueuePanelProps> = ({
  items,
  activeItemId,
  isRunning,
  autoStartOnAdd,
  autoRemoveVocals,
  autoRenderFhd,
  autoCleanupAfterDownload,
  onToggleAutoStartOnAdd,
  onToggleAutoRemoveVocals,
  onToggleAutoRenderFhd,
  onToggleAutoCleanupAfterDownload,
  onAddFiles,
  onStartBatch,
  onStopBatch,
  onSelectItem,
  onRetryItem,
  onRemoveItem,
  onClearCompleted,
  onExportItemMp4,
  onDownloadItemSrt,
  onClosePanel,
  downloadFolderLabel,
  onOpenDownloadFolderModal,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  const doneCount = items.filter((i) => i.status === "done").length;
  const queuedOrErrorCount = items.filter(
    (i) => i.status === "queued" || i.status === "error"
  ).length;
  const totalPhrases = items.reduce((acc, i) => acc + i.phraseCount, 0);

  const isProcessingStatus = (s: BatchVideoStatus) =>
    s === "analyzing" ||
    s === "removing_vocals" ||
    s === "transcribing" ||
    s === "synthesizing" ||
    s === "rendering";

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className={`bg-[#121722] border rounded-lg overflow-hidden transition-colors ${
        isDraggingOver ? "border-amber-400 bg-amber-500/5" : "border-white/10"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />

      {/* Panel Header */}
      <div className="px-3 py-2 bg-[#0F141E] border-b border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <h2 className="text-xs font-semibold text-white truncate">
              បញ្ជីវីដេអូភាគ (Batch)
            </h2>
            {items.length > 0 && (
              <span className="text-[11px] text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
                {doneCount}/{items.length} · {totalPhrases} ឃ្លា
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {doneCount > 0 && !isRunning && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="px-2 py-1 rounded border border-white/10 text-[10px] text-slate-400 hover:text-white whitespace-nowrap shrink-0"
                title="សម្អាតភាគដែលរួចរាល់ចេញពីបញ្ជី"
              >
                សម្អាត
              </button>
            )}
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => setIsCollapsed((c) => !c)}
                className="p-1 rounded border border-white/10 text-slate-400 hover:text-white"
                title={isCollapsed ? "បង្ហាញបញ្ជី" : "បង្រួមបញ្ជី"}
              >
                {isCollapsed ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClosePanel}
              className="p-1 rounded border border-white/10 text-slate-400 hover:text-white"
              title="លាក់បន្ទះបញ្ជីវីដេអូ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              className="px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="ដំណើរការស្តាប់ បំបែកឃ្លា និងបង្កើតសំឡេង ApsaraVox ដោយស្វ័យប្រវត្តិភ្លាមពេលផ្ទុកវីដេអូចូល"
            >
              <input
                type="checkbox"
                checked={autoStartOnAdd}
                onChange={(e) => onToggleAutoStartOnAdd(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              <span>ដំណើរការភ្លាម</span>
            </label>

            <label
              className="px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="ដកសំឡេងនិយាយចេញទុកតែភ្លេងសុទ្ធ (BGM) ដោយស្វ័យប្រវត្តិសម្រាប់ភាគនីមួយៗ"
            >
              <input
                type="checkbox"
                checked={autoRemoveVocals}
                onChange={(e) => onToggleAutoRemoveVocals(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              <span>ដកសំឡេងនិយាយ</span>
            </label>

            <label
              className="px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="តម្រៀបឃ្លាកុំឱ្យជាន់គ្នា និង Render FHD Turbo MP4 ដោយស្វ័យប្រវត្តិក្រោយបង្កើតសំឡេងរួច"
            >
              <input
                type="checkbox"
                checked={autoRenderFhd}
                onChange={(e) => onToggleAutoRenderFhd(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              <span>Render FHD Turbo MP4</span>
            </label>

            <label
              className="px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-[10px] text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              title="លុបឯកសារបណ្តោះអាសន្នដែលបង្កើតវីដេអូចោលភ្លាមៗក្រោយទាញយករួច ដើម្បីកុំឱ្យកម្មវិធីដំណើរការយឺត"
            >
              <input
                type="checkbox"
                checked={autoCleanupAfterDownload}
                onChange={(e) => onToggleAutoCleanupAfterDownload(e.target.checked)}
                className="accent-emerald-500 rounded"
              />
              <span>លុបឯកសារក្រោយទាញយក</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenDownloadFolderModal}
              title={`Folder រក្សាទុក៖ ${downloadFolderLabel}`}
              className="px-2 py-1 rounded border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-medium text-amber-200 flex items-center gap-1 whitespace-nowrap shrink-0 max-w-[160px]"
            >
              <FolderOpen className="w-3 h-3 text-amber-400 shrink-0" />
              <span className="truncate">{downloadFolderLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2 py-1 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-[11px] font-medium text-white flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3 h-3 text-amber-400" />
              <span>+ បន្ថែមភាគ</span>
            </button>

            {isRunning ? (
              <button
                type="button"
                onClick={onStopBatch}
                className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-[11px] font-semibold text-rose-200 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>បញ្ឈប់</span>
              </button>
            ) : (
              items.length > 0 &&
              queuedOrErrorCount > 0 && (
                <button
                  type="button"
                  onClick={onStartBatch}
                  className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>ដំណើរការតគ្នា</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* Queue Body */}
      {!isCollapsed && (
        <div className="p-2.5">
          {items.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="py-4 px-3 rounded-lg border border-dashed border-white/15 bg-[#0B0E14] hover:border-amber-400/50 cursor-pointer flex flex-col items-center justify-center text-center gap-1.5 transition-colors"
            >
              <Film className="w-5 h-5 text-amber-400" />
              <div className="text-[11px] font-medium text-white">
                អូសទម្លាក់ ឬចុចដើម្បីផ្ទុកវីដេអូច្រើនចូលព្រមគ្នា
              </div>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                ដកសំឡេងនិយាយ ស្តាប់ បំបែកឃ្លា បកប្រែខ្មែរ បង្កើតសំឡេង ApsaraVox និង Render FHD Turbo MP4 តគ្នាស្វ័យប្រវត្តិ។
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/10 border border-white/10 rounded-lg bg-[#0B0E14] max-h-56 overflow-y-auto">
              {items.map((item, idx) => {
                const isActive = item.id === activeItemId;
                const processing = isProcessingStatus(item.status);
                const sizeMb = ((item.file?.size ?? item.fileSizeBytes ?? 0) / (1024 * 1024)).toFixed(1);

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (!item.isCleanedUp) onSelectItem(item.id);
                    }}
                    className={`px-2.5 py-2 space-y-1.5 transition-colors ${
                      item.isCleanedUp ? "cursor-default" : "cursor-pointer"
                    } ${
                      isActive ? "bg-amber-500/10" : "hover:bg-white/[0.03]"
                    }`}
                  >
                    {/* Top Row: Index + Title + Actions */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className={`text-[11px] font-mono-tabular w-5 shrink-0 ${
                            isActive ? "text-amber-400 font-semibold" : "text-slate-500"
                          }`}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-xs font-medium truncate ${
                                isActive ? "text-amber-200" : "text-white"
                              }`}
                            >
                              {item.title}
                            </span>
                            {isActive && (
                              <span className="text-[10px] text-amber-400 shrink-0 whitespace-nowrap">
                                · លើ Stage
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-tabular flex flex-wrap items-center gap-1">
                            <span>{sizeMb} MB</span>
                            {item.durationSec > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{formatTimecode(item.durationSec)}</span>
                              </>
                            )}
                            {item.phraseCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {item.voicedCount}/{item.phraseCount} សំឡេង
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.status === "done" && (
                          <>
                            {item.cues.length > 0 && (
                              <button
                                type="button"
                                onClick={() => onDownloadItemSrt(item.id)}
                                className="px-1.5 py-0.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-[10px] font-medium text-slate-200 whitespace-nowrap"
                                title="ទាញយក .SRT នៃភាគនេះ"
                              >
                                SRT
                              </button>
                            )}
                            {!item.isCleanedUp ? (
                              <button
                                type="button"
                                onClick={() => onExportItemMp4(item.id)}
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-medium flex items-center gap-0.5 whitespace-nowrap ${
                                  item.renderedMp4Url
                                    ? "border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200"
                                    : "border-amber-500/35 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200"
                                }`}
                                title={
                                  item.renderedMp4Url
                                    ? "ទាញយកឯកសារ .MP4 FHD ដែលបាន Render រួចភ្លាមៗ"
                                    : "បើកផ្ទាំង Render .MP4 សម្រាប់ភាគនេះ"
                                }
                              >
                                <Download className="w-2.5 h-2.5" />
                                <span>{item.renderedMp4Url ? "FHD MP4" : "MP4"}</span>
                              </button>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-[10px] font-medium text-emerald-300 whitespace-nowrap">
                                បានលុបឯកសារ
                              </span>
                            )}
                          </>
                        )}

                        {item.status === "error" && !isRunning && (
                          <button
                            type="button"
                            onClick={() => onRetryItem(item.id)}
                            className="px-1.5 py-0.5 rounded border border-white/15 bg-white/5 hover:bg-white/10 text-[10px] text-amber-300 flex items-center gap-0.5 whitespace-nowrap"
                            title="ដំណើរការភាគនេះឡើងវិញ"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>ម្តងទៀត</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="px-1.5 py-0.5 rounded border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/25 text-[10px] font-medium text-rose-200 flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-colors"
                          title="បោះបង់ និងបិទវីដេអូនេះភ្លាមៗ"
                        >
                          <X className="w-2.5 h-2.5" />
                          <span>បោះបង់</span>
                        </button>
                      </div>
                    </div>

                    {/* Bottom Row: Status & Progress */}
                    <div className="flex items-center gap-2 pl-7">
                      {processing ? (
                        <Loader2 className="w-3 h-3 text-amber-400 animate-spin shrink-0" />
                      ) : item.status === "done" ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : item.status === "error" ? (
                        <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                      ) : (
                        <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span
                            className={`truncate ${
                              item.status === "done"
                                ? "text-emerald-300"
                                : item.status === "error"
                                ? "text-rose-300"
                                : processing
                                ? "text-amber-200"
                                : "text-slate-400"
                            }`}
                          >
                            {item.errorMessage || item.stepLabel}
                          </span>
                          <span className="font-mono-tabular text-slate-400 shrink-0">
                            {Math.round(item.progressPct)}%
                          </span>
                        </div>
                        <div className="mt-0.5 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              item.status === "done"
                                ? "bg-emerald-500"
                                : item.status === "error"
                                ? "bg-rose-500"
                                : "bg-amber-500"
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, item.progressPct))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
