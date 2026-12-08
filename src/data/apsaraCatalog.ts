export type PrebuiltGeminiVoice = "Kore" | "Zephyr" | "Puck" | "Charon" | "Fenrir";

export type EmotionKey =
  | "natural"
  | "happy_laugh"
  | "sad_tearful"
  | "crying_sobbing"
  | "angry_intense"
  | "surprised_gasp"
  | "whisper_secret"
  | "empathetic_comfort"
  | "singing_sweet";

export type BreathLevel = "subtle" | "natural" | "expressive";

export interface EmotionMode {
  key: EmotionKey;
  label: string;
  khmerLabel: string;
  vocalDirection: string;
  voxcpmTag: string;
  cfgDelta: number;
  defaultCueHint: string;
}

export const EMOTION_MODES: Record<EmotionKey, EmotionMode> = {
  natural: {
    key: "natural",
    label: "Natural Chat",
    khmerLabel: "ធម្មជាតិ កក់ក្តៅ",
    vocalDirection:
      "Speak in a relaxed, genuine everyday conversational tone with warm human presence, natural pitch melody, and soft audible breaths between phrases",
    voxcpmTag: "warm natural conversational tone, soft audible breaths",
    cfgDelta: 0,
    defaultCueHint: "<breath>",
  },
  happy_laugh: {
    key: "happy_laugh",
    label: "Happy & Laughing",
    khmerLabel: "សើចសប្បាយ រីករាយ",
    vocalDirection:
      "Speak with genuine joy, a bright audible smile in the voice, cheerful upbeat warmth, and natural light chuckles or laughter (<laugh>) woven effortlessly into the speech",
    voxcpmTag: "joyful smiling voice, cheerful upbeat laughter, bright warm energy",
    cfgDelta: 0.1,
    defaultCueHint: "<laugh>",
  },
  sad_tearful: {
    key: "sad_tearful",
    label: "Sad & Heartbroken",
    khmerLabel: "សោកសៅ ស្រងូតស្រងាត់",
    vocalDirection:
      "Speak with genuine deep sadness and heartache, low tender trembling tone, heavy audible sighs (<sigh>), slow fragile pauses, and quiet emotional vulnerability",
    voxcpmTag: "sad trembling low voice, heavy emotional sighs, fragile slow cadence",
    cfgDelta: 0.15,
    defaultCueHint: "<sigh>",
  },
  crying_sobbing: {
    key: "crying_sobbing",
    label: "Crying / Tearful",
    khmerLabel: "យំ ខ្សឹកខ្សួល",
    vocalDirection:
      "Speak with a breaking, tear-filled voice as if actively crying or fighting back sobs—quivering pitch, wet choked-up breath catches (<breath>), trembling pauses, and raw heartfelt grief",
    voxcpmTag: "tearful crying breaking voice, trembling sobbing breaths, choked emotion",
    cfgDelta: 0.25,
    defaultCueHint: "<breath>",
  },
  angry_intense: {
    key: "angry_intense",
    label: "Angry & Stern",
    khmerLabel: "ខឹង តឹងសរសៃក",
    vocalDirection:
      "Speak with sharp, intense genuine anger and frustration—tense forceful delivery, sharp audible exhales (<breath>), urgent firm emphasis, and heightened emotional edge",
    voxcpmTag: "angry intense forceful voice, sharp tense breathing, firm stressed tone",
    cfgDelta: 0.2,
    defaultCueHint: "<breath>",
  },
  surprised_gasp: {
    key: "surprised_gasp",
    label: "Surprised / Gasping",
    khmerLabel: "ភ្ញាក់ផ្អើល តក់ស្លុត",
    vocalDirection:
      "Speak with sudden genuine astonishment—quick audible gasp (<gasp>), lifted expressive pitch, spontaneous breathless reaction, and lively disbelief",
    voxcpmTag: "surprised astonished voice, sudden audible gasp, animated high inflection",
    cfgDelta: 0.15,
    defaultCueHint: "<gasp>",
  },
  whisper_secret: {
    key: "whisper_secret",
    label: "Soft Whisper",
    khmerLabel: "ខ្សឹបខ្សៀវ ជិតស្និទ្ធ",
    vocalDirection:
      "Speak in a close-mic, airy, breathy whisper as if sharing a secret right beside the listener—soft delicate consonants, gentle audible breathiness (<breath>), and hushed intimacy",
    voxcpmTag: "soft airy intimate whisper, delicate breathy voice, close microphone",
    cfgDelta: 0.1,
    defaultCueHint: "<breath>",
  },
  empathetic_comfort: {
    key: "empathetic_comfort",
    label: "Comforting & Caring",
    khmerLabel: "លួងលោម អាណិតអាសូរ",
    vocalDirection:
      "Speak with deep tenderness, gentle compassion, and soothing reassurance as if comforting a close friend in distress—soft warm breaths (<breath>) and heartfelt caring cadence",
    voxcpmTag: "tender comforting compassionate voice, soothing warm breaths",
    cfgDelta: 0.05,
    defaultCueHint: "<breath>",
  },
  singing_sweet: {
    key: "singing_sweet",
    label: "Sweet Melodic Singing",
    khmerLabel: "ច្រៀងស្រទន់ ផ្អែមល្ហែម",
    vocalDirection:
      "Sing softly and melodiously in a sweet, gentle, lyrical singing voice—flowing musical pitch contour, delicate sustained vowel vibrato, tender romantic warmth, and soft poetic breaths (<breath>) between lyrics",
    voxcpmTag:
      "melodious sweet gentle singing voice, soft lyrical vibrato, smooth poetic melody, soothing warm musical phrasing",
    cfgDelta: 0.15,
    defaultCueHint: "<breath>",
  },
};

export const BREATH_DIRECTIONS: Record<BreathLevel, string> = {
  subtle:
    "Include light, subtle natural breathing between sentences so speech sounds organic without heavy breaths.",
  natural:
    "Include realistic, clearly audible human breathing—soft inhales before phrases, natural breath transitions, and micro-pauses just like a real person talking.",
  expressive:
    "Make human breath sounds vivid and emotionally expressive—audible inhales, sighs, breath catches, vocal airiness, and realistic throat/breath texture like intimate live conversation.",
};

export type VoiceAgeGroup = "adult" | "child" | "teen" | "senior" | "singer";

export interface ApsaraVoice {
  id: string;
  name: string;
  language: "Khmer" | "English" | "Chinese";
  gender: "female" | "male";
  category: string;
  format: "mp3" | "wav";
  filePath: string;
  sampleUrl: string;
  refText: string;
  recommendedPreset: PresetKey;
  khmerRole: string;
  conversationalPersona: string;
  conversationalSample: string;
  prebuiltVoice: PrebuiltGeminiVoice;
  ageGroup?: VoiceAgeGroup;
  ageYears?: number;
  ageLabel?: string;
  origin?: "apsara" | "youth_design" | "senior_design" | "singer_design" | "custom_clone";
  referenceVoiceName?: string;
  referenceFilePath?: string;
  referenceRefText?: string;
  isCustomClone?: boolean;
  durationSec?: number;
  pitchHz?: number;
  waveformPeaks?: number[];
  createdAt?: string;
}

export type PresetKey =
  | "news_anchor"
  | "storyteller"
  | "short_reel"
  | "teacher"
  | "singing";

export interface VoicePreset {
  key: PresetKey;
  label: string;
  khmerLabel: string;
  style: string;
  conversationalCue: string;
  cfg_value: number;
  inference_timesteps: number;
  sentence_pause_ms: number;
}

export type SynthesisEngine = "voxcpm2" | "gguf";

export interface StoryboardScene {
  id: string;
  media: string;
  text: string;
  voice: string;
  preset: PresetKey;
  emotion?: EmotionKey;
  breath_level?: BreathLevel;
  clone_mode: "continuation" | "zeroshot" | "style_only";
  pause_ms: number;
  ken_burns: boolean;
  conversational?: boolean;
  customStyle?: string;
  localMediaUrl?: string;
  localMediaType?: "image" | "video";
  localAudioUrl?: string;
  measuredDurationSec?: number;
}

export interface StoryboardProject {
  title: string;
  resolution: string;
  fps: number;
  device: "auto" | "cuda" | "cpu";
  model: string;
  default_preset: PresetKey;
  default_voice: string;
  voices_manifest: string;
  reference_dir: string;
  bgm_path: string;
  bgm_volume: number;
  burn_subtitles: boolean;
  scenes: StoryboardScene[];
}

