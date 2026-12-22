export type VoiceGender = 'male' | 'female';
export type TtsLanguage = 'Hindi' | 'English' | 'Hinglish';
export type AudioOutputFormat = 'wav' | 'mp3';

export interface VoiceActorProfile {
  id: string;
  styleLabel: string;
  displayName: string;
  providerVoiceId: string;
  gender: VoiceGender;
  pitch: 'low' | 'medium' | 'high';
  personality: string;
  supportedLanguages: TtsLanguage[];
  sampleText: string;
  provider: 'google-gemini-tts';
  available?: boolean;
  verifiedFromApi?: boolean;
  apiDescription?: string;
}

export interface VoiceDeliveryStyle {
  id: string;
  label: string;
  instruction: string;
}

export interface MusicPreset {
  id: string;
  label: string;
  promptHint: string;
}

export interface LyriaModelOption {
  id: 'lyria-4' | 'lyria-3-clip-preview' | 'lyria-3-pro-preview' | 'lyria-3.5';
  label: string;
  shortLabel: string;
  description: string;
  durationHint: string;
  supportsWavOption: boolean;
  recommended?: boolean;
}

export const SUPPORTED_TTS_LANGUAGES: Array<{
  id: TtsLanguage;
  label: string;
  bcp47: string;
  nativeHint: string;
}> = [
  { id: 'Hindi', label: 'Hindi', bcp47: 'hi-IN', nativeHint: 'हिन्दी' },
  { id: 'English', label: 'English', bcp47: 'en-IN', nativeHint: 'English' },
  { id: 'Hinglish', label: 'Hinglish', bcp47: 'hi-IN', nativeHint: 'Hindi + English' },
];

export const VOICE_DELIVERY_STYLES: VoiceDeliveryStyle[] = [
  {
    id: 'friendly',
    label: 'Friendly',
    instruction: 'warm, approachable, smiling, and conversational tone',
  },
  {
    id: 'professional',
    label: 'Professional',
    instruction: 'clear, polished, authoritative, and well-paced professional tone',
  },
  {
    id: 'emotional',
    label: 'Emotional',
    instruction: 'deeply expressive, heartfelt, tender, and emotionally resonant delivery',
  },
  {
    id: 'storytelling',
    label: 'Storytelling',
    instruction: 'captivating narrative pacing with subtle dramatic pauses and vivid warmth',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    instruction: 'epic, dramatic, trailer-ready cadence with commanding presence and depth',
  },
  {
    id: 'news_reporting',
    label: 'News Reporting',
    instruction: 'crisp, objective, broadcast news anchor articulation and steady rhythm',
  },
  {
    id: 'advertisement',
    label: 'Advertisement',
    instruction: 'engaging, persuasive, upbeat commercial voiceover energy',
  },
  {
    id: 'energetic',
    label: 'Energetic',
    instruction: 'dynamic, lively, high-energy, enthusiastic pacing',
  },
  {
    id: 'calm',
    label: 'Calm',
    instruction: 'soothing, serene, gentle, slow-paced relaxing delivery',
  },
  {
    id: 'natural_conversation',
    label: 'Natural Conversation',
    instruction: 'relaxed, authentic everyday spoken cadence with natural phrasing',
  },
];

export const MUSIC_PRESETS: MusicPreset[] = [
  {
    id: 'text_to_music',
    label: 'Text-to-Music',
    promptHint: 'Original high-fidelity music production matching the exact mood, tempo, and instrumentation described.',
  },
  {
    id: 'background_music',
    label: 'Background Music',
    promptHint: 'Clean, balanced instrumental background music bed suitable under voiceovers and video content, no harsh peaks.',
  },
  {
    id: 'commercial',
    label: 'Commercial',
    promptHint: 'Bright, catchy, upbeat modern brand commercial music with crisp drums, warm synths, and memorable hook.',
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    promptHint: 'Sweeping orchestral cinematic score with deep brass, soaring strings, taiko percussion, and dramatic build.',
  },
  {
    id: 'romantic',
    label: 'Romantic',
    promptHint: 'Soft, intimate romantic instrumental with gentle acoustic guitar, grand piano, lush strings, and warm ambience.',
  },
  {
    id: 'emotional',
    label: 'Emotional',
    promptHint: 'Heartfelt emotional piano and cello melody with gradual swells and poignant atmospheric pads.',
  },
  {
    id: 'motivational',
    label: 'Motivational',
    promptHint: 'Inspiring uplifting anthem building from hopeful piano chords to driving percussion and triumphant electric guitar.',
  },
  {
    id: 'horror',
    label: 'Horror',
    promptHint: 'Dark suspenseful horror atmosphere with eerie bowed textures, low sub drones, sparse piano, and rising tension.',
  },
  {
    id: 'corporate',
    label: 'Corporate',
    promptHint: 'Clean modern corporate presentation track with muted guitar harmonics, light rhythmic pulse, and optimistic pads.',
  },
  {
    id: 'social_media_reel',
    label: 'Social Media Reel Music',
    promptHint: 'Punchy, trendy short-form reel beat with crisp transient drops, catchy synth pluck, and tight modern bass.',
  },
];

