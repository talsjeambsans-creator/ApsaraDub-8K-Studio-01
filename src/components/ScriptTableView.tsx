import React, { useState } from "react";
import {
  Download,
  Languages,
  Loader2,
  Lock,
  Play,
  Plus,
  Search,
  Upload,
  Volume2,
} from "lucide-react";
import { APSARA_VOICES, EMOTION_MODES, type ApsaraVoice } from "../data/apsaraCatalog";
import type { CharacterProfile, DramaCue } from "../types/drama";
import { exportCuesToSrt, formatTimecode } from "../utils/audioMedia";
import { saveDownloadedFile } from "../utils/downloadFolder";

interface ScriptTableViewProps {
  cues: DramaCue[];
  characters: CharacterProfile[];
  voices?: ApsaraVoice[];
  isBatchTranslating: boolean;
  isBatchSynthesizing: boolean;
  allowKhmerTranslation?: boolean;
  onUpdateCue: (id: string, patch: Partial<DramaCue>) => void;
  onSelectCueInStudio: (id: string, startSec: number) => void;
  onBatchTranslate: () => void;
  onBatchSynthesize: () => void;
  onImportSrtText: (text: string) => void;
  onAddCue: () => void;
}

export const ScriptTableView: React.FC<ScriptTableViewProps> = ({
  cues,
  characters,
  voices = APSARA_VOICES,
  isBatchTranslating,
  isBatchSynthesizing,
  allowKhmerTranslation = true,
  onUpdateCue,
  onSelectCueInStudio,
  onBatchTranslate,
  onBatchSynthesize,
  onImportSrtText,
  onAddCue,
}) => {
  const [search, setSearch] = useState("");
  const [pasteSrtOpen, setPasteSrtOpen] = useState(false);
  const [srtDraft, setSrtDraft] = useState("");

  const filtered = cues.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.chineseText.toLowerCase().includes(q) ||
      c.khmerText.toLowerCase().includes(q) ||
      c.speakerName.toLowerCase().includes(q)
    );
  });

  const handleDownloadSrt = (mode: "khmer" | "bilingual") => {
    const content = exportCuesToSrt(cues, mode);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    void saveDownloadedFile(
      blob,
      mode === "bilingual" ? "drama-bilingual.srt" : "drama-khmer.srt"
    );
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-6 space-y-4">
      {/* Toolbar */}
      <div className="bg-[#121722] border border-white/10 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ស្វែងរកអត្ថបទចិន ឬខ្មែរ..."
              className="w-full pl-9 pr-3 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <button
            type="button"
            onClick={onAddCue}
            className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>បន្ថែមជួរថ្មី</span>
          </button>

          <button
            type="button"
            onClick={() => setPasteSrtOpen((o) => !o)}
            className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>បញ្ចូលអត្ថបទ SRT</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBatchTranslate}
            disabled={isBatchTranslating || cues.length === 0}
            title="បកប្រែឃ្លាភាសាចិនទាំងអស់ជាភាសាខ្មែរ"
            className="px-3.5 py-1.5 rounded bg-white/10 hover:bg-white/15 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isBatchTranslating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Languages className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>បកប្រែចិន→ខ្មែរទាំងអស់</span>
          </button>

          <button
            type="button"
            onClick={onBatchSynthesize}
            disabled={!allowKhmerTranslation || isBatchSynthesizing || cues.length === 0}
            title={
              allowKhmerTranslation
                ? "បង្កើតសំឡេងខ្មែរទាំងអស់"
                : "ផ្ទាំង «អត្ថបទខ្មែរ (អូស/បន្លាយ)» កំពុងបិទ (ហាមបង្កើតសំឡេងរួម)"
            }
            className={`px-3.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              !allowKhmerTranslation
                ? "bg-rose-500/15 border border-rose-500/35 text-rose-200 opacity-75 cursor-not-allowed"
                : "bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950"
            }`}
          >
            {!allowKhmerTranslation ? (
              <Lock className="w-3.5 h-3.5 text-rose-300" />
            ) : isBatchSynthesizing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            <span>
              {!allowKhmerTranslation
                ? "ហាមបង្កើតសំឡេងរួម"
                : "បង្កើតសំឡេងខ្មែរទាំងអស់"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleDownloadSrt("khmer")}
            className="px-3 py-1.5 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>SRT ខ្មែរ</span>
          </button>
        </div>
      </div>

      {/* Optional SRT Paste Box */}
      {pasteSrtOpen && (
        <div className="bg-[#121722] border border-amber-500/40 rounded-lg p-4 space-y-3">
          <p className="text-xs text-slate-300">
            បិទភ្ជាប់ខ្លឹមសារ SRT / VTT ភាសាចិនខាងក្រោម រួចចុច «នាំចូល» ដើម្បីបម្លែងជាជួរអត្ថបទ និងបកប្រែជាខ្មែរ៖
          </p>
          <textarea
            rows={5}
            value={srtDraft}
            onChange={(e) => setSrtDraft(e.target.value)}
            placeholder={"1\n00:00:01,000 --> 00:00:04,500\n你终于回来了。"}
            className="w-full px-3 py-2 rounded bg-[#0B0E14] border border-white/10 font-mono-tabular text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPasteSrtOpen(false)}
              className="px-3 py-1.5 rounded border border-white/10 text-xs text-slate-300 hover:bg-white/5"
            >
              បោះបង់
            </button>
            <button
              type="button"
              onClick={() => {
                if (srtDraft.trim()) {
                  onImportSrtText(srtDraft);
                  setSrtDraft("");
                  setPasteSrtOpen(false);
                }
              }}
              className="px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
            >
              នាំចូល SRT
            </button>
          </div>
        </div>
      )}

      {/* High-Density Script Table */}
      <div className="bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-[#0F141E] text-[11px] font-medium text-slate-400">
                <th className="py-2.5 px-3 w-10">#</th>
                <th className="py-2.5 px-3 w-36">ពេលវេលា</th>
                <th className="py-2.5 px-3 w-40">តួអង្គ & សំឡេង</th>
                <th className="py-2.5 px-3 min-w-[220px]">ភាសាចិនដើម</th>
                <th className="py-2.5 px-3 min-w-[260px]">បកប្រែភាសាខ្មែរ</th>
                <th className="py-2.5 px-3 w-36">អារម្មណ៍</th>
                <th className="py-2.5 px-3 w-28 text-right">ស្ថានភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    មិនមានឃ្លាអត្ថបទត្រូវនឹងការស្វែងរកទេ។
                  </td>
                </tr>
              ) : (
                filtered.map((cue, idx) => {
                  const voice =
                    voices.find((v) => v.id === cue.voiceId) || voices[0];
                  return (
                    <tr
                      key={cue.id}
                      className="hover:bg-white/[0.03] transition-colors align-top"
                    >
                      <td className="py-2.5 px-3 font-mono-tabular text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectCueInStudio(cue.id, cue.startSec)}
                          className="font-mono-tabular text-amber-300 hover:underline flex items-center gap-1"
                        >
                          <Play className="w-3 h-3 shrink-0" />
                          <span>
                            {formatTimecode(cue.startSec)}–{formatTimecode(cue.endSec)}
                          </span>
                        </button>
                        <div className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                          {(cue.endSec - cue.startSec).toFixed(2)}s
                        </div>
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <select
                          value={cue.speakerId}
                          onChange={(e) => {
                            const char = characters.find((c) => c.id === e.target.value);
                            if (char) {
                              onUpdateCue(cue.id, {
                                speakerId: char.id,
                                speakerName: char.name,
                                voiceId: char.defaultVoiceId,
                              });
                            }
                          }}
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                        >
                          {characters.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <div className="text-[11px] text-slate-400">
                          សំឡេង៖ {voice.name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <textarea
                          rows={2}
                          value={cue.chineseText}
                          onChange={(e) =>
                            onUpdateCue(cue.id, { chineseText: e.target.value })
                          }
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-300 resize-none focus:outline-none focus:border-amber-500/60"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <textarea
                          rows={2}
                          value={cue.khmerText}
                          onChange={(e) =>
                            onUpdateCue(cue.id, { khmerText: e.target.value })
                          }
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-white resize-none focus:outline-none focus:border-amber-500/60"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={cue.emotion}
                          onChange={(e) =>
                            onUpdateCue(cue.id, {
                              emotion: e.target.value as DramaCue["emotion"],
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                        >
                          {Object.values(EMOTION_MODES).map((em) => (
                            <option key={em.key} value={em.key}>
                              {em.khmerLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {cue.isSynthesizing ? (
                          <span className="text-amber-300">កំពុងបង្កើត...</span>
                        ) : cue.dubAudioBase64 ? (
                          <span className="text-emerald-400">
                            រួចរាល់ ({cue.dubDurationSec?.toFixed(1)}s)
                          </span>
                        ) : (
                          <span className="text-slate-500">មិនទាន់មាន</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
