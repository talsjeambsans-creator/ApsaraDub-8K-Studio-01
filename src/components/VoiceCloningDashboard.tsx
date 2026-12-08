import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  Download,
  History,
  Languages,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  Wand2,
} from "lucide-react";
import {
  APSARA_VOICES,
  EMOTION_MODES,
  VOICE_PRESETS,
  type ApsaraVoice,
  type EmotionKey,
  type PresetKey,
} from "../data/apsaraCatalog";
import type { CharacterProfile, SpeakerAgeGroup } from "../types/drama";
import { formatTimecode } from "../utils/audioMedia";
import { saveDownloadedFile } from "../utils/downloadFolder";
import { fetchJsonSafe } from "../utils/safeFetchJson";

interface VoiceCloningDashboardProps {
  customVoices: ApsaraVoice[];
  characters: CharacterProfile[];
  onCustomVoiceCreated: (voice: ApsaraVoice) => void;
  onCustomVoiceDeleted: (id: string) => void;
  onAssignVoiceToCharacter: (characterId: string, voiceId: string) => void;
  onJumpToStudio?: () => void;
}

interface AnalyzedSampleState {
  fileName: string;
  ext: string;
  blob: Blob;
  previewAudioUrl: string;
  durationSec: number;
  waveformPeaks: number[];
  pitchHz: number;
  detectedGender: "female" | "male";
  detectedAgeGroup: SpeakerAgeGroup;
  trimStartSec: number;
  trimEndSec: number;
}

interface GeneratedCloneClip {
  id: string;
  createdAt: string;
  voiceId: string;
  voiceName: string;
  text: string;
  emotion: EmotionKey;
  preset: PresetKey;
  format: "mp3" | "wav";
  durationSec: number;
  engineUsed: string;
  fallbackReason?: string;
  audioUrl: string;
  mimeType: string;
}

const CLONE_HISTORY_STORAGE_KEY = "apsaradub_kiri_voice_clone_history_v1";

const SAMPLE_PROMPTS: Array<{ label: string; text: string }> = [
  {
    label: "រឿងភាគខ្មែរ",
    text: "បងប្រុស... <breath> ខ្ញុំរង់ចាំថ្ងៃនេះយូរមកហើយ ទីបំផុតការពិតក៏ត្រូវបានលាតត្រដាងនៅចំពោះមុខគ្រប់គ្នា។",
  },
  {
    label: "ស្វាគមន៍ផតខាស",
    text: "សួស្តីអ្នកទាំងអស់គ្នា! <laugh> ថ្ងៃនេះយើងនឹងមកសាកល្បងសំឡេង Clone ថ្មីដែលមានទឹកដមធម្មជាតិដូចមនុស្សពិតៗ។",
  },
  {
    label: "English Demo",
    text: "Welcome back to the studio! This voice was cloned automatically in seconds without requiring any API key.",
  },
  {
    label: "中文对白",
    text: "风起的时候，我终于明白，有些承诺就算过了十年，也依然清晰如昨。",
  },
];

function formatAgeLabelKhmer(age?: string): string {
  if (age === "child") return "កុមារ";
  if (age === "teen") return "យុវវ័យ";
  if (age === "senior") return "មនុស្សចាស់";
  if (age === "singer") return "ចម្រៀង";
  return "ពេញវ័យ";
}

function getFileExtension(name: string): string {
  const m = /\.([a-zA-Z0-9]+)$/.exec(name.trim());
  return m ? `.${m[1].toLowerCase()}` : ".wav";
}

