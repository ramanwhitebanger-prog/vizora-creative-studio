// @ts-nocheck — Deno Supabase Edge Function runtime
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

const MODEL_CAPABILITIES: Record<
  string,
  {
    name: string;
    supportsSpeed: boolean;
    supportsStability: boolean;
    supportsSimilarityBoost: boolean;
    supportsStyle: boolean;
    supportsSpeakerBoost: boolean;
  }
> = {
  eleven_multilingual_v2: {
    name: 'Eleven Multilingual v2 (Hindi / Hinglish / English)',
    supportsSpeed: true,
    supportsStability: true,
    supportsSimilarityBoost: true,
    supportsStyle: true,
    supportsSpeakerBoost: true,
  },
  eleven_flash_v2_5: {
    name: 'Eleven Flash v2.5 (Ultra Low Latency)',
    supportsSpeed: true,
    supportsStability: true,
    supportsSimilarityBoost: true,
    supportsStyle: false,
    supportsSpeakerBoost: false,
  },
  eleven_turbo_v2_5: {
    name: 'Eleven Turbo v2.5 (Balanced Speed & Quality)',
    supportsSpeed: true,
    supportsStability: true,
    supportsSimilarityBoost: true,
    supportsStyle: false,
    supportsSpeakerBoost: true,
  },
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const elevenLabsKey = Deno.env.get('ELEVENLABS_API_KEY') || '';
    const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ success: false, error: 'Supabase environment secrets are missing.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!jwt) {
      return jsonResponse({ success: false, error: 'Authentication required.' }, 401);
    }

    const supaAdmin = createClient(supabaseUrl, serviceRoleKey);
    const { data: userData, error: userErr } = await supaAdmin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return jsonResponse({ success: false, error: 'Invalid or expired user session.' }, 401);
    }
    const userId = userData.user.id;
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'tts');

    if (action === 'voices') {
      if (!elevenLabsKey) {
        return jsonResponse(
          {
            success: false,
            status: 'configuration_required',
            error: 'ELEVENLABS_API_KEY is not configured in Supabase Edge Function Secrets.',
          },
          503
        );
      }
      const upstream = await fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': elevenLabsKey },
      });
      if (!upstream.ok) {
        const msg = await upstream.text();
        return jsonResponse({ success: false, error: `ElevenLabs error (${upstream.status}): ${msg}` }, upstream.status);
      }
      const data = await upstream.json();
      return jsonResponse({ success: true, voices: data.voices || [] });
    }

    if (action === 'script') {
      const businessName = String(body.businessName || '').trim();
      const productOrService = String(body.productOrService || '').trim();
      const targetAudience = String(body.targetAudience || '').trim();
      const language = String(body.language || 'Hinglish').trim();
      const duration = String(body.duration || '30s').trim();
      const adStyle = String(body.adStyle || 'AIDA').trim();

      if (!businessName || !productOrService || !targetAudience) {
        return jsonResponse(
          { success: false, error: 'Business Name, Product/Service, and Target Audience are required.' },
          400
        );
      }
      if (!geminiKey) {
        return jsonResponse(
          { success: false, status: 'configuration_required', error: 'GEMINI_API_KEY secret missing in Edge Function.' },
          503
        );
      }

      const promptText = `Write a spoken advertisement voiceover script ONLY (clean plain spoken dialogue ready for Text-to-Speech without stage directions or bracketed sound notes) using the ${adStyle} framework.
Business Name: ${businessName}
Product/Service: ${productOrService}
Target Audience: ${targetAudience}
Language: ${language}
Target Video Duration: ${duration}
Keep pacing natural and matching ${duration}.`;

      const geminiResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: promptText }] }],
          }),
        }
      );

      const geminiData = await geminiResp.json().catch(() => ({}));
      const script = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!geminiResp.ok || !script.trim()) {
        return jsonResponse({ success: false, error: geminiData?.error?.message || 'Script generation failed.' }, 502);
      }
      return jsonResponse({ success: true, script: script.trim() });
    }

    // Default Action: ElevenLabs TTS + Supabase Storage + History Persistence
    const text = String(body.text || '').trim();
    const voiceId = String(body.voiceId || '21m00Tcm4TlvDq8ikWAM').trim();
    const voiceName = String(body.voiceName || 'Rachel').trim();
    const voiceGender = ['female', 'male', 'neutral'].includes(String(body.voiceGender))
      ? String(body.voiceGender)
      : 'female';
    const language = ['Hindi', 'English', 'Hinglish'].includes(String(body.language))
      ? String(body.language)
      : 'English';
    const modelId = MODEL_CAPABILITIES[String(body.modelId)] ? String(body.modelId) : 'eleven_multilingual_v2';
    const caps = MODEL_CAPABILITIES[modelId];
    const requestId = body.requestId ? String(body.requestId) : `audio_${Date.now()}`;

    if (!text) {
      return jsonResponse({ success: false, error: 'Text cannot be empty.' }, 400);
    }
    if (text.length > 5000) {
      return jsonResponse({ success: false, error: 'Text exceeds maximum 5000 characters.' }, 400);
    }

    if (!elevenLabsKey) {
      return jsonResponse(
        {
          success: false,
          status: 'configuration_required',
          error: 'ELEVENLABS_API_KEY is not configured in Supabase Edge Function Secrets.',
        },
        503
      );
    }

    // Reserve credit atomically via DB RPC if present
    let creditCost = 1;
    let creditsBalance: number | undefined;
    const { data: deductRows } = await supaAdmin.rpc('deduct_credits_atomic', {
      p_user_id: userId,
      p_amount: creditCost,
      p_tool_name: 'Vizora AI Audio Studio (TTS)',
      p_description: `ElevenLabs ${language} voiceover (${voiceName})`,
      p_request_id: requestId,
    });
    if (Array.isArray(deductRows) && deductRows[0]) {
      const r = deductRows[0];
      creditsBalance = Number(r.balance_after);
      if (r.bypassed) creditCost = 0;
      if (!r.ok) {
        return jsonResponse(
          { success: false, error: r.error_message || 'Insufficient credits.', creditsBalance },
          402
        );
      }
    }

    const rawSettings = (body.voiceSettings || {}) as Record<string, unknown>;
    const voiceSettingsPayload: Record<string, number | boolean> = {};
    if (caps.supportsStability && rawSettings.stability !== undefined) {
      voiceSettingsPayload.stability = Math.min(1, Math.max(0, Number(rawSettings.stability)));
    }
    if (caps.supportsSimilarityBoost && rawSettings.similarityBoost !== undefined) {
      voiceSettingsPayload.similarity_boost = Math.min(1, Math.max(0, Number(rawSettings.similarityBoost)));
    }
    if (caps.supportsStyle && rawSettings.style !== undefined) {
      voiceSettingsPayload.style = Math.min(1, Math.max(0, Number(rawSettings.style)));
    }
    if (caps.supportsSpeakerBoost && rawSettings.useSpeakerBoost !== undefined) {
      voiceSettingsPayload.use_speaker_boost = Boolean(rawSettings.useSpeakerBoost);
    }
    if (caps.supportsSpeed && rawSettings.speed !== undefined) {
      voiceSettingsPayload.speed = Math.min(1.2, Math.max(0.7, Number(rawSettings.speed)));
    }

    const elevenResp = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': elevenLabsKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: modelId,
          voice_settings: voiceSettingsPayload,
        }),
      }
    );

    if (!elevenResp.ok) {
      const errText = await elevenResp.text();
      if (creditCost > 0) {
        await supaAdmin.rpc('refund_credits_atomic', {
          p_user_id: userId,
          p_amount: creditCost,
          p_tool_name: 'Vizora AI Audio Studio (TTS)',
          p_description: `Auto-refund: ElevenLabs HTTP ${elevenResp.status}`,
          p_request_id: requestId,
        });
      }
      return jsonResponse(
        {
          success: false,
          status: elevenResp.status === 429 ? 'rate_limited' : 'api_error',
          error: `ElevenLabs API error (${elevenResp.status}): ${errText}`,
          refunded: creditCost > 0,
        },
        elevenResp.status === 429 ? 429 : 502
      );
    }

    const audioBytes = new Uint8Array(await elevenResp.arrayBuffer());
    if (audioBytes.byteLength < 100) {
      return jsonResponse({ success: false, error: 'ElevenLabs returned empty audio output.' }, 502);
    }

    const storagePath = `${userId}/${Date.now()}_${voiceId.replace(/[^a-zA-Z0-9_-]/g, '')}.mp3`;
    let storageUrl = '';
    const { error: uploadErr } = await supaAdmin.storage
      .from('vizora-audio')
      .upload(storagePath, audioBytes, {
        contentType: 'audio/mpeg',
        upsert: true,
      });

    if (!uploadErr) {
      const { data: pubData } = supaAdmin.storage.from('vizora-audio').getPublicUrl(storagePath);
      storageUrl = pubData?.publicUrl || '';
    }

    const audioDataUrl = `data:audio/mpeg;base64,${uint8ArrayToBase64(audioBytes)}`;
    const persistedUrl = storageUrl || audioDataUrl;

    const { data: insertedRow } = await supaAdmin
      .from('ai_audio_history')
      .insert({
        user_id: userId,
        original_text: text,
        voice_id: voiceId,
        voice_name: voiceName,
        voice_gender: voiceGender,
        language,
        model_id: modelId,
        voice_settings: voiceSettingsPayload,
        audio_url: persistedUrl,
        storage_path: uploadErr ? null : storagePath,
        bucket_name: 'vizora-audio',
        credits_used: creditCost,
      })
      .select('*')
      .maybeSingle();

    return jsonResponse({
      success: true,
      audioDataUrl,
      storageUrl: storageUrl || undefined,
      storagePath: uploadErr ? undefined : storagePath,
      historyRecord: insertedRow || undefined,
      creditsUsed: creditCost,
      creditsBalance,
    });
  } catch (err: any) {
    return jsonResponse({ success: false, error: err?.message || 'Unexpected Edge Function error.' }, 500);
  }
});
