export type FreeTtsGender = 'female' | 'male';
export type FreeTtsLanguage = 'English' | 'Hindi' | 'Hinglish';

export interface FreeTtsVoiceOption {
  id: string;
  displayName: string;
  gender: FreeTtsGender;
  accent: 'US' | 'UK' | 'IN';
  roleLabel: string;
  /** Unique speaker ID in Kokoro-82M multi-lang v1.0 for English synthesis */
  enSpeakerId: number;
  /** Native Hindi neural speaker ID in Kokoro-82M multi-lang v1.0 (31=hf_alpha, 32=hf_beta, 33=hm_omega, 34=hm_psi) */
  hiSpeakerId: number;
  /** Subtle formant/pitch multiplier applied via ffmpeg for distinct vocal identity in Hindi/Hinglish */
  hiPitchRatio: number;
  /** Subtle EQ profile for speaker character differentiation */
  eqFilter: string;
  /** Natural rate adjustment */
  baseSpeed: number;
  sampleText: string;
}

export interface FreeTtsStyleOption {
  id: string;
  label: string;
  speedMultiplier: number;
  pitchRatio: number;
  ffmpegFilter: string;
  description: string;
}

export const FREE_TTS_LANGUAGES: Array<{
  id: FreeTtsLanguage;
  label: string;
  bcp47: string;
  hint: string;
}> = [
  {
    id: 'English',
    label: 'English',
    bcp47: 'en-US',
    hint: '20 distinct neural voices (US & UK English)',
  },
  {
    id: 'Hindi',
    label: 'Hindi (हिंदी)',
    bcp47: 'hi-IN',
    hint: 'Devanagari Hindi G2P + 4 neural Hindi base speakers tuned into 20 profiles',
  },
  {
    id: 'Hinglish',
    label: 'Hinglish (Hindi + English)',
    bcp47: 'hi-IN',
    hint: 'Code-switched Roman Hindi & Devanagari mixed with English words',
  },
];

export const FREE_TTS_STYLES: FreeTtsStyleOption[] = [
  {
    id: 'natural',
    label: 'Natural Studio Narrator',
    speedMultiplier: 1.0,
    pitchRatio: 1.0,
    ffmpegFilter: 'highpass=f=70,equalizer=f=3200:width_type=o:width=1.2:g=1.5',
    description: 'Balanced, clear studio voiceover.',
  },
  {
    id: 'friendly',
    label: 'Friendly & Warm Creator',
    speedMultiplier: 1.02,
    pitchRatio: 1.015,
    ffmpegFilter: 'highpass=f=80,equalizer=f=2400:width_type=o:width=1.3:g=2.2,equalizer=f=220:width_type=o:width=1.2:g=1.2',
    description: 'Bright, approachable tone for tutorials and explainers.',
  },
  {
    id: 'energetic',
    label: 'Energetic YouTube & Reels Promo',
    speedMultiplier: 1.12,
    pitchRatio: 1.03,
    ffmpegFilter: 'highpass=f=90,equalizer=f=4000:width_type=o:width=1.2:g=3.0,acompressor=threshold=-18dB:ratio=3:attack=5:release=60',
    description: 'Fast, punchy delivery for ads, Shorts, and Reels.',
  },
  {
    id: 'calm',
    label: 'Calm Documentary & Meditation',
    speedMultiplier: 0.88,
    pitchRatio: 0.985,
    ffmpegFilter: 'highpass=f=60,lowpass=f=9500,equalizer=f=180:width_type=o:width=1.3:g=2.0',
    description: 'Relaxed pacing with warm low-mid presence.',
  },
  {
    id: 'news',
    label: 'Crisp News & Corporate Anchor',
    speedMultiplier: 1.04,
    pitchRatio: 0.995,
    ffmpegFilter: 'highpass=f=85,equalizer=f=2800:width_type=o:width=1.0:g=2.5,acompressor=threshold=-16dB:ratio=3.5:attack=4:release=50',
    description: 'Authoritative, articulate broadcast clarity.',
  },
  {
    id: 'podcast',
    label: 'Warm Podcast Host',
    speedMultiplier: 0.96,
    pitchRatio: 0.99,
    ffmpegFilter: 'highpass=f=65,equalizer=f=160:width_type=o:width=1.2:g=2.8,equalizer=f=3500:width_type=o:width=1.4:g=1.5,acompressor=threshold=-20dB:ratio=2.5:attack=8:release=90',
    description: 'Intimate close-mic broadcast warmth.',
  },
  {
    id: 'cinematic',
    label: 'Cinematic Trailer & Storytelling',
    speedMultiplier: 0.86,
    pitchRatio: 0.96,
    ffmpegFilter: 'highpass=f=55,equalizer=f=120:width_type=o:width=1.2:g=3.5,equalizer=f=3000:width_type=o:width=1.3:g=2.0,acompressor=threshold=-18dB:ratio=4:attack=6:release=100',
    description: 'Deep, dramatic pacing with resonant bass.',
  },
];