export const VOICE_PRESETS: Record<PresetKey, VoicePreset> = {
  news_anchor: {
    key: "news_anchor",
    label: "Podcast & Broadcast Host",
    khmerLabel: "ពិធីករផតខាស & សន្ទនាស៊ីជម្រៅ",
    style:
      "Warm, articulate, engaging conversational podcast host speaking natural Khmer with clear dynamic intonation, audible natural breathing between thoughts, and expressive human emphasis",
    conversationalCue:
      "Speak like a warm, attentive Cambodian podcast host having a thoughtful conversation with natural audible breathing, varied pitch, and human presence.",
    cfg_value: 1.85,
    inference_timesteps: 15,
    sentence_pause_ms: 135,
  },
  storyteller: {
    key: "storyteller",
    label: "Emotional Storyteller",
    khmerLabel: "អ្នកនិទាន & សន្ទនាមានទឹកដម",
    style:
      "Deeply expressive Khmer conversational storyteller with rich emotional range—capable of warm smiles, tender sorrow, trembling tearful moments, audible soft breaths and sighs, and lifelike face-to-face intimacy",
    conversationalCue:
      "Speak as if sitting face-to-face sharing an emotional story in natural Cambodian Khmer—expressive feelings, soft sighs, audible breaths, and heartfelt warmth.",
    cfg_value: 1.9,
    inference_timesteps: 16,
    sentence_pause_ms: 155,
  },
  short_reel: {
    key: "short_reel",
    label: "Lively Everyday Chat",
    khmerLabel: "សន្ទនារស់រវើក សើចសប្បាយ",
    style:
      "Spontaneous, lively, animated everyday Khmer conversation with bright smiles, natural light laughter, quick expressive reactions, audible breaths, and energetic friendly inflection",
    conversationalCue:
      "Speak like an expressive, smiling young Cambodian chatting naturally with a close friend—lively laughter, spontaneous gasps, and everyday Khmer cadence.",
    cfg_value: 1.8,
    inference_timesteps: 15,
    sentence_pause_ms: 105,
  },
  teacher: {
    key: "teacher",
    label: "Empathetic Mentor",
    khmerLabel: "គ្រូសន្ទនា កក់ក្តៅ & លួងលោម",
    style:
      "Kind, empathetic, gentle Khmer conversational mentor with comforting warmth, soft reassuring breaths, calm patient cadence, and sincere human emotion",
    conversationalCue:
      "Speak like a kind, deeply caring Cambodian mentor talking one-on-one—warm, reassuring, with soft audible breaths and gentle emotional empathy.",
    cfg_value: 1.85,
    inference_timesteps: 15,
    sentence_pause_ms: 145,
  },
  singing: {
    key: "singing",
    label: "Sweet Melodic Singing",
    khmerLabel: "ច្រៀងចំរៀង ពិរោះ ស្រទន់ ផ្អែមល្ហែម",
    style:
      "Melodious, gentle, sweet Cambodian singing voice with smooth flowing musical pitch contour, delicate sustained vowel vibrato, tender poetic lyric phrasing, airy warm breaths between verses, and serene heartfelt beauty",
    conversationalCue:
      "Sing gently and melodiously in a sweet, soothing, emotionally expressive lyrical tone—smooth flowing melody, soft sustained notes, and tender breaths between lyric lines.",
    cfg_value: 2.0,
    inference_timesteps: 18,
    sentence_pause_ms: 240,
  },
};

