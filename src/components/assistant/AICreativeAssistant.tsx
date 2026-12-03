import React, { useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Palette,
  Play,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useVizoraStore } from '../../lib/store';
import { CreativeAssistantStep } from '../../types';

interface AICreativeAssistantProps {
  onNavigate?: (tab: string) => void;
}

interface CampaignPlan {
  campaignTitle: string;
  badgeText: string;
  headline: string;
  subheadline: string;
  ctaText: string;
  adCopy: string;
  hashtags: string[];
  imagePrompt: string;
  voiceoverScript: string;
  musicMood: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  colorBg: string;
  colorAccent: string;
}

const QUICK_GOALS = [
  'Create an Instagram advertisement for my jewellery shop',
  'Launch promo reel and poster for an organic skincare brand',
  'Diwali festive discount campaign with Hindi + English voiceover',
  'New fitness coaching YouTube Shorts & banner launch',
];

export const AICreativeAssistant: React.FC<AICreativeAssistantProps> = ({ onNavigate }) => {
  const { user, store, aiTools } = useVizoraStore();
  const [goal, setGoal] = useState('Create an Instagram advertisement for my jewellery shop');
  const [brandName, setBrandName] = useState('Aarav Heritage Jewels');
  const [language, setLanguage] = useState<'English & Hindi' | 'English' | 'Hindi' | 'Hinglish'>('English & Hindi');

  const [planning, setPlanning] = useState(false);
  const [executingAll, setExecutingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const [plan, setPlan] = useState<CampaignPlan | null>(null);
  const [steps, setSteps] = useState<CreativeAssistantStep[]>([]);

  // Collected outputs during workflow execution
  const [generatedAdCopy, setGeneratedAdCopy] = useState('');
  const [generatedImageUrl, setGeneratedImageUrl] = useState('');
  const [generatedVoiceUrl, setGeneratedVoiceUrl] = useState('');

  const costCopy = aiTools.find((t) => t.toolId === 'ai_ad_copy')?.creditCost ?? 1;
  const costImg = aiTools.find((t) => t.toolId === 'ai_image_gen')?.creditCost ?? 3;
  const costVoice = aiTools.find((t) => t.toolId === 'ai_voice_gen')?.creditCost ?? 2;
  const estimatedTotal = costCopy + costImg + costVoice;

  const updateStep = (id: string, patch: Partial<CreativeAssistantStep>) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handlePlanCampaign = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    if (!goal.trim()) {
      setErrorMsg('Please describe your creative campaign goal.');
      return;
    }
    setPlanning(true);
    try {
      const resp = await fetch('/api/assistant/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal: goal.trim(), brandName: brandName.trim(), language }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.success || !data.plan) {
        throw new Error(data.error || 'Could not generate campaign blueprint.');
      }
      const p: CampaignPlan = {
        campaignTitle: data.plan.campaignTitle || `${brandName || 'Brand'} Campaign`,
        badgeText: data.plan.badgeText || 'FEATURED OFFER',
        headline: data.plan.headline || 'NEW COLLECTION DROP',
        subheadline: data.plan.subheadline || 'Limited-time exclusive launch pricing.',
        ctaText: data.plan.ctaText || 'SHOP NOW',
        adCopy: data.plan.adCopy || '',
        hashtags: Array.isArray(data.plan.hashtags) ? data.plan.hashtags : ['#VizoraStudio'],
        imagePrompt: data.plan.imagePrompt || goal,
        voiceoverScript: data.plan.voiceoverScript || goal,
        musicMood: data.plan.musicMood || 'Upbeat Commercial',
        aspectRatio: data.plan.aspectRatio === '9:16' || data.plan.aspectRatio === '16:9' ? data.plan.aspectRatio : '1:1',
        colorBg: data.plan.colorBg || '#0f172a',
        colorAccent: data.plan.colorAccent || '#f59e0b',
      };
      setPlan(p);
      setGeneratedAdCopy('');
      setGeneratedImageUrl('');
      setGeneratedVoiceUrl('');

      setSteps([
        {
          id: 'step_copy',
          title: '1. Generate High-ROAS Ad Copy & Hashtags',
          studio: 'ai-content',
          toolId: 'ai_ad_copy',
          estimatedCredits: costCopy,
          status: 'pending',
        },
        {
          id: 'step_image',
          title: '2. Generate Hero Commercial Visual',
          studio: 'ai-image',
          toolId: 'ai_image_gen',
          estimatedCredits: costImg,
          status: 'pending',
        },
        {
          id: 'step_design',
          title: '3. Assemble Editable Poster in Design Studio',
          studio: 'design',
          estimatedCredits: 0,
          status: 'pending',
        },
        {
          id: 'step_voice',
          title: `4. Synthesize ${language} Voiceover`,
          studio: 'voice',
          toolId: 'ai_voice_gen',
          estimatedCredits: costVoice,
          status: 'pending',
        },
        {
          id: 'step_video',
          title: '5. Assemble Multi-Track Reel in Video Studio',
          studio: 'video',
          estimatedCredits: 0,
          status: 'pending',
        },
      ]);
      setNoticeMsg('Campaign plan ready! Run individual steps or Execute Auto-Pipeline.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Planning failed.');
    } finally {
      setPlanning(false);
    }
  };

  const runSingleStep = async (
    stepId: string,
    override?: { imageUrl?: string; voiceUrl?: string; adCopy?: string }
  ): Promise<{ ok: boolean; imageUrl?: string; voiceUrl?: string; adCopy?: string }> => {
    if (!plan) return { ok: false };
    updateStep(stepId, { status: 'running', errorMessage: undefined });

    try {
      if (stepId === 'step_copy') {
        const resp = await fetch('/api/ai/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tool: 'ad_copy',
            toolId: 'ai_ad_copy',
            toolName: 'Advertisement Copy Generator',
            prompt: `${plan.campaignTitle} for ${brandName}. Headline: ${plan.headline}. Goal: ${goal}`,
            language,
            userId: user.id,
            userEmail: user.email,
            userName: user.name,
            clientBalance: user.aiCreditsBalance,
          }),
        });
        const data = await resp.json();
        if (typeof data.creditsBalance === 'number') {
          store.syncCreditsFromServer(data.creditsBalance);
        }
        if (data.historyItem) store.addGenerationHistory(data.historyItem);
        if (!resp.ok || !data.success) throw new Error(data.error || 'Ad copy generation failed.');
        setGeneratedAdCopy(data.result);
        updateStep(stepId, { status: 'completed', outputText: data.result });
        return { ok: true, adCopy: data.result };
      }

      if (stepId === 'step_image') {
        const resp = await fetch('/api/ai/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: plan.imagePrompt,
            aspectRatio: plan.aspectRatio === '9:16' ? '9:16' : '1:1',
            style: 'commercial studio luxury product photography',
            toolId: 'ai_image_gen',
            toolName: 'Text-to-Image Generator',
            userId: user.id,
            userEmail: user.email,
            userName: user.name,
            clientBalance: user.aiCreditsBalance,
          }),
        });
        const data = await resp.json();
        if (typeof data.creditsBalance === 'number') {
          store.syncCreditsFromServer(data.creditsBalance);
        }
        if (data.historyItem) store.addGenerationHistory(data.historyItem);
        if (!resp.ok || !data.success) throw new Error(data.error || 'Hero visual generation failed.');

        setGeneratedImageUrl(data.imageUrl);
        store.addMediaItem({
          title: `${plan.campaignTitle} Visual`,
          mediaType: 'image',
          sourceStudio: 'assistant',
          fileFormat: 'png',
          url: data.imageUrl,
          thumbnailUrl: data.imageUrl,
          sizeMB: 1.1,
          tags: ['assistant', 'campaign'],
        });
        updateStep(stepId, { status: 'completed', outputUrl: data.imageUrl });
        return { ok: true, imageUrl: data.imageUrl };
      }

      if (stepId === 'step_design') {
        const heroUrl = override?.imageUrl || generatedImageUrl;
        store.setStudioHandoff({
          targetStudio: 'design',
          kind: 'assistant-campaign',
          title: plan.campaignTitle,
          url: heroUrl || undefined,
          meta: {
            badgeText: plan.badgeText,
            headline: plan.headline,
            subheadline: plan.subheadline,
            ctaText: plan.ctaText,
            colorBg: plan.colorBg,
            colorAccent: plan.colorAccent,
            aspectRatio: plan.aspectRatio,
          },
        });
        updateStep(stepId, {
          status: 'completed',
          outputText: 'Design layout queued. Click "Open in Design Studio" to customize or export PNG/PDF.',
        });
        return { ok: true };
      }

      if (stepId === 'step_voice') {
        // Check if ElevenLabs is configured + has voices, otherwise use Gemini TTS
        let voiceUrl = '';
        const statusRes = await fetch('/api/elevenlabs/voices').catch(() => null);
        const statusJson = statusRes ? await statusRes.json().catch(() => null) : null;
        if (statusJson?.configured && Array.isArray(statusJson.voices) && statusJson.voices.length > 0) {
          const chosen = statusJson.voices[0];
          const elRes = await fetch('/api/elevenlabs/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: plan.voiceoverScript,
              voiceId: chosen.voice_id,
              voiceName: chosen.name,
              userId: user.id,
              userEmail: user.email,
              userName: user.name,
              clientBalance: user.aiCreditsBalance,
            }),
          });
          const elData = await elRes.json();
          if (typeof elData.creditsBalance === 'number') store.syncCreditsFromServer(elData.creditsBalance);
          if (elData.historyItem) store.addGenerationHistory(elData.historyItem);
          if (!elRes.ok || !elData.success) throw new Error(elData.error || 'Voiceover synthesis failed.');
          voiceUrl = elData.audioDataUrl;
        } else {
          const gRes = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: plan.voiceoverScript,
              voice: 'Kore',
              style: 'Warm commercial promo narrator',
              language,
              toolId: 'ai_voice_gen',
              toolName: 'AI Voice Generator (TTS)',
              userId: user.id,
              userEmail: user.email,
              userName: user.name,
              clientBalance: user.aiCreditsBalance,
            }),
          });
          const gData = await gRes.json();
          if (typeof gData.creditsBalance === 'number') store.syncCreditsFromServer(gData.creditsBalance);
          if (gData.historyItem) store.addGenerationHistory(gData.historyItem);
          if (!gRes.ok || !gData.success) throw new Error(gData.error || 'Voiceover synthesis failed.');
          voiceUrl = gData.audioDataUrl;
        }

        setGeneratedVoiceUrl(voiceUrl);
        store.addMediaItem({
          title: `${plan.campaignTitle} Voiceover`,
          mediaType: 'audio',
          sourceStudio: 'assistant',
          fileFormat: 'mp3',
          url: voiceUrl,
          sizeMB: 0.7,
          tags: ['assistant', 'voiceover'],
        });
        updateStep(stepId, { status: 'completed', outputUrl: voiceUrl });
        return { ok: true, voiceUrl };
      }

      if (stepId === 'step_video') {
        const heroUrl = override?.imageUrl || generatedImageUrl;
        const voiceUrl = override?.voiceUrl || generatedVoiceUrl;
        store.setStudioHandoff({
          targetStudio: 'video',
          kind: 'assistant-campaign',
          title: `${plan.campaignTitle} Reel`,
          url: heroUrl || undefined,
          meta: {
            voiceUrl,
            headline: plan.headline,
            subheadline: plan.subheadline,
            ctaText: plan.ctaText,
            aspectRatio: plan.aspectRatio,
            voiceoverScript: plan.voiceoverScript,
          },
        });
        updateStep(stepId, {
          status: 'completed',
          outputText: 'Video timeline blueprint + voiceover queued. Click "Open in Video Studio".',
        });
        return { ok: true };
      }

      return { ok: false };
    } catch (err: any) {
      updateStep(stepId, { status: 'error', errorMessage: err?.message || 'Step failed.' });
      setErrorMsg(err?.message || 'Workflow step failed.');
      return { ok: false };
    }
  };

  const handleExecuteAutoPipeline = async () => {
    if (!plan) return;
    setErrorMsg('');
    setNoticeMsg('');
    setExecutingAll(true);
    let latestImg = generatedImageUrl;
    let latestVoice = generatedVoiceUrl;
    let latestCopy = generatedAdCopy;

    try {
      const s1 = await runSingleStep('step_copy');
      if (!s1.ok) return;
      if (s1.adCopy) latestCopy = s1.adCopy;

      const s2 = await runSingleStep('step_image', { adCopy: latestCopy });
      if (!s2.ok) return;
      if (s2.imageUrl) latestImg = s2.imageUrl;

      const s3 = await runSingleStep('step_design', { imageUrl: latestImg });
      if (!s3.ok) return;

      const s4 = await runSingleStep('step_voice');
      if (!s4.ok) return;
      if (s4.voiceUrl) latestVoice = s4.voiceUrl;

      await runSingleStep('step_video', { imageUrl: latestImg, voiceUrl: latestVoice });
      setNoticeMsg('All campaign assets generated cleanly! Open Design Studio or Video Studio below.');
    } finally {
      setExecutingAll(false);
    }
  };

  const openDesignWithCampaign = () => {
    if (!plan) return;
    store.setStudioHandoff({
      targetStudio: 'design',
      kind: 'assistant-campaign',
      title: plan.campaignTitle,
      url: generatedImageUrl || undefined,
      meta: {
        badgeText: plan.badgeText,
        headline: plan.headline,
        subheadline: plan.subheadline,
        ctaText: plan.ctaText,
        colorBg: plan.colorBg,
        colorAccent: plan.colorAccent,
        aspectRatio: plan.aspectRatio,
      },
    });
    onNavigate?.('design-studio');
  };

  const openVideoWithCampaign = () => {
    if (!plan) return;
    store.setStudioHandoff({
      targetStudio: 'video',
      kind: 'assistant-campaign',
      title: `${plan.campaignTitle} Reel`,
      url: generatedImageUrl || undefined,
      meta: {
        voiceUrl: generatedVoiceUrl || undefined,
        headline: plan.headline,
        subheadline: plan.subheadline,
        ctaText: plan.ctaText,
        aspectRatio: plan.aspectRatio,
        voiceoverScript: plan.voiceoverScript,
      },
    });
    onNavigate?.('video-editor');
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-extrabold text-slate-900">AI Creative Assistant</h1>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700">
                  Cross-Studio Campaign Orchestrator
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Describe one goal — Vizora plans copy, visuals, Design Studio poster, voiceover, and Video Studio timeline
              </p>
            </div>
          </div>

          <div className="text-xs font-bold px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700">
            Wallet: <span className="text-blue-600">{user.aiCreditsBalance} AI Credits</span> • Full Pipeline ~{estimatedTotal} Credits
          </div>
        </div>

        {/* Brief Composer */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap gap-2">
            {QUICK_GOALS.map((g) => (
              <button
                key={g}
                onClick={() => setGoal(g)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-xs font-semibold text-slate-700 transition"
              >
                {g}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Campaign Goal / Brief</label>
              <input
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g. Create an Instagram advertisement for my jewellery shop"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Brand / Shop Name</label>
              <input
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Brand name"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as any)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="English & Hindi">English & Hindi</option>
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
                <option value="Hinglish">Hinglish</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => void handlePlanCampaign()}
              disabled={planning || executingAll}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold shadow-lg shadow-blue-500/20 disabled:opacity-50"
            >
              {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              Plan Campaign Workflow (Free)
            </button>

            {plan && (
              <button
                onClick={() => void handleExecuteAutoPipeline()}
                disabled={executingAll || planning}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-slate-900 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50"
              >
                {executingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Execute Auto-Pipeline (~{estimatedTotal} Credits)
              </button>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {noticeMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{noticeMsg}</span>
          </div>
        )}

        {plan && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Execution Steps Board */}
            <div className="lg:col-span-7 space-y-3">
              {steps.map((step) => (
                <div
                  key={step.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {step.status === 'completed' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : step.status === 'running' ? (
                        <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
                      ) : step.status === 'error' ? (
                        <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
                      ) : (
                        <Sparkles className="w-5 h-5 text-slate-400 shrink-0" />
                      )}
                      <div>
                        <p className="text-sm font-extrabold text-slate-900">{step.title}</p>
                        <p className="text-[11px] text-slate-400">
                          {step.estimatedCredits > 0 ? `${step.estimatedCredits} AI Credits` : '0 Credits (Manual Studio Handoff)'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {step.id === 'step_design' && (
                        <button
                          onClick={openDesignWithCampaign}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100"
                        >
                          <Palette className="w-3.5 h-3.5" /> Open Design Studio
                        </button>
                      )}
                      {step.id === 'step_video' && (
                        <button
                          onClick={openVideoWithCampaign}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-50 text-purple-700 text-xs font-bold hover:bg-purple-100"
                        >
                          <Film className="w-3.5 h-3.5" /> Open Video Studio
                        </button>
                      )}
                      <button
                        onClick={() => void runSingleStep(step.id)}
                        disabled={step.status === 'running' || executingAll}
                        className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-blue-600 disabled:opacity-50"
                      >
                        {step.status === 'completed' ? 'Re-Run' : 'Run Step'}
                      </button>
                    </div>
                  </div>

                  {step.errorMessage && (
                    <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded-xl">{step.errorMessage}</p>
                  )}
                  {step.outputText && (
                    <pre className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl whitespace-pre-wrap max-h-44 overflow-y-auto border border-slate-100">
                      {step.outputText}
                    </pre>
                  )}
                  {step.outputUrl && step.studio === 'ai-image' && (
                    <img
                      src={step.outputUrl}
                      alt="Generated campaign visual"
                      className="w-full max-h-64 object-contain rounded-xl bg-slate-100"
                    />
                  )}
                  {step.outputUrl && step.studio === 'voice' && (
                    <audio controls src={step.outputUrl} className="w-full" />
                  )}
                </div>
              ))}
            </div>

            {/* Editable Blueprint Summary */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
              <h3 className="text-sm font-extrabold text-slate-900">Editable Campaign Blueprint</h3>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Poster Headline</label>
                  <input
                    value={plan.headline}
                    onChange={(e) => setPlan({ ...plan, headline: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Subheadline</label>
                  <input
                    value={plan.subheadline}
                    onChange={(e) => setPlan({ ...plan, subheadline: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Visual Generation Prompt</label>
                  <textarea
                    rows={3}
                    value={plan.imagePrompt}
                    onChange={(e) => setPlan({ ...plan, imagePrompt: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Voiceover Script ({language})</label>
                  <textarea
                    rows={3}
                    value={plan.voiceoverScript}
                    onChange={(e) => setPlan({ ...plan, voiceoverScript: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
                <button
                  onClick={openDesignWithCampaign}
                  className="py-2.5 px-3 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-blue-700"
                >
                  <Palette className="w-4 h-4" /> Design Poster
                </button>
                <button
                  onClick={openVideoWithCampaign}
                  className="py-2.5 px-3 rounded-xl bg-purple-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-purple-700"
                >
                  <Film className="w-4 h-4" /> Build Video Reel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