export const LYRIA_MODELS: LyriaModelOption[] = [
  {
    id: 'lyria-4',
    label: 'Lyria 4 (Full Song / High Fidelity)',
    shortLabel: 'Lyria 4',
    description: 'Latest full-length music model with optional lossless WAV output.',
    durationHint: 'Full-length track',
    supportsWavOption: true,
    recommended: true,
  },
  {
    id: 'lyria-3-clip-preview',
    label: 'Lyria 3 Clip Preview (30s Loop)',
    shortLabel: 'Lyria 3 Clip',
    description: 'Fast 30-second instrumental clips, loops, and reel hooks.',
    durationHint: '~30s clip',
    supportsWavOption: false,
  },
  {
    id: 'lyria-3-pro-preview',
    label: 'Lyria 3 Pro Preview (Structured Track)',
    shortLabel: 'Lyria 3 Pro',
    description: 'Structured multi-section songs with intro, verse, chorus, and outro.',
    durationHint: 'Extended track',
    supportsWavOption: false,
  },
  {
    id: 'lyria-3.5',
    label: 'Lyria 3.5 (Studio Preview)',
    shortLabel: 'Lyria 3.5',
    description: 'Studio-grade arrangement model where enabled on the API project.',
    durationHint: 'Multi-section track',
    supportsWavOption: true,
  },
];

/**
 * Exact 20 AI Voice Actors (10 Male + 10 Female) mapped 1:1 to real, distinct
 * prebuilt Google Gemini Voices API IDs verified via GET /v1beta/voices.
 * No duplicated IDs, no invented IDs, no misassigned genders.
 */