export const VoiceCloningDashboard: React.FC<VoiceCloningDashboardProps> = ({
  customVoices,
  characters,
  onCustomVoiceCreated,
  onCustomVoiceDeleted,
  onAssignVoiceToCharacter,
  onJumpToStudio,
}) => {
  const allVoices = useMemo(
    () => [...customVoices, ...APSARA_VOICES],
    [customVoices]
  );

  // Left panel: Create new cloned voice
  const [captureMode, setCaptureMode] = useState<"upload" | "record">("upload");
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [isAnalyzingSample, setIsAnalyzingSample] = useState(false);
  const [isCreatingClone, setIsCreatingClone] = useState(false);
  const [sampleState, setSampleState] = useState<AnalyzedSampleState | null>(null);
  const [isPlayingSample, setIsPlayingSample] = useState(false);
  const [samplePlayTime, setSamplePlayTime] = useState(0);

  const [cloneName, setCloneName] = useState("");
  const [cloneGender, setCloneGender] = useState<"auto" | "female" | "male">("auto");
  const [cloneAgeGroup, setCloneAgeGroup] = useState<"auto" | SpeakerAgeGroup>("auto");
  const [cloneLanguage, setCloneLanguage] = useState<"auto" | "km" | "en" | "zh">("auto");
  const [autoTranscribeRef, setAutoTranscribeRef] = useState(true);
  const [cloneRefText, setCloneRefText] = useState("");

  // Right panel: Voice cloning TTS generator
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(
    () => customVoices[0]?.id || APSARA_VOICES[0].id
  );
  const [ttsText, setTtsText] = useState<string>(SAMPLE_PROMPTS[0].text);
  const [emotion, setEmotion] = useState<EmotionKey>("natural");
  const [preset, setPreset] = useState<PresetKey>("storyteller");
  const [engineMode, setEngineMode] = useState<"auto" | "voxcpm2" | "edge">("auto");
  const [outputFormat, setOutputFormat] = useState<"mp3" | "wav">("mp3");
  const [speedRate, setSpeedRate] = useState<number>(1.0);
  const [pitchSemitones, setPitchSemitones] = useState<number>(0);

  const [isTranslatingText, setIsTranslatingText] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [assignCharId, setAssignCharId] = useState<string>(characters[0]?.id || "");
  const [assignedSuccess, setAssignedSuccess] = useState<string | null>(null);

  // Audio playback & history
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [resultPlayProgress, setResultPlayProgress] = useState(0);
  const [currentClip, setCurrentClip] = useState<GeneratedCloneClip | null>(null);
  const [history, setHistory] = useState<GeneratedCloneClip[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(CLONE_HISTORY_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const selectedVoice = useMemo(
    () => allVoices.find((v) => v.id === selectedVoiceId) || allVoices[0],
    [allVoices, selectedVoiceId]
  );

  // Keep selectedVoiceId valid if custom voices load or get deleted
  useEffect(() => {
    if (!allVoices.some((v) => v.id === selectedVoiceId) && allVoices[0]) {
      setSelectedVoiceId(allVoices[0].id);
    }
  }, [allVoices, selectedVoiceId]);

  useEffect(() => {
    if (!assignCharId && characters[0]?.id) {
      setAssignCharId(characters[0].id);
    }
  }, [assignCharId, characters]);

  // Persist recent history safely inside localStorage budget
  useEffect(() => {
    try {
      const trimmed = history.slice(0, 10);
      window.localStorage.setItem(CLONE_HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage quota overflow
    }
  }, [history]);

  // Clean up object URLs & mic on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (sampleAudioRef.current) sampleAudioRef.current.pause();
      if (playbackAudioRef.current) playbackAudioRef.current.pause();
    };
  }, []);

  const stopAnyPlayback = useCallback(() => {
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      setIsPlayingSample(false);
    }
    if (playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      setPlayingAudioId(null);
    }
  }, []);

  const analyzeBlobForCloning = useCallback(
    async (blob: Blob, fileName: string, ext: string) => {
      setErrorBanner(null);
      setStatusBanner(null);
      setIsAnalyzingSample(true);
      try {
        const res = await fetch(
          `/api/voice-clone/analyze-sample?ext=${encodeURIComponent(ext)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: blob,
          }
        );
        const data = (await res.json()) as {
          durationSec?: number;
          waveformPeaks?: number[];
          pitchHz?: number;
          detectedGender?: "female" | "male";
          detectedAgeGroup?: SpeakerAgeGroup;
          wavBase64?: string;
          error?: string;
        };
        if (!res.ok || data.error) {
          throw new Error(data.error || "មិនអាចវិភាគឯកសារសំឡេងបានទេ។");
        }

        const dur = Math.max(0.5, Number(data.durationSec) || 5);
        const wavUrl = `data:audio/wav;base64,${data.wavBase64 || ""}`;
        setSampleState({
          fileName,
          ext,
          blob,
          previewAudioUrl: wavUrl,
          durationSec: dur,
          waveformPeaks: Array.isArray(data.waveformPeaks) ? data.waveformPeaks : [],
          pitchHz: Number(data.pitchHz) || 175,
          detectedGender: data.detectedGender === "male" ? "male" : "female",
          detectedAgeGroup: data.detectedAgeGroup || "adult",
          trimStartSec: 0,
          trimEndSec: Number(Math.min(dur, 18).toFixed(2)),
        });

        if (!cloneName.trim()) {
          const cleanBase = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
          setCloneName(cleanBase || `សំឡេង Clone #${customVoices.length + 1}`);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "បរាជ័យក្នុងការវិភាគសំឡេងគំរូ។"
        );
      } finally {
        setIsAnalyzingSample(false);
      }
    },
    [cloneName, customVoices.length]
  );

  const handleFilePicked = async (file: File) => {
    stopAnyPlayback();
    const ext = getFileExtension(file.name);
    await analyzeBlobForCloning(file, file.name, ext);
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    stopAnyPlayback();
    setErrorBanner(null);
    setStatusBanner(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const tracks = stream.getTracks();
        tracks.forEach((t) => t.stop());
        micStreamRef.current = null;

        const outType = recorder.mimeType || "audio/webm";
        const recordedBlob = new Blob(recordChunksRef.current, { type: outType });
        const ext = outType.includes("mp4") ? ".mp4" : ".webm";
        const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        void analyzeBlobForCloning(recordedBlob, `ថតសំឡេង ${stamp}${ext}`, ext);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordSec(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((prev) => {
          const next = prev + 1;
          if (next >= 20) {
            if (recordTimerRef.current) {
              window.clearInterval(recordTimerRef.current);
              recordTimerRef.current = null;
            }
            recorder.stop();
            setIsRecording(false);
          }
          return next;
        });
      }, 1000);
    } catch {
      setErrorBanner("មិនអាចបើកមីក្រូហ្វូនបានទេ — សូមអនុញ្ញាតសិទ្ធិ Microphone ឬផ្ទុកឯកសារសំឡេងជំនួស។");
    }
  };

  const handleToggleSamplePlay = () => {
    if (!sampleState) return;
    if (isPlayingSample && sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      setIsPlayingSample(false);
      return;
    }
    stopAnyPlayback();
    const audio = new Audio(sampleState.previewAudioUrl);
    sampleAudioRef.current = audio;
    audio.currentTime = sampleState.trimStartSec;
    setIsPlayingSample(true);
    audio.ontimeupdate = () => {
      setSamplePlayTime(audio.currentTime);
      if (audio.currentTime >= sampleState.trimEndSec) {
        audio.pause();
        setIsPlayingSample(false);
      }
    };
    audio.onended = () => setIsPlayingSample(false);
    audio.onerror = () => setIsPlayingSample(false);
    void audio.play().catch(() => setIsPlayingSample(false));
  };

  const handleCreateClonedVoice = async () => {
    if (!sampleState) return;
    setErrorBanner(null);
    setStatusBanner(null);
    setIsCreatingClone(true);
    try {
      const qs = new URLSearchParams({
        ext: sampleState.ext,
        name: cloneName.trim() || `សំឡេង Clone #${customVoices.length + 1}`,
        gender: cloneGender,
        ageGroup: cloneAgeGroup,
        language: cloneLanguage,
        refText: cloneRefText.trim(),
        trimStartSec: sampleState.trimStartSec.toFixed(2),
        trimEndSec: sampleState.trimEndSec.toFixed(2),
        autoTranscribe: String(autoTranscribeRef),
      });

      const res = await fetch(`/api/voice-clone/create?${qs.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: sampleState.blob,
      });
      const data = (await res.json()) as { voice?: ApsaraVoice; error?: string };
      if (!res.ok || !data.voice) {
        throw new Error(data.error || "មិនអាចបង្កើតសំឡេង Clone បានទេ។");
      }

      onCustomVoiceCreated(data.voice);
      setSelectedVoiceId(data.voice.id);
      setStatusBanner(
        `បាន Clone និងរក្សាទុកសំឡេង «${data.voice.name}» រួចរាល់ (${
          data.voice.refText ? "បំពេញអត្ថបទគំរូស្វ័យប្រវត្តិ" : "Pure Voice Clone"
        })!`
      );
      setSampleState(null);
      setCloneName("");
      setCloneRefText("");
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "បរាជ័យក្នុងការបង្កើតសំឡេង Clone។"
      );
    } finally {
      setIsCreatingClone(false);
    }
  };

  const handleDeleteCustomVoice = async (voice: ApsaraVoice) => {
    setErrorBanner(null);
    try {
      await fetchJsonSafe<{ deleted: boolean }>(
        `/api/voice-clone/${encodeURIComponent(voice.id)}`,
        { method: "DELETE" },
        { fallbackError: "មិនអាចលុបសំឡេង Clone បានទេ។" }
      );
      onCustomVoiceDeleted(voice.id);
      setStatusBanner(`បានលុបសំឡេង «${voice.name}» ពីបណ្ណាល័យ។`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "បរាជ័យក្នុងការលុបសំឡេង។");
    }
  };

  const handleAutoTranslateToKhmer = async () => {
    if (!ttsText.trim()) return;
    setIsTranslatingText(true);
    setErrorBanner(null);
    try {
      const data = await fetchJsonSafe<{
        translations?: Array<{ id: string; translatedText: string }>;
      }>(
        "/api/stt/translate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lines: [{ id: "tts_1", text: ttsText }],
            sourceLang: "auto",
            targetLang: "km",
          }),
        },
        { fallbackError: "មិនអាចបកប្រែអត្ថបទបានទេ។" }
      );
      const translated = data.translations?.[0]?.translatedText?.trim();
      if (translated) {
        setTtsText(translated);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "បកប្រែអត្ថបទបរាជ័យ។");
    } finally {
      setIsTranslatingText(false);
    }
  };

  const playClipAudio = useCallback(
    (clipId: string, audioUrl: string) => {
      if (playingAudioId === clipId && playbackAudioRef.current) {
        playbackAudioRef.current.pause();
        setPlayingAudioId(null);
        return;
      }
      stopAnyPlayback();
      const audio = new Audio(audioUrl);
      playbackAudioRef.current = audio;
      setPlayingAudioId(clipId);
      setResultPlayProgress(0);
      audio.ontimeupdate = () => {
        if (audio.duration > 0) {
          setResultPlayProgress(audio.currentTime / audio.duration);
        }
      };
      audio.onended = () => {
        setPlayingAudioId(null);
        setResultPlayProgress(0);
      };
      audio.onerror = () => {
        setPlayingAudioId(null);
        setResultPlayProgress(0);
      };
      void audio.play().catch(() => setPlayingAudioId(null));
    },
    [playingAudioId, stopAnyPlayback]
  );

  const handleGenerateSpeech = async () => {
    if (!ttsText.trim() || !selectedVoice) return;
    stopAnyPlayback();
    setIsGenerating(true);
    setErrorBanner(null);
    setStatusBanner(null);

    try {
      const presetCfg = VOICE_PRESETS[preset] || VOICE_PRESETS.storyteller;
      const data = await fetchJsonSafe<{
        audioBase64: string;
        mimeType?: string;
        format?: "mp3" | "wav";
        durationSec?: number;
        engineUsed?: string;
        voiceName?: string;
        fallbackReason?: string;
      }>(
        "/api/voice-clone/generate",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            voiceId: selectedVoice.isCustomClone ? selectedVoice.id : "",
            voiceName: selectedVoice.name,
            sampleUrl: selectedVoice.sampleUrl,
            refText: selectedVoice.refText,
            gender: selectedVoice.gender,
            ageGroup: selectedVoice.ageGroup,
            ageYears: selectedVoice.ageYears,
            text: ttsText.trim(),
            emotion,
            breathLevel: "natural",
            preset,
            style: presetCfg.style,
            persona: selectedVoice.conversationalPersona,
            engine: engineMode,
            speedRate,
            pitchSemitones,
            outputFormat,
          }),
        },
        { fallbackError: "មិនអាចបង្កើតសំឡេង Clone បានទេ។" }
      );

      const mimeType = data.mimeType || (outputFormat === "mp3" ? "audio/mpeg" : "audio/wav");
      const audioUrl = `data:${mimeType};base64,${data.audioBase64}`;
      const newClip: GeneratedCloneClip = {
        id: `clip_${Date.now()}`,
        createdAt: new Date().toISOString(),
        voiceId: selectedVoice.id,
        voiceName: data.voiceName || selectedVoice.name,
        text: ttsText.trim(),
        emotion,
        preset,
        format: data.format || outputFormat,
        durationSec: Number(data.durationSec) || 2.0,
        engineUsed: data.engineUsed || "apsaravox-voxcpm2",
        fallbackReason: data.fallbackReason,
        audioUrl,
        mimeType,
      };

      setCurrentClip(newClip);
      setHistory((prev) => [newClip, ...prev].slice(0, 12));
      playClipAudio(newClip.id, newClip.audioUrl);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "បង្កើតសំឡេង Clone បរាជ័យ។"
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadClip = (clip: GeneratedCloneClip) => {
    const safeName = clip.voiceName.replace(/[^a-zA-Z0-9\u1780-\u17FF_-]+/g, "_");
    void saveDownloadedFile(
      clip.audioUrl,
      `kiriclone-${safeName}-${clip.id.slice(-5)}.${clip.format}`
    );
  };

  const handleAssignToStudioChar = (voiceId: string, charId: string) => {
    if (!charId) return;
    onAssignVoiceToCharacter(charId, voiceId);
    const charName = characters.find((c) => c.id === charId)?.name || "តួអង្គ";
    const vName = allVoices.find((v) => v.id === voiceId)?.name || "សំឡេង";
    setAssignedSuccess(`បានភ្ជាប់សំឡេង «${vName}» ទៅតួអង្គ «${charName}» រួចរាល់!`);
    window.setTimeout(() => setAssignedSuccess(null), 3500);
  };

  const trimmedWindowSec = sampleState
    ? Math.max(0, sampleState.trimEndSec - sampleState.trimStartSec)
    : 0;

  return (
    <div className="max-w-[1480px] w-full mx-auto px-4 md:px-6 py-5 space-y-4">
      {/* Top Studio Header Bar */}
      <div className="bg-[#121722] border border-white/10 rounded-lg px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <AudioLines className="w-5 h-5 text-amber-400 shrink-0" />
            <h1 className="text-base sm:text-lg font-semibold text-white truncate">
              Voice Cloning Studio — ស្ទូឌីយោ Clone សំឡេងស្វ័យប្រវត្តិ (គ្មាន API Key)
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            ផ្ទុក ឬថតសំឡេងខ្លី ៥–១៥ វិនាទី ដើម្បី Clone ទឹកដមសំឡេងពិត ហើយបំប្លែងអត្ថបទខ្មែរ អង់គ្លេស និងចិន ទៅជា MP3 / WAV ដោយស្វ័យប្រវត្តិ។
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right font-mono-tabular">
            <div className="text-[11px] text-slate-400">សំឡេងក្នុងបណ្ណាល័យ</div>
            <div className="text-xs font-semibold text-amber-300">
              {customVoices.length} Clone ផ្ទាល់ខ្លួន · {APSARA_VOICES.length} ApsaraVox
            </div>
          </div>
          {onJumpToStudio && (
            <button
              type="button"
              onClick={onJumpToStudio}
              className="px-3.5 py-2 rounded-md border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-3.5 h-3.5 text-amber-400" />
              <span>ទៅ Studio កាត់តរឿង</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Notices */}
      {errorBanner && (
        <div className="bg-rose-950/50 border border-rose-500/40 rounded-lg px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-300 hover:text-white shrink-0"
          >
            បិទ
          </button>
        </div>
      )}
      {(statusBanner || assignedSuccess) && (
        <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-lg px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{assignedSuccess || statusBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setStatusBanner(null);
              setAssignedSuccess(null);
            }}
            className="text-emerald-300 hover:text-white shrink-0"
          >
            បិទ
          </button>
        </div>
      )}

      {/* Main 2-Column SaaS Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-4 items-start">
        {/* LEFT COLUMN: Clone Creator & Custom Voices Library */}
        <div className="space-y-4">
          {/* 1. Create New Cloned Voice */}
          <div className="bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 bg-[#0F141E] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-400 shrink-0" />
                <h2 className="text-sm font-semibold text-white">
                  បង្កើតសំឡេង Clone ថ្មី
                </h2>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0B0E14] border border-white/10">
                <button
                  type="button"
                  onClick={() => setCaptureMode("upload")}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    captureMode === "upload"
                      ? "bg-amber-500 text-slate-950 font-semibold"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  ផ្ទុកឯកសារ
                </button>
                <button
                  type="button"
                  onClick={() => setCaptureMode("record")}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    captureMode === "record"
                      ? "bg-rose-500 text-white font-semibold"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  ថតមីក្រូហ្វូន
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3.5">
              {/* Upload / Record Zone */}
              {captureMode === "upload" ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0];
                    if (dropped) void handleFilePicked(dropped);
                  }}
                  className="border border-dashed border-white/20 hover:border-amber-400/60 bg-[#0B0E14] rounded-lg p-4 text-center transition-colors"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,video/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFilePicked(f);
                      e.target.value = "";
                    }}
                  />
                  {isAnalyzingSample ? (
                    <div className="flex flex-col items-center gap-2 py-2">
                      <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                      <span className="text-xs text-slate-300">
                        កំពុងសម្អាតសំឡេង & វិភាគរលកសំឡេង...
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Upload className="w-6 h-6 text-amber-400 mx-auto" />
                      <div className="text-xs font-medium text-slate-200">
                        ទម្លាក់ ឬជ្រើសឯកសារសំឡេងគំរូ (MP3, WAV, M4A, MP4, WebM)
                      </div>
                      <p className="text-[11px] text-slate-400">
                        ណែនាំ ៥–១៥ វិនាទី សំឡេងនិយាយច្បាស់ គ្មានភ្លេងរំខាន
                      </p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-xs font-medium text-white whitespace-nowrap shrink-0"
                      >
                        ជ្រើសរើសឯកសារ
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="border border-white/10 bg-[#0B0E14] rounded-lg p-4 text-center space-y-2.5">
                  <div className="flex items-center justify-center gap-2 font-mono-tabular text-sm text-white">
                    {isRecording && (
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                    )}
                    <span>
                      {isRecording
                        ? `កំពុងថតសំឡេង... ${recordSec}s / 20s`
                        : "ត្រៀមថតសំឡេងគំរូ ៥–១៥ វិនាទី"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    អានប្រយោគធម្មតាមួយឃ្លាច្បាស់ៗនៅជិតមីក្រូហ្វូន។
                  </p>
                  <button
                    type="button"
                    disabled={isAnalyzingSample}
                    onClick={() => void handleToggleRecording()}
                    className={`px-4 py-2 rounded-md text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      isRecording
                        ? "bg-rose-500 hover:bg-rose-400 text-white"
                        : "bg-amber-500 hover:bg-amber-400 text-slate-950"
                    }`}
                  >
                    {isRecording ? (
                      <>
                        <Square className="w-3.5 h-3.5" />
                        <span>បញ្ឈប់ការថត</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        <span>ចាប់ផ្តើមថតសំឡេង</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Waveform & Trimmer Preview when sample loaded */}
              {sampleState && (
                <div className="bg-[#0B0E14] border border-amber-500/30 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-200 truncate">
                      {sampleState.fileName}
                    </span>
                    <span className="font-mono-tabular text-amber-300 shrink-0">
                      {sampleState.pitchHz}Hz ·{" "}
                      {sampleState.detectedGender === "female" ? "ស្រី" : "ប្រុស"}
                    </span>
                  </div>

                  {/* Interactive Waveform Bar Graph */}
                  <div className="relative h-14 bg-[#121722] rounded border border-white/10 px-1.5 flex items-center gap-[2px] overflow-hidden">
                    {sampleState.waveformPeaks.map((pk, idx) => {
                      const pct = idx / Math.max(1, sampleState.waveformPeaks.length);
                      const t = pct * sampleState.durationSec;
                      const inRange =
                        t >= sampleState.trimStartSec && t <= sampleState.trimEndSec;
                      const isPlayed = isPlayingSample && t <= samplePlayTime;
                      return (
                        <div
                          key={idx}
                          className={`flex-1 rounded-sm transition-colors ${
                            isPlayed
                              ? "bg-emerald-400"
                              : inRange
                              ? "bg-amber-400/90"
                              : "bg-slate-700/60"
                          }`}
                          style={{ height: `${Math.max(10, Math.round(pk * 92))}%` }}
                        />
                      );
                    })}
                  </div>

                  {/* Trim Start/End Controls */}
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <div className="flex items-center justify-between text-slate-400 mb-0.5">
                        <span className="flex items-center gap-1">
                          <Scissors className="w-3 h-3" /> ចាប់ផ្តើម
                        </span>
                        <span className="font-mono-tabular text-slate-200">
                          {sampleState.trimStartSec.toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, sampleState.trimEndSec - 1)}
                        step={0.1}
                        value={sampleState.trimStartSec}
                        onChange={(e) =>
                          setSampleState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  trimStartSec: Math.min(
                                    prev.trimEndSec - 1,
                                    Number(e.target.value)
                                  ),
                                }
                              : null
                          )
                        }
                        className="w-full accent-amber-500"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-slate-400 mb-0.5">
                        <span>បញ្ចប់ (អតិបរមា 20s)</span>
                        <span className="font-mono-tabular text-slate-200">
                          {sampleState.trimEndSec.toFixed(1)}s
                        </span>
                      </div>
                      <input
                        type="range"
                        min={Math.min(sampleState.durationSec, sampleState.trimStartSec + 1)}
                        max={sampleState.durationSec}
                        step={0.1}
                        value={sampleState.trimEndSec}
                        onChange={(e) => {
                          const nextEnd = Number(e.target.value);
                          setSampleState((prev) => {
                            if (!prev) return null;
                            const nextStart =
                              nextEnd - prev.trimStartSec > 20
                                ? Math.max(0, nextEnd - 20)
                                : prev.trimStartSec;
                            return {
                              ...prev,
                              trimStartSec: Number(nextStart.toFixed(2)),
                              trimEndSec: Number(nextEnd.toFixed(2)),
                            };
                          });
                        }}
                        className="w-full accent-amber-500"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={handleToggleSamplePlay}
                      className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-xs text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {isPlayingSample ? (
                        <>
                          <Pause className="w-3 h-3" />
                          <span>ផ្អាក</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" />
                          <span>ស្ដាប់ផ្នែកកាត់</span>
                        </>
                      )}
                    </button>
                    <span className="text-[11px] font-mono-tabular text-slate-300">
                      ប្រវែងជ្រើស៖ {trimmedWindowSec.toFixed(1)}s
                    </span>
                  </div>
                </div>
              )}

              {/* Voice Metadata Fields */}
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    ឈ្មោះសំឡេង Clone
                  </label>
                  <input
                    type="text"
                    value={cloneName}
                    onChange={(e) => setCloneName(e.target.value)}
                    placeholder="ឧ. សំឡេងខ្ញុំ ឬ ព្រះនាង សុជាតា..."
                    className="w-full px-3 py-1.5 rounded bg-[#0B0E14] border border-white/10 focus:border-amber-500/60 focus:outline-none text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">ភេទ</label>
                    <select
                      value={cloneGender}
                      onChange={(e) =>
                        setCloneGender(e.target.value as "auto" | "female" | "male")
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                    >
                      <option value="auto">ស្វ័យប្រវត្តិ</option>
                      <option value="female">ស្រី</option>
                      <option value="male">ប្រុស</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">វ័យ</label>
                    <select
                      value={cloneAgeGroup}
                      onChange={(e) =>
                        setCloneAgeGroup(e.target.value as "auto" | SpeakerAgeGroup)
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                    >
                      <option value="auto">ស្វ័យប្រវត្តិ</option>
                      <option value="child">កុមារ</option>
                      <option value="teen">យុវវ័យ</option>
                      <option value="adult">ពេញវ័យ</option>
                      <option value="senior">មនុស្សចាស់</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      ភាសាដើម
                    </label>
                    <select
                      value={cloneLanguage}
                      onChange={(e) =>
                        setCloneLanguage(
                          e.target.value as "auto" | "km" | "en" | "zh"
                        )
                      }
                      className="w-full px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                    >
                      <option value="auto">Auto</option>
                      <option value="km">ខ្មែរ</option>
                      <option value="en">អង់គ្លេស</option>
                      <option value="zh">ចិន</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] text-slate-400">
                      អត្ថបទក្នុងសំឡេងគំរូ (ជំនួយភាពដូច 100%)
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoTranscribeRef}
                        onChange={(e) => setAutoTranscribeRef(e.target.checked)}
                        className="accent-amber-500 rounded"
                      />
                      <span>Whisper AI ស្វ័យប្រវត្តិ</span>
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    value={cloneRefText}
                    onChange={(e) => setCloneRefText(e.target.value)}
                    placeholder={
                      autoTranscribeRef
                        ? "ទុកទទេដើម្បីឱ្យ Whisper AI ស្រង់អត្ថបទដោយស្វ័យប្រវត្តិ (ឬវាយបញ្ចូលដោយដៃ)..."
                        : "វាយអត្ថបទដែលបាននិយាយក្នុងសំឡេងគំរូ..."
                    }
                    className="w-full px-3 py-1.5 rounded bg-[#0B0E14] border border-white/10 focus:border-amber-500/60 focus:outline-none text-xs text-slate-200 resize-none"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={!sampleState || isCreatingClone || isAnalyzingSample}
                onClick={() => void handleCreateClonedVoice()}
                className="w-full py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                {isCreatingClone ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>កំពុង Clone សំឡេងដោយស្វ័យប្រវត្តិ...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>បង្កើត & រក្សាទុកសំឡេង Clone</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 2. Saved Custom Cloned Voices Library */}
          <div className="bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 bg-[#0F141E] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                សំឡេង Clone របស់អ្នក ({customVoices.length})
              </h2>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                ប្រើបានគ្រប់ពេល
              </span>
            </div>

            <div className="p-3 space-y-2 max-h-[360px] overflow-y-auto">
              {customVoices.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 leading-relaxed">
                  មិនទាន់មានសំឡេង Clone ផ្ទាល់ខ្លួនទេ។ ផ្ទុក ឬថតសំឡេងខាងលើដើម្បីបង្កើតដំបូង!
                </div>
              ) : (
                customVoices.map((voice) => {
                  const isSelected = voice.id === selectedVoiceId;
                  const samplePlayId = `sample_${voice.id}`;
                  const isPlayingThis = playingAudioId === samplePlayId;
                  return (
                    <div
                      key={voice.id}
                      className={`p-3 rounded-lg border transition-colors space-y-2 ${
                        isSelected
                          ? "bg-amber-500/10 border-amber-500/50"
                          : "bg-[#0B0E14] border-white/10 hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {voice.name}
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                            {voice.gender === "female" ? "ស្រី" : "ប្រុស"} ·{" "}
                            {formatAgeLabelKhmer(voice.ageGroup)} ·{" "}
                            {(voice.durationSec || 5).toFixed(1)}s
                            {voice.pitchHz ? ` · ${voice.pitchHz}Hz` : ""}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => playClipAudio(samplePlayId, voice.sampleUrl)}
                            className="w-7 h-7 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 flex items-center justify-center"
                            title="ស្ដាប់សំឡេងដើម"
                          >
                            {isPlayingThis ? (
                              <Square className="w-3 h-3 text-amber-400" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCustomVoice(voice)}
                            className="w-7 h-7 rounded bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-400 hover:text-rose-300 flex items-center justify-center"
                            title="លុបសំឡេង"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {voice.refText && (
                        <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                          “{voice.refText}”
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedVoiceId(voice.id)}
                          className={`flex-1 py-1.5 rounded text-[11px] font-medium whitespace-nowrap ${
                            isSelected
                              ? "bg-amber-500 text-slate-950 font-semibold"
                              : "bg-white/10 hover:bg-white/15 text-white"
                          }`}
                        >
                          {isSelected ? "កំពុងប្រើនិយាយ" : "ប្រើសំឡេងនេះ"}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Speech Generator + Audio Result Player + History */}
        <div className="space-y-4 min-w-0">
          {/* Active Voice & Text Synthesis Workbench */}
          <div className="bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
            {/* Active Voice Header Strip */}
            <div className="px-4 py-3 border-b border-white/10 bg-[#0F141E] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
                <label htmlFor="clone-voice-select" className="text-xs text-slate-400 shrink-0">
                  សំឡេងគោលដៅ៖
                </label>
                <select
                  id="clone-voice-select"
                  value={selectedVoice?.id || ""}
                  onChange={(e) => setSelectedVoiceId(e.target.value)}
                  className="max-w-xs w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs font-medium text-white"
                >
                  {customVoices.length > 0 && (
                    <optgroup label="សំឡេង Clone ផ្ទាល់ខ្លួនរបស់អ្នក">
                      {customVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          ★ {v.name} ({v.gender === "female" ? "ស្រី" : "ប្រុស"} · Clone)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label={`បណ្ណាល័យ ApsaraVox (${APSARA_VOICES.length})`}>
                    {APSARA_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.gender === "female" ? "ស្រី" : "ប្រុស"} ·{" "}
                        {v.ageLabel || v.category})
                      </option>
                    ))}
                  </optgroup>
                </select>
                {selectedVoice && (
                  <button
                    type="button"
                    onClick={() =>
                      playClipAudio(`ref_${selectedVoice.id}`, selectedVoice.sampleUrl)
                    }
                    className="px-2.5 py-1.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {playingAudioId === `ref_${selectedVoice.id}` ? (
                      <>
                        <Square className="w-3 h-3 text-amber-400" />
                        <span>បញ្ឈប់គំរូ</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 text-amber-400" />
                        <span>ស្ដាប់គំរូ</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Assign to Studio Character */}
              {characters.length > 0 && selectedVoice && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <select
                    value={assignCharId}
                    onChange={(e) => setAssignCharId(e.target.value)}
                    className="px-2 py-1.5 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-200"
                  >
                    {characters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        តួអង្គ៖ {ch.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      handleAssignToStudioChar(selectedVoice.id, assignCharId)
                    }
                    className="px-2.5 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-medium text-emerald-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>ភ្ជាប់ទៅ Studio</span>
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 space-y-4">
              {/* Sample Scripts + Expressive Tags Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">អត្ថបទគំរូ៖</span>
                  {SAMPLE_PROMPTS.map((sp) => (
                    <button
                      key={sp.label}
                      type="button"
                      onClick={() => setTtsText(sp.text)}
                      className="px-2.5 py-1 rounded bg-[#0B0E14] hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 whitespace-nowrap shrink-0"
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isTranslatingText || !ttsText.trim()}
                    onClick={() => void handleAutoTranslateToKhmer()}
                    className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-50 text-[11px] text-amber-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {isTranslatingText ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3 h-3" />
                    )}
                    <span>បកប្រែ → ខ្មែរ</span>
                  </button>
                  {(["<breath>", "<laugh>", "<sigh>"] as const).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setTtsText((prev) => `${prev.trim()} ${tag} `)}
                      className="px-2 py-1 rounded bg-[#0B0E14] hover:bg-white/10 border border-white/10 text-[11px] font-mono-tabular text-slate-300 whitespace-nowrap shrink-0"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Script Textarea */}
              <div className="relative">
                <textarea
                  rows={5}
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  placeholder="បញ្ចូលអត្ថបទភាសាខ្មែរ អង់គ្លេស ឬចិន ដែលអ្នកចង់ឱ្យសំឡេង Clone អាន..."
                  className="w-full p-3.5 rounded-lg bg-[#0B0E14] border border-white/10 focus:border-amber-500/60 focus:outline-none text-sm text-white leading-relaxed resize-y"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-1.5">
                  <span>
                    គាំទ្រការអានឆ្លងភាសា (ខ្មែរ · English · 中文) ជាមួយទឹកដមដង្ហើមធម្មជាតិ
                  </span>
                  <span className="font-mono-tabular">{ttsText.length} តួអក្សរ</span>
                </div>
              </div>

              {/* Controls Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    អារម្មណ៍សំឡេង
                  </label>
                  <select
                    value={emotion}
                    onChange={(e) => setEmotion(e.target.value as EmotionKey)}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                  >
                    {Object.values(EMOTION_MODES).map((em) => (
                      <option key={em.key} value={em.key}>
                        {em.khmerLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    ស្ទីលអាន (Preset)
                  </label>
                  <select
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as PresetKey)}
                    className="w-full px-2.5 py-2 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                  >
                    {Object.values(VOICE_PRESETS).map((pr) => (
                      <option key={pr.key} value={pr.key}>
                        {pr.khmerLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    ម៉ាស៊ីន Clone
                  </label>
                  <select
                    value={engineMode}
                    onChange={(e) =>
                      setEngineMode(e.target.value as "auto" | "voxcpm2" | "edge")
                    }
                    className="w-full px-2.5 py-2 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                  >
                    <option value="auto">ស្វ័យប្រវត្តិ (VoxCPM2 + Smart)</option>
                    <option value="voxcpm2">VoxCPM2 Clone 48kHz សុទ្ធ</option>
                    <option value="edge">Neural Pitch-Matched (លឿន)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    ទម្រង់ទាញយក
                  </label>
                  <select
                    value={outputFormat}
                    onChange={(e) =>
                      setOutputFormat(e.target.value as "mp3" | "wav")
                    }
                    className="w-full px-2.5 py-2 rounded bg-[#0B0E14] border border-white/10 text-xs text-slate-100"
                  >
                    <option value="mp3">MP3 (192kbps · តូចស្អាត)</option>
                    <option value="wav">WAV (48kHz PCM · Studio)</option>
                  </select>
                </div>
              </div>

              {/* Speed & Pitch Fine-Tuning + Generate CTA */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-5 flex-1 min-w-[260px]">
                  <div className="w-40">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                      <span>ល្បឿននិយាយ</span>
                      <span className="font-mono-tabular text-slate-200">
                        {speedRate.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={speedRate}
                      onChange={(e) => setSpeedRate(Number(e.target.value))}
                      className="w-full accent-amber-500"
                    />
                  </div>

                  <div className="w-40">
                    <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                      <span>កម្រិត Pitch</span>
                      <span className="font-mono-tabular text-slate-200">
                        {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} st
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      step={0.5}
                      value={pitchSemitones}
                      onChange={(e) => setPitchSemitones(Number(e.target.value))}
                      className="w-full accent-amber-500"
                    />
                  </div>

                  {(speedRate !== 1 || pitchSemitones !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSpeedRate(1);
                        setPitchSemitones(0);
                      }}
                      className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>កំណត់ដើម</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isGenerating || !ttsText.trim() || !selectedVoice}
                  onClick={() => void handleGenerateSpeech()}
                  className="px-6 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>កំពុងបង្កើតសំឡេង Clone...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" />
                      <span>បង្កើតសំឡេង Clone</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Generated Result Player */}
          {currentClip && (
            <div className="bg-[#121722] border border-emerald-500/40 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-emerald-300">
                    លទ្ធផលសំឡេង Clone — {currentClip.voiceName}
                  </div>
                  <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                    ប្រវែង {currentClip.durationSec.toFixed(2)}s · ទម្រង់{" "}
                    {currentClip.format.toUpperCase()} · ម៉ាស៊ីន{" "}
                    {currentClip.engineUsed.includes("voxcpm2")
                      ? "VoxCPM2 Zero-Shot Clone"
                      : "Neural Pitch-Matched"}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => playClipAudio(currentClip.id, currentClip.audioUrl)}
                    className="px-3.5 py-2 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {playingAudioId === currentClip.id ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>ផ្អាក</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>ចាក់ស្ដាប់</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadClip(currentClip)}
                    className="px-3.5 py-2 rounded-md bg-white/10 hover:bg-white/15 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                    <span>ទាញយក .{currentClip.format.toUpperCase()}</span>
                  </button>
                </div>
              </div>

              {/* Clean Progress Bar */}
              <div className="h-2 bg-[#0B0E14] rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-emerald-400 transition-all duration-100"
                  style={{
                    width: `${
                      playingAudioId === currentClip.id
                        ? Math.min(100, Math.round(resultPlayProgress * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>

              {currentClip.fallbackReason && (
                <p className="text-[11px] text-amber-300/90">
                  សម្គាល់៖ ZeroGPU VoxCPM2 កំពុងជាប់រវល់បណ្តោះអាសន្ន ({currentClip.fallbackReason}) ដូច្នេះប្រព័ន្ធបានប្តូរទៅ Neural Pitch-Matched ស្វ័យប្រវត្តិ។
                </p>
              )}
            </div>
          )}

          {/* Generation History */}
          <div className="bg-[#121722] border border-white/10 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 bg-[#0F141E] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-400" />
                <h3 className="text-sm font-semibold text-white">
                  ប្រវត្តិសំឡេងដែលបានបង្កើត ({history.length})
                </h3>
              </div>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopAnyPlayback();
                    setHistory([]);
                  }}
                  className="text-[11px] text-slate-400 hover:text-rose-300"
                >
                  សម្អាតទាំងអស់
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                សំឡេងដែលអ្នកបង្កើតនឹងបង្ហាញនៅទីនេះ ដើម្បីងាយស្រួលស្ដាប់ និងទាញយកឡើងវិញ។
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {history.map((item) => {
                  const isPlayingItem = playingAudioId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold text-amber-300">
                            {item.voiceName}
                          </span>
                          <span className="text-slate-500" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono-tabular text-[11px] text-slate-400">
                            {formatTimecode(item.durationSec)} ·{" "}
                            {item.format.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 truncate mt-0.5">
                          {item.text}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => playClipAudio(item.id, item.audioUrl)}
                          className="px-2.5 py-1.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap"
                        >
                          {isPlayingItem ? (
                            <>
                              <Square className="w-3 h-3 text-emerald-400" />
                              <span>បញ្ឈប់</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" />
                              <span>ស្ដាប់</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadClip(item)}
                          className="px-2.5 py-1.5 rounded bg-white/5 hover:bg-white/15 border border-white/10 text-xs text-slate-200 flex items-center gap-1 whitespace-nowrap"
                          title="ទាញយក"
                        >
                          <Download className="w-3 h-3 text-amber-400" />
                          <span>.{item.format}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setHistory((prev) => prev.filter((x) => x.id !== item.id))
                          }
                          className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                          title="លុបចេញ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