export const APSARA_BASE_VOICES: ApsaraVoice[] = [
  {
    id: "91",
    name: "Maly",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Maly.mp3",
    sampleUrl: "/assets/aistudio/Maly_bc7fab0a.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "storyteller",
    khmerRole: "នារីនិទានរឿងទន់ភ្លន់ មានមនោសញ្ចេតនា",
    conversationalPersona:
      "Soft, lyrical Cambodian woman in her late 20s with rich emotional sensitivity—warm smiling laughter, tender sorrow, and gentle audible breaths",
    conversationalSample:
      "អូ៎ សួស្តីបង! <laugh> <breath> ថ្ងៃនេះម៉េចដែរ សុខសប្បាយជាទេ? ខ្ញុំទើបតែរកឃើញរឿងល្អមួយ ចង់និយាយប្រាប់បងណា៎!",
    prebuiltVoice: "Zephyr",
  },
  {
    id: "93",
    name: "Arun",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Arun.mp3",
    sampleUrl: "/assets/aistudio/Arun_60bc7182.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍ នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុត សម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីករប្រុសសំឡេងធ្ងន់កក់ក្តៅ",
    conversationalPersona:
      "Grounded, resonant Cambodian male host in his 30s with dynamic emotional weight—warm camaraderie, firm sternness when serious, and natural audible breaths",
    conversationalSample:
      "បាទ សួស្តីអ្នកទាំងអស់គ្នា! <breath> ថ្ងៃនេះយើងមកជជែកគ្នាលេងបន្តិចអំពីបច្ចេកវិទ្យាថ្មីៗ ដែលជួយការងារប្រចាំថ្ងៃរបស់យើងណា៎។",
    prebuiltVoice: "Charon",
  },
  {
    id: "94",
    name: "Bora",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Bora.mp3",
    sampleUrl: "/assets/aistudio/Bora_642cc570.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "បងប្រុសណែនាំចិត្តល្អ រួសរាយ",
    conversationalPersona:
      "Friendly, approachable older-brother Cambodian voice with patient reassuring breaths, warm chuckles, and empathetic comfort",
    conversationalSample:
      "បាទ កុំបារម្ភអី! <breath> តាមពិតទៅរឿងនេះងាយយល់ណាស់ ចាំខ្ញុំជួយពន្យល់មួយជំហានម្តងៗឱ្យស្តាប់ណា៎។",
    prebuiltVoice: "Charon",
  },
  {
    id: "36",
    name: "Borey",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Borey.mp3",
    sampleUrl: "/assets/aistudio/Borey_24516e01.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលធ្វើឱ្យអ្នកស្តាប់ងាយស្រួលយល់ និងមានអារម្មណ៍ជឿជាក់ទៅលើបច្ចេកវិទ្យាថ្មីមួយនេះ។",
    recommendedPreset: "news_anchor",
    khmerRole: "បុរសសន្ទនាច្បាស់លាស់ គួរឱ្យទុកចិត្ត",
    conversationalPersona:
      "Crisp, expressive Cambodian male conversationalist with natural vocal intensity, audible breaths, and authentic emotional shifts",
    conversationalSample:
      "មែនហើយបង! <breath> បើតាមខ្ញុំសាកល្បងផ្ទាល់ សំឡេងនេះស្តាប់ទៅពិតជាមានជីវិត ហើយដូចមនុស្សជជែកគ្នាពិតៗមែនទែន។",
    prebuiltVoice: "Fenrir",
  },
  {
    id: "40",
    name: "Bosba",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Bosba.mp3",
    sampleUrl: "/assets/aistudio/Bosba_2118e624.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលធ្វើឱ្យអ្នកស្តាប់ងាយស្រួលយល់ និងមានអារម្មណ៍ជឿជាក់ទៅលើបច្ចេកវិទ្យាថ្មីមួយនេះ។",
    recommendedPreset: "short_reel",
    khmerRole: "នារីវ័យក្មេងសើចសប្បាយ រស់រវើក",
    conversationalPersona:
      "Bright, youthful Phnom Penh woman with sparkling playful energy, spontaneous laughter, quick gasps, and expressive conversational breaths",
    conversationalSample:
      "ហ៊ើយ និយាយមែនណា៎! <laugh> <breath> ថ្ងៃនេះអាកាសធាតុស្រស់ស្រាយមែនទែន តោះយើងទៅញ៉ាំកាហ្វេជជែកគ្នាលេងអត់?",
    prebuiltVoice: "Zephyr",
  },
  {
    id: "95",
    name: "Chanda",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Chanda.mp3",
    sampleUrl: "/assets/aistudio/Chanda_6cbbcda0.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលសាកសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "គ្រូសន្ទនាសុភាព លួងលោមចិត្ត",
    conversationalPersona:
      "Gentle, caring Cambodian man with tender comforting warmth, soft empathetic sighs, and sincere calm breathing",
    conversationalSample:
      "ចំណុចនេះល្អណាស់ប្អូន! <breath> កុំអស់សង្ឃឹមអីណា៎ ពេលយើងព្យាយាមម្តងទៀត អ្វីៗនឹងកាន់តែប្រសើរឡើង។",
    prebuiltVoice: "Charon",
  },
  {
    id: "16985",
    name: "Dara",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Dara.mp3",
    sampleUrl: "/assets/aistudio/Dara_a7cf3c93.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "short_reel",
    khmerRole: "មិត្តភក្តិប្រុសស្វាហាប់ សើចរីករាយ",
    conversationalPersona:
      "Energetic, charismatic young Cambodian man with lively humor, natural laughs, excited gasps, and candid everyday breathing",
    conversationalSample:
      "អូយ បងប្រុស! <laugh> <breath> កុំភ្លេចសាកមុខងារថ្មីនេះណា៎ សំឡេងនិយាយឆ្លើយឆ្លងគ្នាដូចមនុស្សពិតៗអ៊ីចឹង!",
    prebuiltVoice: "Puck",
  },
  {
    id: "18355",
    name: "Emma",
    language: "English",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Emma.mp3",
    sampleUrl: "/assets/aistudio/Emma_5b72ef2e.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "teacher",
    khmerRole: "សំឡេងអង់គ្លេសនារីសន្ទនាសុភាព",
    conversationalPersona:
      "Warm, natural English-speaking female mentor with relaxed conversational breathing, warm chuckles, and deep emotional empathy",
    conversationalSample:
      "Hey there! <breath> It is so good to see you—tell me, how have you really been feeling this week?",
    prebuiltVoice: "Kore",
  },
  {
    id: "18353",
    name: "Ethan",
    language: "English",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Ethan.mp3",
    sampleUrl: "/assets/aistudio/Ethan_959e95e5.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "news_anchor",
    khmerRole: "សំឡេងអង់គ្លេសពិធីករផតខាស",
    conversationalPersona:
      "Articulate, expressive male English podcast host with natural audible breaths, lively reactions, and dynamic emotional range",
    conversationalSample:
      "Wait, really? <gasp> <breath> You know, that actually changes everything we just talked about!",
    prebuiltVoice: "Fenrir",
  },
  {
    id: "18354",
    name: "James",
    language: "English",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "James.mp3",
    sampleUrl: "/assets/aistudio/James_a8b73e8f.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "storyteller",
    khmerRole: "សំឡេងអង់គ្លេសនិទានរឿងកក់ក្តៅ",
    conversationalPersona:
      "Deep, warm English storyteller with unhurried intimate breaths, emotional sighs, and rich dramatic presence",
    conversationalSample:
      "Listen closely for a second... <breath> because I never thought I would tell anyone what happened that night.",
    prebuiltVoice: "Charon",
  },
  {
    id: "16987",
    name: "Mey",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Mey.wav",
    sampleUrl: "/assets/aistudio/Mey_04d94724.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "បងស្រីកក់ក្តៅ លួងលោម & រួសរាយ",
    conversationalPersona:
      "Warm, caring Cambodian older-sister voice with soothing maternal comfort, soft comforting breaths, and heartfelt warmth",
    conversationalSample:
      "ចាស អត់អីទេអូន! <breath> កុំយំអីណា៎ មានបងនៅទីនេះហើយ ចាំបងជួយមើលថែអូន។",
    prebuiltVoice: "Kore",
  },
  {
    id: "90",
    name: "Neary",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Neary.mp3",
    sampleUrl: "/assets/aistudio/Neary_0948d00c.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងទម្រង់ផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីការិនីសន្ទនាសុភាព ឆ្លាតវៃ",
    conversationalPersona:
      "Poised, expressive Cambodian female host with natural conversational breaths, warm engaging smiles, and crisp emotional articulation",
    conversationalSample:
      "ចាស សូមស្វាគមន៍មកកាន់កម្មវិធីជជែកកម្សាន្តរបស់យើង! <breath> ថ្ងៃនេះយើងមានរឿងរ៉ាវពិតៗជាច្រើនចង់ចែករំលែក។",
    prebuiltVoice: "Kore",
  },
  {
    id: "12966",
    name: "Nita",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Nita.wav",
    sampleUrl: "/assets/aistudio/Nita_486062b5.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "short_reel",
    khmerRole: "នារីរួសរាយ សើចសប្បាយ & ភ្ញាក់ផ្អើល",
    conversationalPersona:
      "Lively, sweet-toned young Cambodian woman with expressive gasps, cheerful giggles, emotional vulnerability, and nimble natural breaths",
    conversationalSample:
      "អូយ ពិតមែនហ្អីបង? <gasp> <breath> ខ្ញុំស្មានមិនដល់សោះថាអាចធ្វើបានលឿនហើយធម្មជាតិបែបនេះ!",
    prebuiltVoice: "Zephyr",
  },
  {
    id: "18356",
    name: "Olivia",
    language: "English",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Olivia.mp3",
    sampleUrl: "/assets/aistudio/Olivia_bd0ee0cf.mp3",
    refText:
      "This is an example of how this voice speaks English, with high-quality, accurate pronunciation that is well suited for audiobooks, video voiceovers, advertisements, and many other projects.",
    recommendedPreset: "short_reel",
    khmerRole: "សំឡេងអង់គ្លេសនារីរស់រវើក",
    conversationalPersona:
      "Upbeat, conversational young English speaker with sparkling laughter, audible breaths, and playful emotional warmth",
    conversationalSample:
      "Oh, wait—are you serious right now?! <laugh> <breath> That sounds way more human than I ever expected!",
    prebuiltVoice: "Zephyr",
  },
  {
    id: "89",
    name: "Oudom",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Oudom.mp3",
    sampleUrl: "/assets/aistudio/Oudom_b71f48d6.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍ នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "សុភាពបុរសមានទឹកដម ស៊ីជម្រៅ",
    conversationalPersona:
      "Composed, mature Cambodian male voice with deep emotional resonance, serious authoritative power when angry, and warm conversational breaths",
    conversationalSample:
      "បាទ ត្រូវហើយ! <breath> នៅពេលដែលសំឡេងមានដង្ហើម និងមនោសញ្ចេតនាពិត អ្នកស្តាប់នឹងមានអារម្មណ៍ស្និទ្ធស្នាលភ្លាម។",
    prebuiltVoice: "Fenrir",
  },
  {
    id: "88",
    name: "Phanin",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Phanin.mp3",
    sampleUrl: "/assets/aistudio/Phanin_eaa3e58b.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍ នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "នារីពន្យល់ច្បាស់លាស់ ទន់ភ្លន់",
    conversationalPersona:
      "Gentle, clear, empathetic Cambodian woman with soft breathy phrasing, heartfelt compassion, and authentic conversational warmth",
    conversationalSample:
      "ចាស ដំបូងយើងគ្រាន់តែដកដង្ហើមឱ្យស្រួលសិន <breath> រួចសឹមនិយាយចេញពីចិត្តណា៎។",
    prebuiltVoice: "Kore",
  },
  {
    id: "87",
    name: "Rithy",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Rithy.mp3",
    sampleUrl: "/assets/aistudio/Rithy_f3851cf5.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីករប្រុសរហ័សរហួន ស្វាហាប់",
    conversationalPersona:
      "Crisp, expressive Cambodian male speaker with agile emotional shifts—playful banter, sharp urgency when frustrated, and audible breaths",
    conversationalSample:
      "ហ្នឹងហើយបង! <breath> បើយើងនិយាយបែបធម្មតាៗអ៊ីចឹង ស្តាប់ទៅដូចមិត្តភក្តិជជែកគ្នានៅហាងកាហ្វេអ៊ីចឹងណា៎!",
    prebuiltVoice: "Puck",
  },
  {
    id: "16989",
    name: "Seth",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "wav",
    filePath: "Seth.wav",
    sampleUrl: "/assets/aistudio/Seth_98eeb13e.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "បុរសសន្ទនាសុភាព ស្ងប់ស្ងាត់",
    conversationalPersona:
      "Calm, heartfelt Cambodian male speaker with tender emotional depth, quiet sighs, and soothing unhurried breath",
    conversationalSample:
      "បាទ... <sigh> ខ្ញុំយល់ពីអារម្មណ៍អូនច្បាស់ណាស់ កុំគិតច្រើនពេកណា៎ គ្រប់យ៉ាងនឹងល្អប្រសើរវិញទេ។",
    prebuiltVoice: "Charon",
  },
  {
    id: "86",
    name: "Setha",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "mp3",
    filePath: "Setha.mp3",
    sampleUrl: "/assets/aistudio/Setha_0b5b6acd.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត",
    recommendedPreset: "short_reel",
    khmerRole: "មិត្តប្រុសសន្ទនាសើចសប្បាយ",
    conversationalPersona:
      "Cheerful, spontaneous Cambodian young man with infectious laughter, animated gasps, and lively friendly breathing",
    conversationalSample:
      "អូហូ! <laugh> <breath> ពិតមែនតើ! ឮសំឡេងបែបនេះហើយ ដូចមានមនុស្សនៅក្បែរនិយាយជាមួយអ៊ីចឹង!",
    prebuiltVoice: "Puck",
  },
  {
    id: "16991",
    name: "Soklin",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Soklin.wav",
    sampleUrl: "/assets/aistudio/Soklin_01316a42.wav",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសំឡេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសំឡេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ ដែលមានគុណភាពខ្ពស់ដែលស័ក្តិសមបំផុតសម្រាប់សៀវភៅសំឡេង ការបញ្ចូលសំឡេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "news_anchor",
    khmerRole: "ពិធីការិនីសន្ទនាច្បាស់លាស់ ទាក់ទាញ",
    conversationalPersona:
      "Clear, confident Cambodian female conversationalist with expressive warmth, crisp emotional reactions, and natural studio breathing",
    conversationalSample:
      "ចាស អ្នកទាំងអស់គ្នាប្រហែលជាធ្លាប់ជួបរឿងនេះហើយមែនទេ? <breath> តោះ ថ្ងៃនេះយើងមកជជែករកដំណោះស្រាយទាំងអស់គ្នា!",
    prebuiltVoice: "Kore",
  },
  {
    id: "16993",
    name: "Sophon",
    language: "Khmer",
    gender: "male",
    category: "Standard",
    format: "wav",
    filePath: "Sophon.wav",
    sampleUrl: "/assets/aistudio/Sophon_784c3ae1.wav",
    refText:
      "នេះគឺជាគំរូសំឡេងនិទានរឿងជាភាសាខ្មែរ ដែលមានការបញ្ចេញសំឡេងច្បាស់លាស់ ត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ និងមានទឹកដមសំឡេងពីរោះ ទន់ភ្លន់ ប្រកបដោយមនោសញ្ចេតនា។ សំឡេងនេះអាចបង្ហាញពីអារម្មណ៍ និងបង្កើតភាពរស់រវើកក្នុងសាច់រឿង ធ្វើឱ្យអ្នកស្តាប់មានអារម្មណ៍ដូចជាកំពុងស្ថិតនៅក្នុងហេតុការណ៍ពិតៗ។",
    recommendedPreset: "storyteller",
    khmerRole: "អ្នកនិទាន & សន្ទនាមនោសញ្ចេតនាជ្រាលជ្រៅ",
    conversationalPersona:
      "Deeply expressive, soulful Cambodian male storyteller with extraordinary emotional acting range—heartbroken sighs, trembling sorrow, warm joyful chuckles, stern anger, and rich audible breathing",
    conversationalSample:
      "បាទ... <sigh> <breath> ពេលខ្លះរឿងតូចតាចនៅក្នុងជីវិតប្រចាំថ្ងៃ បែរជាធ្វើឱ្យយើងរំភើប និងកក់ក្តៅបំផុតនៅក្នុងចិត្តណា៎។",
    prebuiltVoice: "Charon",
  },
  {
    id: "16994",
    name: "Sota",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "wav",
    filePath: "Sota.wav",
    sampleUrl: "/assets/aistudio/Sota_ecba1938.wav",
    refText:
      "នេះគឺជាគំរូសំឡេងនិទានរឿងជាភាសាខ្មែរ ដែលមានការបញ្ចេញសំឡេងច្បាស់លាស់ ត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធ និងមានទឹកដមសំឡេងពីរោះ ទន់ភ្លន់ ប្រកបដោយមនោសញ្ចេតនា។ សំឡេងនេះអាចបង្ហាញពីអារម្មណ៍ និងបង្កើតភាពរស់រវើកក្នុងសាច់រឿង ធ្វើឱ្យអ្នកស្តាប់មានអារម្មណ៍ដូចជាកំពុងស្ថិតនៅក្នុងហេតុការណ៍ពិតៗ។",
    recommendedPreset: "storyteller",
    khmerRole: "នារីនិទាន & សន្ទនាមនោសញ្ចេតនាទន់ភ្លន់",
    conversationalPersona:
      "Tender, emotionally expressive Cambodian female actress & storyteller capable of radiant laughter, heartbreaking tearful crying, whispered intimacy, and lifelike audible breaths",
    conversationalSample:
      "ចាស... <breath> និយាយតាមត្រង់ទៅ ពេលបានស្តាប់សំឡេងនិយាយមានដង្ហើម និងអារម្មណ៍បែបនេះ ខ្ញុំរំភើបចិត្តមែនទែនណា៎!",
    prebuiltVoice: "Zephyr",
  },
  {
    id: "85",
    name: "Theary",
    language: "Khmer",
    gender: "female",
    category: "Standard",
    format: "mp3",
    filePath: "Theary.mp3",
    sampleUrl: "/assets/aistudio/Theary_3f7de0ed.mp3",
    refText:
      "នេះគឺជាឧទាហរណ៍នៃរបៀបដែលសម្លេងនេះនិយាយភាសាខ្មែរ ជាមួយនឹងការបញ្ចេញសម្លេងត្រឹមត្រូវតាមអក្ខរាវិរុទ្ធដែលមានគុណភាពខ្ពស់ ដែលសាកសមបំផុតសម្រាប់សៀវភៅសម្លេង ការបញ្ចូលសម្លេងក្នុងវីដេអូ ការផ្សព្វផ្សាយពាណិជ្ជកម្ម និងគម្រោងផ្សេងៗជាច្រើនទៀត។",
    recommendedPreset: "teacher",
    khmerRole: "អ្នកគ្រូសន្ទនាស្លូតបូត កក់ក្តៅ",
    conversationalPersona:
      "Gentle, warm, patient Cambodian female teacher with soft reassuring breaths, tender sorrowful empathy, and encouraging warm smiles",
    conversationalSample:
      "ចាស ល្អណាស់ប្អូន! <breath> ការនិយាយដោយមានការដកដង្ហើម និងអារម្មណ៍ពិត ធ្វើឱ្យភាសាខ្មែរយើងកាន់តែមានជីវិត។",
    prebuiltVoice: "Kore",
  },
];