export const VIZORA_20_VOICE_ACTORS: VoiceActorProfile[] = [
  // ── MALE VOICES (10) ──
  {
    id: 'male_deep_cinematic',
    styleLabel: 'Deep Cinematic',
    displayName: 'Algenib',
    providerVoiceId: 'Algenib',
    gender: 'male',
    pitch: 'low',
    personality: 'Gravelly, grounded, deep cinematic male tone ideal for trailers and dramatic stories.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'In a world shaped by imagination, every story begins with a single spark. I am Algenib.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_professional_narrator',
    styleLabel: 'Professional Narrator',
    displayName: 'Algieba',
    providerVoiceId: 'Algieba',
    gender: 'male',
    pitch: 'low',
    personality: 'Smooth, polished, authoritative narrator ideal for corporate videos and explainers.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Namaste! Welcome to Vizora Creative Studio. This is Algieba speaking with a smooth, professional narrator voice.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_news_reporter',
    styleLabel: 'News Reporter',
    displayName: 'Orus',
    providerVoiceId: 'Orus',
    gender: 'male',
    pitch: 'low',
    personality: 'Firm, serious, broadcast-ready male anchor voice for bulletins and reports.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Good evening, this is Orus with your latest headline update, clear and straight to the point.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_young_energetic',
    styleLabel: 'Young Energetic',
    displayName: 'Fenrir',
    providerVoiceId: 'Fenrir',
    gender: 'male',
    pitch: 'low',
    personality: 'Excitable, high-energy, passionate male delivery built for reels, gaming, and intros.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Get ready! This is Fenrir bringing bold energy and momentum to your next viral video!',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_emotional_storyteller',
    styleLabel: 'Emotional Storyteller',
    displayName: 'Enceladus',
    providerVoiceId: 'Enceladus',
    gender: 'male',
    pitch: 'low',
    personality: 'Breathy, intimate, heartfelt male tone suited for emotional stories and poetry.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Kuch yaadein waqt ke saath aur gehri ho jaati hain. I am Enceladus, expressing every quiet emotion.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_friendly_conversational',
    styleLabel: 'Friendly Conversational',
    displayName: 'Achird',
    providerVoiceId: 'Achird',
    gender: 'male',
    pitch: 'low',
    personality: 'Friendly, approachable, warm male voice great for vlogs, tutorials, and podcasts.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Hey there! Main hoon Achird. Friendly aur natural voice ke saath aapke content ko engaging banata hoon.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_powerful_advertisement',
    styleLabel: 'Powerful Advertisement',
    displayName: 'Puck',
    providerVoiceId: 'Puck',
    gender: 'male',
    pitch: 'low',
    personality: 'Upbeat, bold, charismatic male voiceover tailored for brand ads and product launches.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Upgrade your creativity with Vizora Studio! Fast, smart, and built for modern creators.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_mature_indian_voice',
    styleLabel: 'Mature Indian Voice',
    displayName: 'Rasalgethi',
    providerVoiceId: 'Rasalgethi',
    gender: 'male',
    pitch: 'medium',
    personality: 'Informative, measured, experienced mature male voice suited for Indian lectures and audiobooks.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Namaskar doston. Main hoon Rasalgethi, clear aur bharosemand aawaz ke saath aapke saath.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_romantic_voice',
    styleLabel: 'Romantic Voice',
    displayName: 'Umbriel',
    providerVoiceId: 'Umbriel',
    gender: 'male',
    pitch: 'low',
    personality: 'Warm, relaxed, smooth, and gentle male tone ideal for romantic narration and soft dialogue.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Har khoobsurat pal ek naye ehsaas ki shuruaat hota hai. I am Umbriel, speaking with quiet warmth.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'male_documentary_narrator',
    styleLabel: 'Documentary Narrator',
    displayName: 'Charon',
    providerVoiceId: 'Charon',
    gender: 'male',
    pitch: 'low',
    personality: 'Steady, informative, resonant baritone crafted for documentaries and deep explainers.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Hello, I am Charon. A steady, grounded male voice built for impactful documentaries and narration.',
    provider: 'google-gemini-tts',
  },

  // ── FEMALE VOICES (10) ──
  {
    id: 'female_soft_cinematic',
    styleLabel: 'Soft Cinematic',
    displayName: 'Sulafat',
    providerVoiceId: 'Sulafat',
    gender: 'female',
    pitch: 'medium',
    personality: 'Warm, inviting, comforting cinematic female voice suited for trailers and dramatic tales.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Every masterpiece begins with vision and courage. I am Sulafat, telling stories that linger.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_professional_narrator',
    styleLabel: 'Professional Narrator',
    displayName: 'Erinome',
    providerVoiceId: 'Erinome',
    gender: 'female',
    pitch: 'medium',
    personality: 'Clear, articulate, precise female narrator for training, courses, and corporate films.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Namaste! I am Erinome, delivering crisp and professional narration for your creative projects.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_news_reporter',
    styleLabel: 'News Reporter',
    displayName: 'Kore',
    providerVoiceId: 'Kore',
    gender: 'female',
    pitch: 'medium',
    personality: 'Firm, direct, broadcast-standard female anchor voice for news and official briefings.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Namaskar, this is Kore bringing you clear, accurate headlines with broadcast clarity.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_young_energetic',
    styleLabel: 'Young Energetic',
    displayName: 'Leda',
    providerVoiceId: 'Leda',
    gender: 'female',
    pitch: 'high',
    personality: 'Youthful, vibrant, energetic female voice great for reels, lifestyle, and shorts.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Hey everyone! I am Leda. Bright, natural, and ready to give your reels a fresh modern voice.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_emotional_storyteller',
    styleLabel: 'Emotional Storyteller',
    displayName: 'Vindemiatrix',
    providerVoiceId: 'Vindemiatrix',
    gender: 'female',
    pitch: 'medium',
    personality: 'Gentle, mild, deeply empathetic female tone for emotional narration and heartfelt stories.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Har kahani ke peeche ek ehsaas hota hai. I am Vindemiatrix, bringing heart to every line.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_friendly_conversational',
    styleLabel: 'Friendly Conversational',
    displayName: 'Callirrhoe',
    providerVoiceId: 'Callirrhoe',
    gender: 'female',
    pitch: 'medium',
    personality: 'Easy-going, relaxed, approachable female tone ideal for friendly guides and vlogs.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Hi! Main hoon Callirrhoe. Let us walk through your next project together in a friendly tone.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_powerful_advertisement',
    styleLabel: 'Powerful Advertisement',
    displayName: 'Despina',
    providerVoiceId: 'Despina',
    gender: 'female',
    pitch: 'medium',
    personality: 'Smooth, mellow, polished female voiceover ideal for marketing ads and brand campaigns.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Discover effortless creativity with Vizora Studio. Where bold ideas sound extraordinary.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_mature_indian_voice',
    styleLabel: 'Mature Indian Voice',
    displayName: 'Gacrux',
    providerVoiceId: 'Gacrux',
    gender: 'female',
    pitch: 'medium',
    personality: 'Mature, authoritative, reassuring female voice crafted for Indian presentations and advisories.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Namaskar, main hoon Gacrux. Vishwasniya aur spast aawaz ke saath aapke sandesh ke liye.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_romantic_voice',
    styleLabel: 'Romantic Voice',
    displayName: 'Achernar',
    providerVoiceId: 'Achernar',
    gender: 'female',
    pitch: 'high',
    personality: 'Soft, calm, soothing, and tender female tone perfect for romantic lines and poetry.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Take a slow breath and listen. This is Achernar, bringing calm and warmth to every word.',
    provider: 'google-gemini-tts',
  },
  {
    id: 'female_documentary_narrator',
    styleLabel: 'Documentary Narrator',
    displayName: 'Aoede',
    providerVoiceId: 'Aoede',
    gender: 'female',
    pitch: 'medium',
    personality: 'Poised, light, engaging female narrator ideal for travel, culture, and documentary stories.',
    supportedLanguages: ['Hindi', 'English', 'Hinglish'],
    sampleText: 'Welcome aboard. I am Aoede, guiding you through stories of culture, science, and creativity.',
    provider: 'google-gemini-tts',
  },
];

