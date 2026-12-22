/**
 * Server-side Tier 2 Alternative TTS Providers.
 * Strictly uses official APIs ONLY when their respective server-side keys
 * are configured in environment secrets. Never exposes keys to the browser
 * and never returns fake/placeholder audio.
 */

export type AlternativeTtsProviderId = 'elevenlabs' | 'google_cloud_tts' | 'openai_tts';

export interface FallbackTtsResult {
  provider: AlternativeTtsProviderId;
  providerLabel: string;
  model: string;
  audioBuffer: Buffer;
  mimeType: string;
  voiceId: string;
}

export function getConfiguredAlternativeTtsProviders(): AlternativeTtsProviderId[] {
  const list: AlternativeTtsProviderId[] = [];
  if ((process.env.ELEVENLABS_API_KEY || '').trim().length > 10) {
    list.push('elevenlabs');
  }
  if ((process.env.GOOGLE_TTS_API_KEY || '').trim().length > 10) {
    list.push('google_cloud_tts');
  }
  if ((process.env.OPENAI_API_KEY || '').trim().length > 10) {
    list.push('openai_tts');
  }
  return list;
}

function mapLanguageCode(language: string): string {
  const lower = (language || '').toLowerCase();
  if (lower.includes('hindi') || lower.includes('hinglish')) {
    return 'hi-IN';
  }
  return 'en-IN';
}

async function synthesizeWithElevenLabs(params: {
  text: string;
  gender: 'male' | 'female';
  language: string;
}): Promise<FallbackTtsResult> {
  const apiKey = (process.env.ELEVENLABS_API_KEY || '').trim();
  const maleVoice = (process.env.ELEVENLABS_MALE_VOICE_ID || 'pNInz6obpgDQGcFmaJgB').trim(); // Adam
  const femaleVoice = (process.env.ELEVENLABS_FEMALE_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL').trim(); // Sarah
  const voiceId = params.gender === 'male' ? maleVoice : femaleVoice;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: params.text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`ElevenLabs HTTP ${resp.status}: ${errBody.slice(0, 220)}`);
    }
    const audioBuffer = Buffer.from(await resp.arrayBuffer());
    if (audioBuffer.length < 200) {
      throw new Error('ElevenLabs returned empty audio.');
    }
    return {
      provider: 'elevenlabs',
      providerLabel: 'ElevenLabs Multilingual v2',
      model: 'eleven_multilingual_v2',
      audioBuffer,
      mimeType: 'audio/mpeg',
      voiceId,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithGoogleCloudTts(params: {
  text: string;
  gender: 'male' | 'female';
  language: string;
}): Promise<FallbackTtsResult> {
  const apiKey = (process.env.GOOGLE_TTS_API_KEY || '').trim();
  const langCode = mapLanguageCode(params.language);
  const voiceName =
    langCode === 'hi-IN'
      ? params.gender === 'male'
        ? 'hi-IN-Neural2-B'
        : 'hi-IN-Neural2-A'
      : params.gender === 'male'
      ? 'en-IN-Neural2-B'
      : 'en-IN-Neural2-A';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const resp = await fetch(
      `https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: { text: params.text },
          voice: {
            languageCode: langCode,
            name: voiceName,
            ssmlGender: params.gender === 'male' ? 'MALE' : 'FEMALE',
          },
          audioConfig: {
            audioEncoding: 'MP3',
          },
        }),
        signal: controller.signal,
      }
    );
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`Google Cloud TTS HTTP ${resp.status}: ${errBody.slice(0, 220)}`);
    }
    const data: any = await resp.json();
    if (!data?.audioContent) {
      throw new Error('Google Cloud TTS returned no audio content.');
    }
    return {
      provider: 'google_cloud_tts',
      providerLabel: 'Google Cloud Neural2 TTS',
      model: voiceName,
      audioBuffer: Buffer.from(data.audioContent, 'base64'),
      mimeType: 'audio/mpeg',
      voiceId: voiceName,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithOpenAiTts(params: {
  text: string;
  gender: 'male' | 'female';
}): Promise<FallbackTtsResult> {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  const voice = params.gender === 'male' ? 'onyx' : 'nova';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const resp = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        voice,
        input: params.text,
        response_format: 'mp3',
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      throw new Error(`OpenAI TTS HTTP ${resp.status}: ${errBody.slice(0, 220)}`);
    }
    const audioBuffer = Buffer.from(await resp.arrayBuffer());
    if (audioBuffer.length < 200) {
      throw new Error('OpenAI TTS returned empty audio.');
    }
    return {
      provider: 'openai_tts',
      providerLabel: 'OpenAI TTS',
      model: 'gpt-4o-mini-tts',
      audioBuffer,
      mimeType: 'audio/mpeg',
      voiceId: voice,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function tryAlternativeTtsProviders(params: {
  text: string;
  gender: 'male' | 'female';
  language: string;
}): Promise<{ ok: true; result: FallbackTtsResult } | { ok: false; configured: AlternativeTtsProviderId[]; errors: string[] }> {
  const configured = getConfiguredAlternativeTtsProviders();
  if (configured.length === 0) {
    return { ok: false, configured: [], errors: [] };
  }

  const errors: string[] = [];
  for (const provider of configured) {
    try {
      if (provider === 'elevenlabs') {
        const result = await synthesizeWithElevenLabs(params);
        return { ok: true, result };
      }
      if (provider === 'google_cloud_tts') {
        const result = await synthesizeWithGoogleCloudTts(params);
        return { ok: true, result };
      }
      if (provider === 'openai_tts') {
        const result = await synthesizeWithOpenAiTts(params);
        return { ok: true, result };
      }
    } catch (err: any) {
      errors.push(`${provider}: ${String(err?.message || err).slice(0, 200)}`);
    }
  }
  return { ok: false, configured, errors };
}