export function applyApsaraStyleLink(
  voice: ApsaraVoice,
  apsara: ApsaraVoice
): ApsaraVoice {
  const baseRole = voice.khmerRole
    .replace(/\s*\((?:ស្ទីល|Clone ពី)[^)]*\)/g, "")
    .trim();
  const baseAgeLabel = (voice.ageLabel || "")
    .replace(/\s*·\s*(?:ស្ទីល|Clone ពី).*$/g, "")
    .trim();
  const basePersona = voice.conversationalPersona
    .replace(/\s*—\s*modeled directly on .*?$/i, "")
    .trim();

  const isSinger = voice.origin === "singer_design" || voice.ageGroup === "singer";

  return {
    ...voice,
    recommendedPreset: isSinger ? "singing" : apsara.recommendedPreset,
    prebuiltVoice: apsara.prebuiltVoice,
    khmerRole: `${baseRole} (ស្ទីល ${apsara.name})`,
    ageLabel: baseAgeLabel
      ? `${baseAgeLabel} · ស្ទីល ${apsara.name}`
      : `ស្ទីល ${apsara.name}`,
    conversationalPersona: `${basePersona} — modeled directly on ${apsara.name}'s vocal style (${apsara.conversationalPersona})`,
    referenceVoiceName: apsara.name,
    referenceFilePath: apsara.filePath,
    referenceRefText: apsara.refText,
  };
}

interface AgeVoiceSpec {
  voice: ApsaraVoice;
  linkedApsara: string;
}