export const MALE_VOICE_ACTORS = VIZORA_20_VOICE_ACTORS.filter((v) => v.gender === 'male');
export const FEMALE_VOICE_ACTORS = VIZORA_20_VOICE_ACTORS.filter((v) => v.gender === 'female');
export const VALID_PROVIDER_VOICE_IDS = VIZORA_20_VOICE_ACTORS.map((v) => v.providerVoiceId);

export function findVoiceActorById(id?: string | null): VoiceActorProfile | undefined {
  if (!id) return undefined;
  return VIZORA_20_VOICE_ACTORS.find((v) => v.id === id);
}

export function findVoiceActorByProviderId(voiceId?: string | null): VoiceActorProfile | undefined {
  if (!voiceId) return undefined;
  const normalized = voiceId.trim().toLowerCase();
  return VIZORA_20_VOICE_ACTORS.find(
    (v) => v.providerVoiceId.toLowerCase() === normalized || v.displayName.toLowerCase() === normalized
  );
}

export function findDeliveryStyleById(id?: string | null): VoiceDeliveryStyle | undefined {
  if (!id) return undefined;
  const normalized = id.trim().toLowerCase();
  return VOICE_DELIVERY_STYLES.find(
    (s) => s.id === normalized || s.label.toLowerCase() === normalized
  );
}

export function findMusicPresetById(id?: string | null): MusicPreset | undefined {
  if (!id) return undefined;
  const normalized = id.trim().toLowerCase();
  return MUSIC_PRESETS.find(
    (p) => p.id === normalized || p.label.toLowerCase() === normalized
  );
}

export function findLyriaModelById(id?: string | null): LyriaModelOption | undefined {
  if (!id) return undefined;
  return LYRIA_MODELS.find((m) => m.id === id);
}
