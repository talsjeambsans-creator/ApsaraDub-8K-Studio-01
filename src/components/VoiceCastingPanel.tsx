import React, { useMemo, useRef, useState } from "react";
import { Check, Play, RefreshCw, Search, Square, Users } from "lucide-react";
import { APSARA_VOICES, type ApsaraVoice } from "../data/apsaraCatalog";
import type { CharacterProfile, SpeakerAgeGroup } from "../types/drama";
import { fetchJsonSafe } from "../utils/safeFetchJson";

interface VoiceCastingPanelProps {
  characters: CharacterProfile[];
  voices?: ApsaraVoice[];
  onAssignVoiceToCharacter: (characterId: string, voiceId: string) => void;
  onAddCharacter: (
    name: string,
    gender: "female" | "male",
    voiceId: string,
    ageGroup?: SpeakerAgeGroup
  ) => void;
}

type VoiceFilter = "all" | "clone" | "female" | "male" | "youth" | "senior" | "singer";

function formatAgeLabelKhmer(ageGroup?: SpeakerAgeGroup): string {
  if (ageGroup === "child") return "ក្មេង";
  if (ageGroup === "teen") return "យុវវ័យ";
  if (ageGroup === "senior") return "ចាស់";
  return "ពេញវ័យ";
}

export const VoiceCastingPanel: React.FC<VoiceCastingPanelProps> = ({
  characters,
  voices = APSARA_VOICES,
  onAssignVoiceToCharacter,
  onAddCharacter,
}) => {
  const [filter, setFilter] = useState<VoiceFilter>("all");
  const [search, setSearch] = useState("");
  const [activeCharId, setActiveCharId] = useState<string>(characters[0]?.id || "");
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const [newCharName, setNewCharName] = useState("");
  const [newCharGender, setNewCharGender] = useState<"female" | "male">("female");
  const [newCharAgeGroup, setNewCharAgeGroup] = useState<SpeakerAgeGroup>("adult");

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const customCloneCount = useMemo(
    () => voices.filter((v) => v.isCustomClone).length,
    [voices]
  );

  const filteredVoices = useMemo(() => {
    return voices.filter((v) => {
      if (filter === "clone" && !v.isCustomClone) return false;
      if (filter === "female" && v.gender !== "female") return false;
      if (filter === "male" && v.gender !== "male") return false;
      if (filter === "youth" && v.ageGroup !== "child" && v.ageGroup !== "teen")
        return false;
      if (filter === "senior" && v.ageGroup !== "senior") return false;
      if (filter === "singer" && v.ageGroup !== "singer") return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          v.name.toLowerCase().includes(q) ||
          v.khmerRole.toLowerCase().includes(q) ||
          (v.ageLabel || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [voices, filter, search]);

  const handlePreviewVoice = (voice: ApsaraVoice) => {
    if (playingVoiceId === voice.id && audioRef.current) {
      audioRef.current.pause();
      setPlayingVoiceId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(voice.sampleUrl);
    audioRef.current = audio;
    setPlayingVoiceId(voice.id);
    audio.onended = () => setPlayingVoiceId(null);
    audio.onerror = () => setPlayingVoiceId(null);
    void audio.play().catch(() => setPlayingVoiceId(null));
  };

  const handleSyncGithub = async () => {
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const data = await fetchJsonSafe<{ voiceCount?: number }>(
        "/api/apsara/manifest",
        {},
        { fallbackError: "មិនអាចភ្ជាប់ GitHub បានទេ" }
      );
      setSyncMessage(
        `បានភ្ជាប់សំឡេងដើម ${data.voiceCount ?? 0} រូបពី teyvote-cloud/ApsaraVox-Studio`
      );
    } catch (err) {
      setSyncMessage(
        err instanceof Error ? err.message : "មិនអាចភ្ជាប់ GitHub បានទេ"
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const activeChar = characters.find((c) => c.id === activeCharId) || characters[0];

  return (
    <div className="max-w-[1440px] mx-auto px-4 md:px-6 py-6 space-y-6">
      {/* Top Character Roster + GitHub Sync Bar */}
      <div className="bg-[#121722] border border-white/10 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-white">
              បន្ទប់រៀបចំសំឡេងតួអង្គ — ApsaraVox Studio ({voices.length} សំឡេង)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              ជ្រើសរើសតួអង្គក្នុងរឿង រួចចុចជ្រើសសំឡេងអានពី ApsaraVox ឬសំឡេង Clone ផ្ទាល់ខ្លួន។
            </p>
          </div>

          <div className="flex items-center gap-3">
            {syncMessage && (
              <span className="text-xs text-emerald-300">{syncMessage}</span>
            )}
            <button
              type="button"
              onClick={handleSyncGithub}
              disabled={isSyncing}
              className="px-3.5 py-2 rounded border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span>ផ្ទៀងផ្ទាត់សំឡេងពី GitHub</span>
            </button>
          </div>
        </div>

        {/* Drama Characters List */}
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3 pt-4">
          {characters.map((char) => {
            const assignedVoice =
              voices.find((v) => v.id === char.defaultVoiceId) || voices[0];
            const isSelected = char.id === activeChar?.id;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => setActiveCharId(char.id)}
                className={`text-left p-3.5 rounded-lg border transition-colors ${
                  isSelected
                    ? "bg-amber-500/12 border-amber-500/60"
                    : "bg-[#0B0E14] border-white/10 hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-white truncate">
                    {char.name}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {char.gender === "female" ? "ស្រី" : "ប្រុស"} · {formatAgeLabelKhmer(char.ageGroup)}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 truncate">{char.roleLabel}</p>
                <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-xs">
                  <span className="text-slate-400">សំឡេងបច្ចុប្បន្ន</span>
                  <span className="font-medium text-amber-300">{assignedVoice.name}</span>
                </div>
              </button>
            );
          })}

          {/* Add New Character Form */}
          <div className="p-3.5 rounded-lg border border-dashed border-white/15 bg-[#0B0E14]/60 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Users className="w-3.5 h-3.5 text-amber-400" />
              <span>បន្ថែមតួអង្គថ្មី</span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newCharName}
                onChange={(e) => setNewCharName(e.target.value)}
                placeholder="ឈ្មោះតួអង្គ..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#121722] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500/60"
              />
              <select
                value={newCharGender}
                onChange={(e) =>
                  setNewCharGender(e.target.value as "female" | "male")
                }
                className="px-2 py-1.5 rounded bg-[#121722] border border-white/10 text-xs text-slate-200"
              >
                <option value="female">ស្រី</option>
                <option value="male">ប្រុស</option>
              </select>
              <select
                value={newCharAgeGroup}
                onChange={(e) =>
                  setNewCharAgeGroup(e.target.value as SpeakerAgeGroup)
                }
                className="px-2 py-1.5 rounded bg-[#121722] border border-white/10 text-xs text-slate-200"
              >
                <option value="adult">ពេញវ័យ</option>
                <option value="senior">ចាស់</option>
                <option value="teen">យុវវ័យ</option>
                <option value="child">ក្មេង</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!newCharName.trim()) return;
                const voiceMap: Record<string, string> = {
                  "female:child": "20101",
                  "male:child": "20102",
                  "female:teen": "20105",
                  "male:teen": "20106",
                  "female:senior": "30103",
                  "male:senior": "30106",
                  "female:adult": "16994",
                  "male:adult": "16993",
                };
                const fallbackVoice =
                  voiceMap[`${newCharGender}:${newCharAgeGroup}`] ||
                  (newCharGender === "female" ? "16994" : "16993");
                onAddCharacter(
                  newCharName.trim(),
                  newCharGender,
                  fallbackVoice,
                  newCharAgeGroup
                );
                setNewCharName("");
              }}
              className="w-full py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors"
            >
              + បន្ថែមតួអង្គ
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#121722] border border-white/10 rounded-lg">
          {(
            [
              ["all", `ទាំងអស់ (${voices.length})`],
              ...(customCloneCount > 0
                ? ([["clone", `Clone ផ្ទាល់ខ្លួន (${customCloneCount})`]] as Array<[VoiceFilter, string]>)
                : []),
              ["female", "សំឡេងស្រី"],
              ["male", "សំឡេងប្រុស"],
              ["youth", "កុមារ & យុវវ័យ"],
              ["senior", "មនុស្សចាស់ / រាជគ្រូ"],
              ["singer", "ចម្រៀងបុរាណ"],
            ] as Array<[VoiceFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === key
                  ? "bg-amber-500 text-slate-950 font-semibold"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ស្វែងរកឈ្មោះ ឬតួនាទីសំឡេង..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#121722] border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500/60"
          />
        </div>
      </div>

      {/* ApsaraVox Voices Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredVoices.map((voice) => {
          const isAssignedToActive = activeChar?.defaultVoiceId === voice.id;
          const isPlayingThis = playingVoiceId === voice.id;
          return (
            <div
              key={voice.id}
              className={`p-4 rounded-lg border transition-colors flex flex-col justify-between gap-3 ${
                isAssignedToActive
                  ? "bg-amber-500/10 border-amber-500/50"
                  : "bg-[#121722] border-white/10 hover:border-white/20"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">{voice.name}</h3>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                      <span>{voice.gender === "female" ? "សំឡេងស្រី" : "សំឡេងប្រុស"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{voice.ageLabel || voice.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{voice.language}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePreviewVoice(voice)}
                    className={`px-2.5 py-1.5 rounded border text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 ${
                      isPlayingThis
                        ? "bg-amber-500 text-slate-950 border-amber-400"
                        : "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
                    }`}
                  >
                    {isPlayingThis ? (
                      <>
                        <Square className="w-3 h-3" />
                        <span>បញ្ឈប់</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>ស្ដាប់គំរូ</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-xs text-amber-200/90 mt-2.5 font-medium">
                  {voice.khmerRole}
                </p>
                <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {voice.conversationalSample.replace(/<[^>]+>/g, "")}
                </p>
              </div>

              {activeChar && (
                <button
                  type="button"
                  onClick={() => onAssignVoiceToCharacter(activeChar.id, voice.id)}
                  className={`w-full py-2 rounded text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    isAssignedToActive
                      ? "bg-emerald-500/20 border border-emerald-500/40 text-emerald-300"
                      : "bg-white/5 hover:bg-amber-500 hover:text-slate-950 border border-white/10 text-slate-200"
                  }`}
                >
                  {isAssignedToActive && <Check className="w-3.5 h-3.5" />}
                  <span>
                    {isAssignedToActive
                      ? `កំពុងប្រើសម្រាប់ «${activeChar.name}»`
                      : `ជ្រើសឱ្យតួអង្គ «${activeChar.name}»`}
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