// 10 Female + 10 Male voices backed by Kokoro-82M v1.0 (Apache 2.0)
// English uses 20 distinct neural speaker embeddings (IDs 0–9, 11–19, 20–27).
// Hindi/Hinglish uses Kokoro's 4 native Hindi neural speakers (31=hf_alpha, 32=hf_beta, 33=hm_omega, 34=hm_psi)
// with calibrated pitch/EQ differentiation across all 20 profiles.
export const FREE_TTS_VOICES: FreeTtsVoiceOption[] = [
  // ---- 10 Female Voices ----
  {
    id: 'af_heart',
    displayName: 'Aanya (Heart)',
    gender: 'female',
    accent: 'IN',
    roleLabel: 'Warm Studio Lead',
    enSpeakerId: 3, // af_heart
    hiSpeakerId: 31, // hf_alpha
    hiPitchRatio: 1.0,
    eqFilter: 'equalizer=f=3000:width_type=o:width=1.2:g=1.0',
    baseSpeed: 1.0,
    sampleText: 'Welcome to Vizora Creative Studio. Your free voiceover is ready.',
  },
  {
    id: 'af_bella',
    displayName: 'Kavya (Bella)',
    gender: 'female',
    accent: 'US',
    roleLabel: 'Bright Conversational',
    enSpeakerId: 2, // af_bella
    hiSpeakerId: 32, // hf_beta
    hiPitchRatio: 1.02,
    eqFilter: 'equalizer=f=3800:width_type=o:width=1.2:g=1.8',
    baseSpeed: 1.02,
    sampleText: 'Hi! I am Kavya, a bright and natural voice for reels and ads.',
  },
  {
    id: 'af_aoede',
    displayName: 'Priya (Aoede)',
    gender: 'female',
    accent: 'IN',
    roleLabel: 'Clear Explainer',
    enSpeakerId: 1, // af_aoede
    hiSpeakerId: 31, // hf_alpha
    hiPitchRatio: 0.975,
    eqFilter: 'equalizer=f=2200:width_type=o:width=1.3:g=1.4',
    baseSpeed: 0.99,
    sampleText: 'Hello, I am Priya. Let us create something remarkable together.',
  },
  {
    id: 'af_kore',
    displayName: 'Diya (Kore)',
    gender: 'female',
    accent: 'US',
    roleLabel: 'Crisp Narration',
    enSpeakerId: 5, // af_kore
    hiSpeakerId: 32, // hf_beta
    hiPitchRatio: 0.96,
    eqFilter: 'equalizer=f=2800:width_type=o:width=1.1:g=2.0',
    baseSpeed: 1.0,
    sampleText: 'Welcome. I am Diya, ready to narrate your next studio project.',
  },
  {
    id: 'af_sarah',
    displayName: 'Neha (Sarah)',
    gender: 'female',
    accent: 'US',
    roleLabel: 'Soft Storytelling',
    enSpeakerId: 9, // af_sarah
    hiSpeakerId: 31, // hf_alpha
    hiPitchRatio: 1.035,
    eqFilter: 'equalizer=f=200:width_type=o:width=1.2:g=1.2,equalizer=f=4200:width_type=o:width=1.3:g=1.0',
    baseSpeed: 0.95,
    sampleText: 'Hi, I am Neha. Perfect for calm stories and gentle narration.',
  },
  {
    id: 'af_nova',
    displayName: 'Meera (Nova)',
    gender: 'female',
    accent: 'US',
    roleLabel: 'Modern Brand Promo',
    enSpeakerId: 7, // af_nova
    hiSpeakerId: 32, // hf_beta
    hiPitchRatio: 1.04,
    eqFilter: 'equalizer=f=4500:width_type=o:width=1.2:g=2.2',
    baseSpeed: 1.04,
    sampleText: 'Hey creators! I am Meera, bringing fresh energy to every brand story.',
  },
  {
    id: 'af_nicole',
    displayName: 'Riya (Nicole)',
    gender: 'female',
    accent: 'US',
    roleLabel: 'Intimate Podcast',
    enSpeakerId: 6, // af_nicole
    hiSpeakerId: 31, // hf_alpha
    hiPitchRatio: 0.94,
    eqFilter: 'equalizer=f=190:width_type=o:width=1.2:g=2.2',
    baseSpeed: 0.94,
    sampleText: 'This is Riya, tuned for smooth podcasts and documentary scripts.',
  },
  {
    id: 'af_sky',
    displayName: 'Anjali (Sky)',
    gender: 'female',
    accent: 'US',
    roleLabel: 'Youthful Reels Hook',
    enSpeakerId: 10, // af_sky
    hiSpeakerId: 32, // hf_beta
    hiPitchRatio: 1.06,
    eqFilter: 'equalizer=f=3600:width_type=o:width=1.2:g=2.0',
    baseSpeed: 1.06,
    sampleText: 'Hey everyone, I am Anjali! Let us make your short video stand out.',
  },
  {
    id: 'bf_emma',
    displayName: 'Tanya (Emma)',
    gender: 'female',
    accent: 'UK',
    roleLabel: 'Polished Editorial (UK)',
    enSpeakerId: 21, // bf_emma
    hiSpeakerId: 31, // hf_alpha
    hiPitchRatio: 0.985,
    eqFilter: 'equalizer=f=2600:width_type=o:width=1.1:g=1.6',
    baseSpeed: 0.98,
    sampleText: 'Good day, I am Tanya. Clear, poised narration for premium brands.',
  },
  {
    id: 'bf_alice',
    displayName: 'Sonia (Alice)',
    gender: 'female',
    accent: 'UK',
    roleLabel: 'News & E-Learning (UK)',
    enSpeakerId: 20, // bf_alice
    hiSpeakerId: 32, // hf_beta
    hiPitchRatio: 0.99,
    eqFilter: 'equalizer=f=3100:width_type=o:width=1.2:g=1.9',
    baseSpeed: 1.01,
    sampleText: 'I am Sonia, crafted for training courses, guides, and news briefs.',
  },

  // ---- 10 Male Voices ----
  {
    id: 'am_adam',
    displayName: 'Aarav (Adam)',
    gender: 'male',
    accent: 'IN',
    roleLabel: 'Confident Studio Lead',
    enSpeakerId: 11, // am_adam
    hiSpeakerId: 33, // hm_omega
    hiPitchRatio: 1.0,
    eqFilter: 'equalizer=f=150:width_type=o:width=1.2:g=1.2',
    baseSpeed: 1.0,
    sampleText: 'Welcome to Vizora Creative Studio. Natural speech with zero API cost.',
  },
  {
    id: 'am_michael',
    displayName: 'Rohan (Michael)',
    gender: 'male',
    accent: 'US',
    roleLabel: 'Warm Explainer',
    enSpeakerId: 16, // am_michael
    hiSpeakerId: 34, // hm_psi
    hiPitchRatio: 0.98,
    eqFilter: 'equalizer=f=200:width_type=o:width=1.2:g=1.8,equalizer=f=2800:width_type=o:width=1.2:g=1.2',
    baseSpeed: 0.99,
    sampleText: 'Hello, I am Rohan. Clear and engaging narration for your videos.',
  },
  {
    id: 'am_fenrir',
    displayName: 'Kabir (Fenrir)',
    gender: 'male',
    accent: 'US',
    roleLabel: 'Deep Documentary',
    enSpeakerId: 14, // am_fenrir
    hiSpeakerId: 33, // hm_omega
    hiPitchRatio: 0.93,
    eqFilter: 'equalizer=f=120:width_type=o:width=1.2:g=3.0',
    baseSpeed: 0.93,
    sampleText: 'I am Kabir. Deep, resonant voice crafted for cinematic storytelling.',
  },
  {
    id: 'am_puck',
    displayName: 'Vihaan (Puck)',
    gender: 'male',
    accent: 'US',
    roleLabel: 'Energetic Creator',
    enSpeakerId: 18, // am_puck
    hiSpeakerId: 34, // hm_psi
    hiPitchRatio: 1.045,
    eqFilter: 'equalizer=f=3600:width_type=o:width=1.2:g=2.4',
    baseSpeed: 1.06,
    sampleText: 'What is up creators! I am Vihaan, built for high-energy reels.',
  },
  {
    id: 'am_liam',
    displayName: 'Arjun (Liam)',
    gender: 'male',
    accent: 'US',
    roleLabel: 'Friendly Tech Host',
    enSpeakerId: 15, // am_liam
    hiSpeakerId: 33, // hm_omega
    hiPitchRatio: 1.025,
    eqFilter: 'equalizer=f=2900:width_type=o:width=1.2:g=1.6',
    baseSpeed: 1.02,
    sampleText: 'Hi, I am Arjun. Ready to host your tech reviews and tutorials.',
  },
  {
    id: 'am_onyx',
    displayName: 'Vikram (Onyx)',
    gender: 'male',
    accent: 'US',
    roleLabel: 'Bold Trailer & Ad',
    enSpeakerId: 17, // am_onyx
    hiSpeakerId: 34, // hm_psi
    hiPitchRatio: 0.915,
    eqFilter: 'equalizer=f=110:width_type=o:width=1.2:g=3.2,equalizer=f=2600:width_type=o:width=1.2:g=1.5',
    baseSpeed: 0.92,
    sampleText: 'I am Vikram. Bold authority for commercials, promos, and trailers.',
  },
  {
    id: 'am_eric',
    displayName: 'Dev (Eric)',
    gender: 'male',
    accent: 'US',
    roleLabel: 'Clear Business Guide',
    enSpeakerId: 13, // am_eric
    hiSpeakerId: 33, // hm_omega
    hiPitchRatio: 0.965,
    eqFilter: 'equalizer=f=2400:width_type=o:width=1.2:g=1.5',
    baseSpeed: 1.0,
    sampleText: 'Hello, I am Dev. Articulated pacing for presentations and training.',
  },
  {
    id: 'bm_george',
    displayName: 'Siddharth (George)',
    gender: 'male',
    accent: 'UK',
    roleLabel: 'Classic Broadcast (UK)',
    enSpeakerId: 26, // bm_george
    hiSpeakerId: 34, // hm_psi
    hiPitchRatio: 0.95,
    eqFilter: 'equalizer=f=170:width_type=o:width=1.2:g=2.0,equalizer=f=3000:width_type=o:width=1.2:g=1.2',
    baseSpeed: 0.96,
    sampleText: 'Good evening, I am Siddharth. Classic tone for journalism and books.',
  },
  {
    id: 'bm_daniel',
    displayName: 'Karan (Daniel)',
    gender: 'male',
    accent: 'UK',
    roleLabel: 'News Anchor (UK)',
    enSpeakerId: 24, // bm_daniel
    hiSpeakerId: 33, // hm_omega
    hiPitchRatio: 1.01,
    eqFilter: 'equalizer=f=3200:width_type=o:width=1.1:g=2.0',
    baseSpeed: 1.03,
    sampleText: 'This is Karan bringing crisp clarity to news and product updates.',
  },
  {
    id: 'bm_lewis',
    displayName: 'Nikhil (Lewis)',
    gender: 'male',
    accent: 'UK',
    roleLabel: 'Calm Audiobook (UK)',
    enSpeakerId: 27, // bm_lewis
    hiSpeakerId: 34, // hm_psi
    hiPitchRatio: 0.97,
    eqFilter: 'equalizer=f=180:width_type=o:width=1.3:g=1.5',
    baseSpeed: 0.94,
    sampleText: 'I am Nikhil, ideal for long-form stories and peaceful narration.',
  },
];

