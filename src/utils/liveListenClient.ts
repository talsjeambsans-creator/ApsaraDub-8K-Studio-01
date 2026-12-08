import type { DramaGenre, ListenModelProfile } from "../types/drama";

export type LiveServerEvent =
  | {
      type: "ready";
      profile: ListenModelProfile;
      resolvedModel: string;
      routeLabel: string;
    }
  | {
      type: "interim";
      text: string;
    }
  | {
      type: "transcript";
      text: string;
      translatedText?: string;
    }
  | {
      type: "output_transcript";
      text: string;
    }
  | {
      type: "cue_final";
      originalText: string;
      khmerText: string;
      speakerGender?: "female" | "male";
      emotion?: string;
      durationSec?: number;
      resolvedModel?: string;
    }
  | {
      type: "interaction_status";
      status: "IN_PROGRESS" | "IDLE";
    }
  | {
      type: "audio";
      data: string;
    }
  | {
      type: "interrupted";
    }
  | {
      type: "error";
      message: string;
    };

function downsampleFloat32(
  input: Float32Array,
  fromSampleRate: number,
  toSampleRate: number
): Float32Array {
  if (fromSampleRate === toSampleRate || fromSampleRate <= 0) {
    return input;
  }
  const ratio = fromSampleRate / toSampleRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function float32ToPcm16Base64(floatSamples: Float32Array): string {
  const int16 = new Int16Array(floatSamples.length);
  for (let i = 0; i < floatSamples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(new ArrayBuffer(byteLen));
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const float32 = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    const s = view.getInt16(i * 2, true);
    float32[i] = s / 0x8000;
  }
  return float32;
}

export interface LiveListenSessionHandle {
  stop: () => void;
  setMonitorAudio: (enabled: boolean) => void;
  setAllowTranslation: (enabled: boolean) => void;
  flushUtterance: () => void;
}

export async function startLiveListenSession(params: {
  profile: ListenModelProfile;
  dramaGenre: DramaGenre;
  monitorAudio: boolean;
  allowTranslation?: boolean;
  onEvent: (event: LiveServerEvent) => void;
  onClose?: () => void;
}): Promise<LiveListenSessionHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("កម្មវិធីរុករកមិនគាំទ្រការប្រើមីក្រូហ្វូន (getUserMedia) ទេ។");
  }

  let monitorEnabled = params.monitorAudio;
  let closed = false;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  const inputAudioCtx = new AudioContext({ sampleRate: 16000 });
  const outputAudioCtx = new AudioContext({ sampleRate: 24000 });
  await inputAudioCtx.resume().catch(() => undefined);
  await outputAudioCtx.resume().catch(() => undefined);

  let nextStartTime = 0;
  const activeSources = new Set<AudioBufferSourceNode>();

  const clearPlaybackQueue = () => {
    for (const src of activeSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    activeSources.clear();
    nextStartTime = outputAudioCtx.currentTime;
  };

  const playPcm24kChunk = (base64Pcm: string) => {
    if (!monitorEnabled || closed) return;
    const samples = pcm16Base64ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const audioBuffer = outputAudioCtx.createBuffer(1, samples.length, 24000);
    audioBuffer.copyToChannel(samples, 0);

    const source = outputAudioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outputAudioCtx.destination);

    const now = outputAudioCtx.currentTime;
    const startAt = Math.max(now + 0.02, nextStartTime);
    source.start(startAt);
    nextStartTime = startAt + audioBuffer.duration;
    activeSources.add(source);
    source.onended = () => {
      activeSources.delete(source);
    };
  };

  const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const qs = new URLSearchParams({
    profile: params.profile,
    genre: params.dramaGenre,
    monitorAudio: String(params.monitorAudio),
    allowTranslation: String(params.allowTranslation !== false),
  });
  const ws = new WebSocket(`${wsProto}//${window.location.host}/api/live-listen?${qs.toString()}`);

  const sourceNode = inputAudioCtx.createMediaStreamSource(stream);
  const processorNode = inputAudioCtx.createScriptProcessor(4096, 1, 1);
  const silentGain = inputAudioCtx.createGain();
  silentGain.gain.value = 0;

  sourceNode.connect(processorNode);
  processorNode.connect(silentGain);
  silentGain.connect(inputAudioCtx.destination);

  let wsReady = false;

  processorNode.onaudioprocess = (ev) => {
    if (closed || !wsReady || ws.readyState !== WebSocket.OPEN) return;
    const raw = ev.inputBuffer.getChannelData(0);
    const resampled = downsampleFloat32(raw, inputAudioCtx.sampleRate, 16000);
    const b64 = float32ToPcm16Base64(resampled);
    ws.send(JSON.stringify({ type: "audio", audio: b64 }));
  };

  ws.onopen = () => {
    wsReady = true;
  };

  ws.onmessage = (msgEv) => {
    if (closed) return;
    try {
      const payload = JSON.parse(String(msgEv.data || "{}")) as LiveServerEvent;
      if (payload.type === "audio") {
        playPcm24kChunk(payload.data);
      } else if (payload.type === "interrupted") {
        clearPlaybackQueue();
      }
      params.onEvent(payload);
    } catch {
      // ignore malformed message
    }
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    wsReady = false;
    clearPlaybackQueue();
    try {
      processorNode.disconnect();
      sourceNode.disconnect();
      silentGain.disconnect();
    } catch {
      // ignore
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    void inputAudioCtx.close().catch(() => undefined);
    void outputAudioCtx.close().catch(() => undefined);
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    params.onClose?.();
  };

  ws.onerror = () => {
    if (!closed) {
      params.onEvent({
        type: "error",
        message: "ការភ្ជាប់ WebSocket Gemini Live មានបញ្ហា សូមព្យាយាមម្តងទៀត។",
      });
    }
  };

  ws.onclose = () => {
    cleanup();
  };

  return {
    stop: () => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: "flush" }));
        } catch {
          // ignore
        }
      }
      cleanup();
    },
    setMonitorAudio: (enabled: boolean) => {
      monitorEnabled = enabled;
      if (!enabled) {
        clearPlaybackQueue();
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "config", monitorAudio: enabled }));
      }
    },
    setAllowTranslation: (enabled: boolean) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "config", allowTranslation: enabled }));
      }
    },
    flushUtterance: () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "flush" }));
      }
    },
  };
}