const AGE_GROUP_VOICE_SPECS: AgeVoiceSpec[] = [
  // Child & Youth Voices (Ages 5–18 · Female & Male)
  {
    linkedApsara: "Nita",
    voice: {
      id: "20101",
      name: "Bopha (បុប្ផា)",
      language: "Khmer",
      gender: "female",
      category: "Child 5-7",
      format: "wav",
      filePath: "Bopha.wav",
      sampleUrl: "/assets/samples/Bopha.wav?v=3",
      refText:
        "ម៉ាក់ៗ! ថ្ងៃនេះកូនសប្បាយចិត្តណាស់ ព្រោះគ្រូបង្រៀនឱ្យរូបផ្កាយមាសមួយនៅលើសៀវភៅកូន!",
      recommendedPreset: "short_reel",
      khmerRole: "កុមារីអាយុ ៦ ឆ្នាំ (៥–៧ ឆ្នាំ) ក្រមិចក្រមើម",
      conversationalPersona:
        "Sweet, innocent 6-year-old Cambodian little girl voice, high light pediatric pitch, playful joyful giggles, curious childlike wonder, and soft quick child breaths",
      conversationalSample:
        "ម៉ាក់ៗ! <gasp> <breath> មើលនោះហ្ន៎! មេអំបៅពណ៌ស្អាតណាស់! <laugh> ខ្ញុំសុំទៅលេងនៅសួនច្បារបន្តិចបានអត់ម៉ាក់?",
      prebuiltVoice: "Zephyr",
      ageGroup: "child",
      ageYears: 6,
      ageLabel: "កុមារី ៥–៧ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Bora",
    voice: {
      id: "20102",
      name: "Vireak (វិរៈ)",
      language: "Khmer",
      gender: "male",
      category: "Child 5-7",
      format: "wav",
      filePath: "Vireak.wav",
      sampleUrl: "/assets/samples/Vireak.wav?v=3",
      refText:
        "ប៉ាៗ! មើលយន្តហោះក្រដាសដែលកូនបត់នេះហ្ន៎ វាហោះបានខ្ពស់ហើយឆ្ងាយមែនទែន!",
      recommendedPreset: "teacher",
      khmerRole: "ក្មេងប្រុសអាយុ ៧–៨ ឆ្នាំ រួសរាយ កក់ក្តៅ",
      conversationalPersona:
        "Friendly, warm 8-year-old Cambodian young boy voice, bright boyish schoolboy pitch, playful curiosity, warm chuckles, and natural audible breaths",
      conversationalSample:
        "បាទ បងប្រុស! <laugh> <breath> កុំបារម្ភអីណា៎ រឿងនេះងាយយល់ណាស់ ចាំកូនជួយរៀបរាប់មួយជំហានម្តងៗឱ្យស្តាប់!",
      prebuiltVoice: "Charon",
      ageGroup: "child",
      ageYears: 8,
      ageLabel: "ក្មេងប្រុស ៥–៨ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Bosba",
    voice: {
      id: "20103",
      name: "Kanya (កញ្ញា)",
      language: "Khmer",
      gender: "female",
      category: "Child 8-12",
      format: "wav",
      filePath: "Kanya.wav",
      sampleUrl: "/assets/samples/Kanya.wav?v=3",
      refText:
        "សួស្តីមិត្តភក្តិទាំងអស់គ្នា! ថ្ងៃនេះខ្ញុំចង់និទានរឿងនិទានខ្មែរដ៏ជក់ចិត្តមួយជូនអ្នកទាំងអស់គ្នាស្តាប់។",
      recommendedPreset: "short_reel",
      khmerRole: "ក្មេងស្រីអាយុ ១០ ឆ្នាំ (៨–១២ ឆ្នាំ) រស់រវើក",
      conversationalPersona:
        "Cheerful, expressive 10-year-old Cambodian pre-teen girl voice, clear youthful treble pitch, sparkling lively energy, genuine giggles, and natural breaths",
      conversationalSample:
        "អូយ មិត្តភក្តិ! <breath> ស្អែកអ្នកគ្រូឱ្យយើងនិទានរឿងមុខថ្នាក់ណា៎! <laugh> ខ្ញុំរំភើបផងភ័យផង តែប្រាកដជាធ្វើបានល្អ!",
      prebuiltVoice: "Zephyr",
      ageGroup: "child",
      ageYears: 10,
      ageLabel: "ក្មេងស្រី ៨–១២ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Borey",
    voice: {
      id: "20104",
      name: "Pich (ពេជ្រ)",
      language: "Khmer",
      gender: "male",
      category: "Child 8-12",
      format: "wav",
      filePath: "Pich.wav",
      sampleUrl: "/assets/samples/Pich.wav?v=2",
      refText:
        "សួស្តីអ្នកទាំងអស់គ្នា! ខ្ញុំឈ្មោះពេជ្រ អាយុដប់ពីរឆ្នាំ។ នេះគឺជាសំឡេងក្មេងប្រុសដែលនិយាយភាសាខ្មែរបានច្បាស់លាស់ និងមានទំនុកចិត្តដូចបងបូរីដែរ!",
      recommendedPreset: "news_anchor",
      khmerRole: "ក្មេងប្រុស ១២–១៣ ឆ្នាំ ច្បាស់លាស់ ជឿជាក់",
      conversationalPersona:
        "Crisp, confident 12-to-13-year-old Cambodian boy voice, brighter pre-teen boyish pitch, youthful energy, and natural audible breaths",
      conversationalSample:
        "សួស្តីបង! <breath> បើតាមខ្ញុំសាកល្បងនិយាយផ្ទាល់ សំឡេងក្មេងប្រុសបែបនេះស្តាប់ទៅច្បាស់លាស់ ហើយមានជីវិតដូចមនុស្សពិតៗណា៎!",
      prebuiltVoice: "Fenrir",
      ageGroup: "child",
      ageYears: 12,
      ageLabel: "ក្មេងប្រុស ១២–១៣ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Phanin",
    voice: {
      id: "20105",
      name: "Sreyneat (ស្រីនាថ)",
      language: "Khmer",
      gender: "female",
      category: "Teen 13-15",
      format: "wav",
      filePath: "Sreyneat.wav",
      sampleUrl: "/assets/samples/Sreyneat.wav?v=3",
      refText:
        "នៅពេលដែលយើងជួយពន្យល់មេរៀនគ្នាទៅវិញទៅមក ការសិក្សានៅថ្នាក់មធ្យមកាន់តែសប្បាយ និងងាយយល់ជាងមុន។",
      recommendedPreset: "teacher",
      khmerRole: "យុវតីអាយុ ១៤ ឆ្នាំ (១៣–១៥ ឆ្នាំ) ទន់ភ្លន់",
      conversationalPersona:
        "Sincere, gentle 14-year-old Cambodian early-teen girl voice, fresh adolescent warmth, soft empathetic phrasing, and natural human breathing",
      conversationalSample:
        "ហ្អឺ... <breath> លំហាត់គណិតវិទ្យាថ្ងៃនេះពិបាកដល់ហើយ! <breath> តែសំណាងល្អមានឯងជួយពន្យល់ អរគុណច្រើនណា៎មិត្ត!",
      prebuiltVoice: "Kore",
      ageGroup: "teen",
      ageYears: 14,
      ageLabel: "យុវតី ១៣–១៥ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Sophon",
    voice: {
      id: "20106",
      name: "Visal (វិសាល)",
      language: "Khmer",
      gender: "male",
      category: "Teen 13-15",
      format: "wav",
      filePath: "Visal.wav",
      sampleUrl: "/assets/samples/Visal.wav?v=4",
      refText:
        "ឆ្នាំនេះក្រុមកីឡាសាលារបស់យើងបានខិតខំហ្វឹកហាត់ជាមួយគ្នាខ្លាំងណាស់ រហូតដល់ទទួលបានជ័យជម្នះ។",
      recommendedPreset: "storyteller",
      khmerRole: "ក្មេងប្រុសនិទានរឿងមនោសញ្ចេតនា",
      conversationalPersona:
        "Expressive 13-year-old Cambodian early-teen boy storyteller, warm dramatic narrative cadence, heartfelt emotion, cheerful chuckles, and natural audible breaths",
      conversationalSample:
        "អូ៎ មែនហ្អី?! <gasp> <breath> ស្មានមិនដល់សោះថាថ្នាក់យើងឈ្នះពានកីឡាឆ្នាំនេះ! <laugh> សប្បាយចិត្តណាស់!",
      prebuiltVoice: "Charon",
      ageGroup: "teen",
      ageYears: 13,
      ageLabel: "ក្មេងប្រុស ១៣–១៥ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Maly",
    voice: {
      id: "20107",
      name: "Chanthou (ចន្ធូ)",
      language: "Khmer",
      gender: "female",
      category: "Teen 13-15",
      format: "wav",
      filePath: "Chanthou.wav",
      sampleUrl: "/assets/samples/Chanthou.wav?v=3",
      refText:
        "ជាសិស្សវិទ្យាល័យឆ្នាំចុងក្រោយ ពួកយើងខិតខំរៀនសូត្រផង និងរក្សាអនុស្សាវរីយ៍ល្អៗជាមួយមិត្តភក្តិផង។",
      recommendedPreset: "storyteller",
      khmerRole: "ក្មេងស្រី ១៤ ឆ្នាំ ទន់ភ្លន់ រស់រវើក",
      conversationalPersona:
        "Soft, bright 14-year-old Cambodian teen girl voice, sweet youthful female pitch, dreamy storytelling charm, heartfelt emotion, and natural breaths",
      conversationalSample:
        "ចាស... <breath> ថ្ងៃនេះមេឃស្រឡះស្អាតណាស់! <laugh> តោះយើងទៅរៀនជាមួយគ្នាណា៎!",
      prebuiltVoice: "Zephyr",
      ageGroup: "teen",
      ageYears: 14,
      ageLabel: "ក្មេងស្រី ១៣–១៥ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  {
    linkedApsara: "Rithy",
    voice: {
      id: "20108",
      name: "Ratanak (រតនៈ)",
      language: "Khmer",
      gender: "male",
      category: "Teen 16-18",
      format: "wav",
      filePath: "Ratanak.wav",
      sampleUrl: "/assets/samples/Ratanak.wav?v=3",
      refText:
        "សួស្តីមិត្តភក្តិទាំងអស់គ្នា នៅអាយុដប់ប្រាំបីឆ្នាំនេះ យើងចាប់ផ្តើមត្រៀមខ្លួនសម្រាប់ជីវិតសាកលវិទ្យាល័យ និងអនាគតថ្មី។",
      recommendedPreset: "news_anchor",
      khmerRole: "យុវជនអាយុ ១៨ ឆ្នាំ (១៦–១៨ ឆ្នាំ) ក្លៀវក្លា",
      conversationalPersona:
        "Confident, energetic 18-year-old Cambodian late-teen young man voice, fresh youthful tenor-baritone, agile camaraderie, and natural conversational breaths",
      conversationalSample:
        "បាទ សួស្តីមិត្តភក្តិ! <breath> ឆ្នាំនេះអាយុដប់ប្រាំបីឆ្នាំហើយ ដល់ពេលចាប់ផ្តើមសុបិនថ្មីនៅសាកលវិទ្យាល័យទាំងអស់គ្នា!",
      prebuiltVoice: "Puck",
      ageGroup: "teen",
      ageYears: 18,
      ageLabel: "យុវជន ១៦–១៨ ឆ្នាំ",
      origin: "youth_design",
    },
  },
  // Senior & Elderly Voices (Ages 60–100 · Female & Male)
  {
    linkedApsara: "Mey",
    voice: {
      id: "30101",
      name: "Om Srey Sokha (អ៊ំស្រី សុខា)",
      language: "Khmer",
      gender: "female",
      category: "Senior 60-69",
      format: "wav",
      filePath: "Om_Srey_Sokha.wav",
      sampleUrl: "/assets/samples/Om_Srey_Sokha.wav?v=3",
      refText:
        "សួស្តីកូនចៅទាំងអស់គ្នា! ថ្ងៃនេះអ៊ំស្រីចង់ផ្តាំផ្ញើពាក្យពេចន៍កក់ក្តៅ និងរឿងរ៉ាវបទពិសោធន៍ជីវិតខ្លះៗទុកជាមេរៀនសម្រាប់ក្មេងៗជំនាន់ក្រោយ។",
      recommendedPreset: "teacher",
      khmerRole: "អ៊ំស្រីអាយុ ៦៣ ឆ្នាំ (៦០–៦៩ ឆ្នាំ) សំឡេងស្រីកក់ក្តៅ",
      conversationalPersona:
        "Warm, mature 63-year-old Cambodian woman voice, clear feminine auntie timbre, gentle affectionate warmth, soft chuckles, and unhurried natural breaths",
      conversationalSample:
        "អូ៎ កូនចៅមកលេងផ្ទះអ៊ំហ្អី? <laugh> <breath> ចូលមកអង្គុយលេងសិនមកកូន អ៊ំទើបតែដាំទឹកតែក្តៅៗរួចមិញនេះទេ!",
      prebuiltVoice: "Kore",
      ageGroup: "senior",
      ageYears: 63,
      ageLabel: "អ៊ំស្រី ៦០–៦៩ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Arun",
    voice: {
      id: "30102",
      name: "Om Pros Samath (អ៊ំប្រុស សំអាត)",
      language: "Khmer",
      gender: "male",
      category: "Senior 60-69",
      format: "wav",
      filePath: "Om_Pros_Samath.wav",
      sampleUrl: "/assets/samples/Om_Pros_Samath.wav?v=3",
      refText:
        "ក្នុងវ័យហុកសិបប្រាំឆ្នាំនេះ អ៊ំបានឆ្លងកាត់រឿងរ៉ាវសប្បាយ និងទុក្ខលំបាកជាច្រើន ដែលបង្រៀនឱ្យចេះអត់ធ្មត់ និងស្រឡាញ់គ្រួសារ។",
      recommendedPreset: "news_anchor",
      khmerRole: "អ៊ំប្រុសអាយុ ៦៥ ឆ្នាំ (៦០–៦៩ ឆ្នាំ) សុភាព",
      conversationalPersona:
        "Seasoned, kind-hearted 65-year-old Cambodian elder uncle voice, steady warm mature baritone, wise measured cadence, and calm audible breaths",
      conversationalSample:
        "ហ៊ឹម... <breath> កូនចៅអើយ ជីវិតមនុស្សយើងកុំអាលបាក់ទឹកចិត្តពេកណា៎ <breath> ពេលភ្លៀងរាំង ថ្ងៃស្អែកមេឃនឹងស្រឡះវិញហើយ។",
      prebuiltVoice: "Charon",
      ageGroup: "senior",
      ageYears: 65,
      ageLabel: "អ៊ំប្រុស ៦០–៦៩ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Theary",
    voice: {
      id: "30103",
      name: "Yeay Malis (លោកយាយ ម៉ាលីស)",
      language: "Khmer",
      gender: "female",
      category: "Senior 70-79",
      format: "wav",
      filePath: "Yeay_Malis.wav",
      sampleUrl: "/assets/samples/Yeay_Malis.wav?v=3",
      refText:
        "កាលពីយាយនៅក្មេង ពេលល្ងាចម្តងៗចាស់ៗតែងតែអង្គុយក្រោមដើមស្វាយ និទានរឿងព្រេងខ្មែរឱ្យចៅៗស្តាប់យ៉ាងសប្បាយរីករាយ។",
      recommendedPreset: "teacher",
      khmerRole: "លោកយាយអាយុ ៧៤ ឆ្នាំ (៧០–៧៩ ឆ្នាំ) និទានរឿង",
      conversationalPersona:
        "Gentle, loving 74-year-old Cambodian grandmother voice, softly aged warm elderly female timbre, unhurried nostalgic storytelling rhythm, and soft elderly breaths",
      conversationalSample:
        "ចៅសម្លាញ់យាយ... <breath> មកអង្គុយជិតយាយមក <laugh> យប់នេះយាយនឹងនិទានរឿងព្រេងបុរាណមួយឱ្យចៅស្តាប់មុនចូលគេងណា៎។",
      prebuiltVoice: "Kore",
      ageGroup: "senior",
      ageYears: 74,
      ageLabel: "លោកយាយ ៧០–៧៩ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Chanda",
    voice: {
      id: "30104",
      name: "Ta Sun (លោកតា ស៊ុន)",
      language: "Khmer",
      gender: "male",
      category: "Senior 70-79",
      format: "wav",
      filePath: "Ta_Sun.wav",
      sampleUrl: "/assets/samples/Ta_Sun.wav?v=3",
      refText:
        "តាមានអាយុចិតសិបប្រាំមួយឆ្នាំហើយ តែរាល់ពេលបានឃើញចៅៗរៀនសូត្រពូកែ និងស្គាល់ខុសត្រូវ តាសប្បាយចិត្តណាស់។",
      recommendedPreset: "teacher",
      khmerRole: "លោកតាអាយុ ៧៦ ឆ្នាំ (៧០–៧៩ ឆ្នាំ) ចាស់ទុំ",
      conversationalPersona:
        "Wise, soothing 76-year-old Cambodian grandfather voice, aged warm low resonance with gentle elderly grain, patient unhurried pauses, and deep steady breaths",
      conversationalSample:
        "ហ្នឹងហើយចៅ... <breath> សម័យតានៅពីក្មេងមិនទាន់មានរបស់ទំនើបអ៊ីចឹងទេ <laugh> តែមនុស្សម្នារស់នៅជួយទុក្ខធុរៈគ្នាកក់ក្តៅណាស់។",
      prebuiltVoice: "Charon",
      ageGroup: "senior",
      ageYears: 76,
      ageLabel: "លោកតា ៧០–៧៩ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Sota",
    voice: {
      id: "30105",
      name: "Yeay Chantrea (លោកយាយ ចន្ទ្រា)",
      language: "Khmer",
      gender: "female",
      category: "Senior 80-89",
      format: "wav",
      filePath: "Yeay_Chantrea.wav",
      sampleUrl: "/assets/samples/Yeay_Chantrea.wav?v=3",
      refText:
        "ចៅអើយ យាយអាយុប៉ែតសិបប្រាំឆ្នាំហើយ សំឡេងរាងញ័របន្តិចមែន តែក្តីស្រឡាញ់ចំពោះកូនចៅនៅតែពេញបេះដូងដដែល។",
      recommendedPreset: "storyteller",
      khmerRole: "លោកយាយអាយុ ៨៥ ឆ្នាំ (៨០–៨៩ ឆ្នាំ) សំឡេងស្រីទន់ភ្លន់",
      conversationalPersona:
        "Warm, deeply affectionate 85-year-old Cambodian elderly woman voice, clear feminine grandmother timbre, slower deliberate phrasing, poignant sighs, and audible calm breaths",
      conversationalSample:
        "ចៅ... <breath> ថ្ងៃនេះម៉េចក៏មកយូរម្ល៉េះ? <breath> យាយអង្គុយចាំផ្លូវចៅតាំងពីព្រឹក <breath> មកឱ្យយាយមើលមុខបន្តិចមកកូន...",
      prebuiltVoice: "Zephyr",
      ageGroup: "senior",
      ageYears: 85,
      ageLabel: "លោកយាយ ៨០–៨៩ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Oudom",
    voice: {
      id: "30106",
      name: "Ta Keo (លោកតា កែវ)",
      language: "Khmer",
      gender: "male",
      category: "Senior 80-89",
      format: "wav",
      filePath: "Ta_Keo.wav",
      sampleUrl: "/assets/samples/Ta_Keo.wav?v=3",
      refText:
        "នៅក្នុងវ័យប៉ែតសិបប្រាំពីរឆ្នាំ តាតែងតែប្រៀនប្រដៅកូនចៅឱ្យចេះសាមគ្គីគ្នា រក្សាសីលធម៌ និងគោរពដឹងគុណមាតាបិតា។",
      recommendedPreset: "news_anchor",
      khmerRole: "លោកតាអាយុ ៨៧ ឆ្នាំ (៨០–៨៩ ឆ្នាំ) ស្អកទន់ភ្លន់",
      conversationalPersona:
        "Weathered, deeply soulful 87-year-old Cambodian elder grandfather voice, raspy aged vocal texture, gentle elderly vibrato, deliberate thoughtful pauses, and audible old-age breathing",
      conversationalSample:
        "ហ៊ឹម... <breath> កូនចៅកុំឈ្លោះទាស់ទែងគ្នាអីណា៎... <breath> ពេលតានៅមានជីវិត តាចង់ឃើញតែគ្រួសារយើងស្រឡាញ់គ្នាប៉ុណ្ណឹងឯង។",
      prebuiltVoice: "Fenrir",
      ageGroup: "senior",
      ageYears: 87,
      ageLabel: "លោកតា ៨០–៨៩ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Soklin",
    voice: {
      id: "30107",
      name: "Yeay Phuong (លោកយាយទួត ភួង)",
      language: "Khmer",
      gender: "female",
      category: "Senior 90-100",
      format: "wav",
      filePath: "Yeay_Phuong.wav",
      sampleUrl: "/assets/samples/Yeay_Phuong.wav?v=3",
      refText:
        "យាយទួតអាយុកៅសិបប្រាំឆ្នាំហើយ ទោះដង្ហើមរាងខ្លីបន្តិចក្តី ក៏នៅចង់ផ្តល់ពរជ័យដល់កូនចៅទាំងអស់គ្នាជានិច្ច។",
      recommendedPreset: "news_anchor",
      khmerRole: "លោកយាយទួតអាយុ ៩៥ ឆ្នាំ (៩០–១០០ ឆ្នាំ)",
      conversationalPersona:
        "Very elderly, frail, ancient 95-year-old Cambodian great-great-grandmother voice, very soft airy quivering aged timbre, slow delicate pacing with frequent gentle breath catches, and serene ancestral tenderness",
      conversationalSample:
        "ចៅទួតយាយអើយ... <breath> មកជិតយាយបន្តិចមក... <breath> យាយជូនពរឱ្យចៅសុខសប្បាយ <breath> អាយុយឺនយូរណា៎កូន...",
      prebuiltVoice: "Kore",
      ageGroup: "senior",
      ageYears: 95,
      ageLabel: "លោកយាយទួត ៩០–១០០ ឆ្នាំ",
      origin: "senior_design",
    },
  },
  {
    linkedApsara: "Seth",
    voice: {
      id: "30108",
      name: "Ta Prum (លោកតាទួត ព្រំ)",
      language: "Khmer",
      gender: "male",
      category: "Senior 90-100",
      format: "wav",
      filePath: "Ta_Prum.wav",
      sampleUrl: "/assets/samples/Ta_Prum.wav?v=3",
      refText:
        "ជិតមួយសតវត្សរ៍មកហើយ ដែលតាបានឃើញទឹកដីខ្មែរឆ្លងកាត់សម័យកាលជាច្រើន សូមកូនចៅថែរក្សាប្រពៃណីជាតិយើងឱ្យគង់វង្ស។",
      recommendedPreset: "teacher",
      khmerRole: "លោកតាទួតអាយុ ៩៨ ឆ្នាំ (៩០–១០០ ឆ្នាំ)",
      conversationalPersona:
        "Ancient, frail, deeply venerable 98-year-old Cambodian centenarian-era grandfather voice, breathy weathered gently trembling aged timbre, very slow deliberate ancestral cadence, and peaceful wisdom",
      conversationalSample:
        "បាទ... <breath> កូនចៅទាំងអស់... <breath> តាអាយុកៅសិបប្រាំបីឆ្នាំហើយ... <breath> ស្តាប់ពាក្យតាទុកក្នុងចិត្តណា៎...",
      prebuiltVoice: "Charon",
      ageGroup: "senior",
      ageYears: 98,
      ageLabel: "លោកតាទួត ៩០–១០០ ឆ្នាំ",
      origin: "senior_design",
    },
  },
];

// Melodious, Gentle & Sweet Singing Voices (Linked to Apsara 23 Voices)
const SINGING_VOICE_SPECS: AgeVoiceSpec[] = [
  {
    linkedApsara: "Sota",
    voice: {
      id: "40101",
      name: "Bopha Chan (បុប្ផាចន្ទ)",
      language: "Khmer",
      gender: "female",
      category: "Singing Ballad",
      format: "wav",
      filePath: "Bopha_Chan.wav",
      sampleUrl: "/assets/samples/Bopha_Chan.wav?v=1",
      refText:
        "រាត្រីនេះខ្យល់បក់ល្ហើយៗ ក្រោមពន្លឺចន្ទថ្លាត្រចង់ បេះដូងអូនច្រៀងបំពេរថ្លៃ ដោយក្តីស្រឡាញ់ដ៏ផ្អែមល្ហែម។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងនារី ស្រទន់ ផ្អែមល្ហែម មនោសញ្ចេតនា",
      conversationalPersona:
        "Melodious, gentle, deeply sweet Cambodian female ballad singer—silky lyrical vibrato, tender romantic phrasing, soft poetic breaths between verses, and angelic warm tone",
      conversationalSample:
        "រាត្រីនេះខ្យល់បក់ល្ហើយៗ... <breath> ក្រោមពន្លឺចន្ទថ្លាត្រចង់... <breath> អូនសូមច្រៀងបទភ្លេងផ្អែមល្ហែមជូនបងស្តាប់ណា៎...",
      prebuiltVoice: "Zephyr",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងនារី ស្រទន់ផ្អែម",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Sophon",
    voice: {
      id: "40102",
      name: "Sovannarath (សុវណ្ណរ័ត្ន)",
      language: "Khmer",
      gender: "male",
      category: "Singing Ballad",
      format: "wav",
      filePath: "Sovannarath.wav",
      sampleUrl: "/assets/samples/Sovannarath.wav?v=1",
      refText:
        "ទោះបីពេលវេលាផ្លាស់ប្តូរយ៉ាងណា សំនៀងចម្រៀងស្នេហ៍របស់បងនៅតែរក្សាភាពកក់ក្តៅ និងស្មោះស្ម័គ្រជារៀងរហូត។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងប្រុស ពិរោះ កក់ក្តៅ មនោសញ្ចេតនា",
      conversationalPersona:
        "Warm, soulful Cambodian male romantic ballad singer—rich lyrical melody, gentle sustained vowel vibrato, heartfelt tenderness, and smooth musical breaths",
      conversationalSample:
        "ស្តាប់បទភ្លេងរាត្រីនេះណា៎អូន... <breath> សំនៀងបងច្រៀងដោយក្តីកក់ក្តៅ... <breath> ផ្ញើជូនអូនដោយចិត្តស្មោះត្រង់...",
      prebuiltVoice: "Charon",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងប្រុស កក់ក្តៅ",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Maly",
    voice: {
      id: "40103",
      name: "Malis Meas (ម៉ាលីសមាស)",
      language: "Khmer",
      gender: "female",
      category: "Singing Lullaby",
      format: "wav",
      filePath: "Malis_Meas.wav",
      sampleUrl: "/assets/samples/Malis_Meas.wav?v=1",
      refText:
        "គេងលក់ស្កប់ស្កល់ទៅណា៎កែវភ្នែក សំឡេងភ្លេងទន់ភ្លន់ដូចដំណក់ទឹកភ្លៀងត្រជាក់ចិត្ត កំពុងច្រៀងបំពេរក្នុងរាត្រីស្ងាត់។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងនារី បំពេរ ទន់ភ្លន់ ត្រជាក់ចិត្ត",
      conversationalPersona:
        "Soft, airy, crystalline Cambodian female acoustic & lullaby singer—sweet honeyed head-voice phrasing, soothing serene vibrato, and delicate gentle breaths",
      conversationalSample:
        "ឱរាត្រីស្ងាត់... <breath> សូមខ្យល់ត្រជាក់ជួយនាំសំនៀងបំពេរដ៏ផ្អែមល្ហែម... <breath> ឱ្យគេងលក់ស្កប់ស្កល់ក្នុងសុបិនល្អ...",
      prebuiltVoice: "Zephyr",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងបំពេរ ទន់ភ្លន់",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Seth",
    voice: {
      id: "40104",
      name: "Kosal (កុសល)",
      language: "Khmer",
      gender: "male",
      category: "Singing Acoustic",
      format: "wav",
      filePath: "Kosal.wav",
      sampleUrl: "/assets/samples/Kosal.wav?v=1",
      refText:
        "ក្រោមម្លប់ដើមឈើពេលល្ងាច ខ្ញុំដេញហ្គីតាថ្នមៗ ច្រៀងបទចម្រៀងសាមញ្ញៗ ដើម្បីបំភ្លេចទុក្ខកង្វល់ទាំងឡាយ។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងប្រុស ហ្គីតា Acoustic ស្រទន់",
      conversationalPersona:
        "Smooth, serene Cambodian male acoustic crooner—velvet soft baritone melody, unhurried calming cadence, tender airy sustain, and gentle breaths",
      conversationalSample:
        "ពេលល្ងាចមេឃពណ៌មាស... <breath> សូមដេញភ្លេងស្រទន់ៗមួយបទ... <breath> ជូនមិត្តភក្តិឱ្យស្ងប់អារម្មណ៍សប្បាយចិត្ត...",
      prebuiltVoice: "Charon",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងប្រុស Acoustic",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Phanin",
    voice: {
      id: "40105",
      name: "Tevy (ទេវី)",
      language: "Khmer",
      gender: "female",
      category: "Singing Folk",
      format: "wav",
      filePath: "Tevy.wav",
      sampleUrl: "/assets/samples/Tevy.wav?v=1",
      refText:
        "វាលស្រែពណ៌ខៀវស្រងាត់ និងផ្ការំដួលក្រអូបឈ្ងុយឈ្ងប់ ដាស់អារម្មណ៍ឱ្យច្រៀងសរសើរសម្រស់ទឹកដីខ្មែរដ៏ស្រស់បំព្រង។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងនារី សំនៀងបរិសុទ្ធ ផ្អែមត្រជាក់",
      conversationalPersona:
        "Pure, clear, graceful Cambodian female folk & classic melody singer—clean lyrical pitch bends, delicate traditional sweetness, and soft natural breaths",
      conversationalSample:
        "ក្រអូបផ្ការំដួល... <breath> លាយនឹងជំនោរខ្យល់ពេលព្រឹកព្រលឹម... <breath> ចិត្តអូនរីករាយច្រៀងយ៉ាងស្រទន់ផ្អែមល្ហែម...",
      prebuiltVoice: "Kore",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងនារី បរិសុទ្ធ",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Borey",
    voice: {
      id: "40106",
      name: "Vannak (វណ្ណៈ)",
      language: "Khmer",
      gender: "male",
      category: "Singing Duet",
      format: "wav",
      filePath: "Vannak.wav",
      sampleUrl: "/assets/samples/Vannak.wav?v=1",
      refText:
        "រាល់ដំណើរនៃក្តីសង្ឃឹម តែងមានពន្លឺភ្លឺស្វាងនៅខាងមុខ តោះច្រៀងរួមគ្នាជាមួយទំនុកចិត្ត និងស្នាមញញឹម។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងប្រុស ច្បាស់លាស់ ពិរោះ ឆ្លើយឆ្លង",
      conversationalPersona:
        "Crisp, bright, expressive Cambodian male duet & pop ballad singer—clear resonant melodic tone, heartfelt uplifting phrasing, and poised musical breaths",
      conversationalSample:
        "ច្រៀងរួមគ្នាណា៎... <breath> ក្រោមមេឃស្រឡះដ៏ភ្លឺថ្លា... <breath> សំឡេងចម្រៀងនាំក្តីសង្ឃឹមដ៏កក់ក្តៅជូនអ្នកទាំងអស់គ្នា...",
      prebuiltVoice: "Fenrir",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងប្រុស ពិរោះច្បាស់",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Bosba",
    voice: {
      id: "40107",
      name: "Champa (ចំប៉ា)",
      language: "Khmer",
      gender: "female",
      category: "Singing Pop",
      format: "wav",
      filePath: "Champa.wav",
      sampleUrl: "/assets/samples/Champa.wav?v=1",
      refText:
        "ស្នាមញញឹមរបស់បងដូចពន្លឺថ្ងៃរះ ធ្វើឱ្យបេះដូងអូនច្រៀងលេងយ៉ាងសប្បាយរីករាយ និងផ្អែមល្ហែមគ្រប់វិនាទី។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងនារី សំឡេងស្រស់ថ្លា ផ្អែមស្និទ្ធស្នាល",
      conversationalPersona:
        "Sweet, sparkling, bright Cambodian female soft-pop love song singer—youthful melodic charm, gentle smiling phrasing, light vibrato, and airy warm breaths",
      conversationalSample:
        "អូនញញឹមពេលបានឮសំឡេងបង... <breath> បេះដូងលោតញាប់ដូចចង្វាក់ភ្លេងផ្អែមល្ហែម... <breath> ច្រៀងប្រាប់ថាអូននឹកបងណា៎...",
      prebuiltVoice: "Zephyr",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងនារី ស្រស់ថ្លាផ្អែម",
      origin: "singer_design",
    },
  },
  {
    linkedApsara: "Oudom",
    voice: {
      id: "40108",
      name: "Serey (សេរី)",
      language: "Khmer",
      gender: "male",
      category: "Singing Classic",
      format: "wav",
      filePath: "Serey.wav",
      sampleUrl: "/assets/samples/Serey.wav?v=1",
      refText:
        "សំនៀងចម្រៀងមាសពីអតីតកាល នៅតែដក់ជាប់ក្នុងដួងចិត្តខ្មែរជានិច្ច ដោយភាពស្រទន់ ថ្លៃថ្នូរ និងមនោសញ្ចេតនាជ្រាលជ្រៅ។",
      recommendedPreset: "singing",
      khmerRole: "តារាចម្រៀងប្រុស សំនៀងធ្ងន់ស្រទន់ មានទឹកដម",
      conversationalPersona:
        "Deep, velvety, noble Cambodian male classic golden-era singer—warm resonant baritone melody, graceful slow vibrato, nostalgic elegance, and poised musical breaths",
      conversationalSample:
        "ឱសំនៀងមាសពីអតីតកាល... <breath> ស្រទន់ហាក់ដូចទឹករលកស្ងប់ស្ងាត់... <breath> ដក់ជាប់ក្នុងចិត្តមិនអាចបំភ្លេចបានឡើយ...",
      prebuiltVoice: "Fenrir",
      ageGroup: "singer",
      ageLabel: "ចម្រៀងប្រុស ទឹកដមជ្រាលជ្រៅ",
      origin: "singer_design",
    },
  },
];

export const APSARA_VOICES: ApsaraVoice[] = [
  ...APSARA_BASE_VOICES,
  ...AGE_GROUP_VOICE_SPECS.map(({ voice, linkedApsara }) => {
    const base = APSARA_BASE_VOICES.find((a) => a.name === linkedApsara);
    return base ? applyApsaraStyleLink(voice, base) : voice;
  }),
  ...SINGING_VOICE_SPECS.map(({ voice, linkedApsara }) => {
    const base = APSARA_BASE_VOICES.find((a) => a.name === linkedApsara);
    return base ? applyApsaraStyleLink(voice, base) : voice;
  }),
];