const LEGACY_VOICE_ALIASES: Record<string, string> = {
  kore: 'af_kore',
  zephyr: 'af_bella',
  aoede: 'af_aoede',
  puck: 'am_puck',
  charon: 'am_onyx',
  fenrir: 'am_fenrir',
  alpha: 'af_heart',
  beta: 'af_bella',
  omega: 'am_adam',
  psi: 'am_michael',
};

export function normalizeFreeTtsLanguage(raw: unknown): FreeTtsLanguage {
  const s = String(raw || '').toLowerCase();
  if (s.includes('hinglish') || s.includes('bilingual')) return 'Hinglish';
  if (s.includes('hindi') || s.includes('हिंदी') || s === 'hi' || s === 'hi-in') return 'Hindi';
  return 'English';
}

export function findFreeTtsVoice(raw: unknown): FreeTtsVoiceOption | null {
  const q = String(raw || '').trim().toLowerCase();
  if (!q) return FREE_TTS_VOICES[0];
  const alias = LEGACY_VOICE_ALIASES[q] || q;
  return (
    FREE_TTS_VOICES.find(
      (v) => v.id.toLowerCase() === alias || v.displayName.toLowerCase() === q
    ) || null
  );
}

export function findFreeTtsStyle(raw: unknown): FreeTtsStyleOption {
  const q = String(raw || '').trim().toLowerCase();
  if (!q) return FREE_TTS_STYLES[0];
  const exact = FREE_TTS_STYLES.find((s) => s.id === q || s.label.toLowerCase() === q);
  if (exact) return exact;
  if (q.includes('energet') || q.includes('reel') || q.includes('youtube') || q.includes('ad') || q.includes('promo')) {
    return FREE_TTS_STYLES.find((s) => s.id === 'energetic')!;
  }
  if (q.includes('calm') || q.includes('medit') || q.includes('doc')) {
    return FREE_TTS_STYLES.find((s) => s.id === 'calm')!;
  }
  if (q.includes('news') || q.includes('anchor') || q.includes('corp')) {
    return FREE_TTS_STYLES.find((s) => s.id === 'news')!;
  }
  if (q.includes('podcast') || q.includes('story')) {
    return FREE_TTS_STYLES.find((s) => s.id === 'podcast')!;
  }
  if (q.includes('cinema') || q.includes('dramat') || q.includes('trailer')) {
    return FREE_TTS_STYLES.find((s) => s.id === 'cinematic')!;
  }
  if (q.includes('friend') || q.includes('warm')) {
    return FREE_TTS_STYLES.find((s) => s.id === 'friendly')!;
  }
  return FREE_TTS_STYLES[0];
}
