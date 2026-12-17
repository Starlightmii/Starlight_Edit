import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Mic,
  ShieldCheck,
  Sparkles,
  Volume2,
  Wand2,
  AlertCircle,
} from 'lucide-react';
import {
  AI_VOICE_PRESETS,
  type AiAudioFormat,
  useSettingsStore,
} from '../store/settingsStore';

export const AiProvidersSettingsSection: React.FC = () => {
  const prefs = useSettingsStore((s) => s.prefs);
  const updatePrefs = useSettingsStore((s) => s.updatePrefs);
  const aiApiKey = useSettingsStore((s) => s.aiApiKey);
  const setAiApiKey = useSettingsStore((s) => s.setAiApiKey);

  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const resp = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: {
            baseUrl: prefs.aiBaseUrl,
            apiKey: aiApiKey,
          },
        }),
      });
      const json = (await resp.json()) as { ok?: boolean; message?: string; error?: string };
      setTestResult({
        ok: Boolean(json.ok),
        message: json.message || json.error || (json.ok ? 'Connected!' : 'Connection failed.'),
      });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Could not reach server proxy.',
      });
    } finally {
      setTesting(false);
    }
  };

  const hasBaseOrOverride = Boolean(
    prefs.aiBaseUrl.trim() ||
      prefs.aiTtsEndpoint.trim() ||
      prefs.aiSttEndpoint.trim() ||
      prefs.aiDirectorEndpoint.trim(),
  );
  const ready = Boolean(aiApiKey.trim() && hasBaseOrOverride);

  return (
    <div className="space-y-5" data-testid="ai-providers-settings">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-xs font-semibold studio-text flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 studio-accent" />
            <span>AI Providers · TTS, STT & Director</span>
          </h3>
          <p className="text-[11px] studio-text-muted mt-0.5 leading-relaxed">
            Connect any OpenAI-compatible AI provider URL and API key. Used by AI TTS voiceover,
            AI STT audio-to-captions, and AI Director timeline editing.
          </p>
        </div>
        <span
          className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-mono border ${
            ready
              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : 'studio-border studio-text-muted bg-black/[0.03] dark:bg-white/[0.04]'
          }`}
        >
          {ready ? 'Configured' : 'Not Configured'}
        </span>
      </div>

      {/* Primary Connection Card */}
      <div className="p-3.5 rounded-xl glass-well border studio-border space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold studio-text">
            <Globe className="w-3.5 h-3.5 studio-accent" />
            <span>Provider Base URL & API Key</span>
          </div>
          <button
            type="button"
            data-testid="ai-test-connection-btn"
            disabled={testing}
            onClick={() => void handleTestConnection()}
            className="h-7 px-2.5 rounded-md studio-btn text-[11px] font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            {testing ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
            <span>{testing ? 'Testing...' : 'Test Connection'}</span>
          </button>
        </div>

        <div className="space-y-1">
          <label htmlFor="ai-base-url-input" className="text-[10px] font-medium studio-text-secondary block">
            Base URL (OpenAI-compatible root, e.g. https://api.openai.com/v1)
          </label>
          <input
            id="ai-base-url-input"
            data-testid="ai-base-url-input"
            type="url"
            value={prefs.aiBaseUrl}
            onChange={(e) => updatePrefs({ aiBaseUrl: e.target.value })}
            placeholder="https://api.openai.com/v1"
            className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="ai-api-key-input" className="text-[10px] font-medium studio-text-secondary flex items-center gap-1">
            <KeyRound className="w-3 h-3 studio-text-muted" />
            <span>API Key (Bearer token)</span>
          </label>
          <div className="relative flex items-center">
            <input
              id="ai-api-key-input"
              data-testid="ai-api-key-input"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={aiApiKey}
              onChange={(e) => setAiApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full h-8 pl-2.5 pr-9 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-1.5 h-6 w-6 rounded studio-ghost flex items-center justify-center"
            >
              {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] studio-text-muted pt-0.5">
            <ShieldCheck className="w-3 h-3 shrink-0 text-emerald-500" />
            <span>
              Kept in browser session memory only — never saved to localStorage, project files, or exported JSON.
            </span>
          </div>
        </div>

        {testResult && (
          <div
            data-testid="ai-test-result"
            className={`px-2.5 py-2 rounded-lg text-[11px] flex items-start gap-2 border ${
              testResult.ok
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}
      </div>

      {/* AI TTS Card */}
      <div className="p-3.5 rounded-xl glass-well border studio-border space-y-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold studio-text">
          <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
          <span>AI TTS · Text-to-Speech</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="ai-tts-endpoint" className="text-[10px] font-medium studio-text-secondary block">
              Custom TTS Endpoint URL (optional — defaults to Base URL + /audio/speech)
            </label>
            <input
              id="ai-tts-endpoint"
              data-testid="ai-tts-endpoint-input"
              type="url"
              value={prefs.aiTtsEndpoint}
              onChange={(e) => updatePrefs({ aiTtsEndpoint: e.target.value })}
              placeholder="Leave blank to use <Base URL>/audio/speech"
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-tts-model" className="text-[10px] font-medium studio-text-secondary block">
              TTS Model
            </label>
            <input
              id="ai-tts-model"
              data-testid="ai-tts-model-input"
              type="text"
              value={prefs.aiTtsModel}
              onChange={(e) => updatePrefs({ aiTtsModel: e.target.value })}
              placeholder="tts-1"
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-tts-voice" className="text-[10px] font-medium studio-text-secondary block">
              Default Voice
            </label>
            <div className="flex gap-1.5">
              <select
                id="ai-tts-voice"
                data-testid="ai-tts-voice-select"
                value={
                  AI_VOICE_PRESETS.some((v) => v.id === prefs.aiTtsVoice)
                    ? prefs.aiTtsVoice
                    : '__custom__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    updatePrefs({ aiTtsVoice: e.target.value });
                  }
                }}
                className="flex-1 h-8 px-2 rounded-md glass-well border studio-border text-[11px] studio-text focus:outline-none"
              >
                {AI_VOICE_PRESETS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
                {!AI_VOICE_PRESETS.some((v) => v.id === prefs.aiTtsVoice) && (
                  <option value="__custom__">Custom ({prefs.aiTtsVoice})</option>
                )}
              </select>
              <select
                aria-label="TTS Audio Format"
                data-testid="ai-tts-format-select"
                value={prefs.aiTtsFormat}
                onChange={(e) => updatePrefs({ aiTtsFormat: e.target.value as AiAudioFormat })}
                className="w-20 h-8 px-2 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none"
              >
                <option value="wav">WAV</option>
                <option value="mp3">MP3</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* AI STT Card */}
      <div className="p-3.5 rounded-xl glass-well border studio-border space-y-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold studio-text">
          <Mic className="w-3.5 h-3.5 text-sky-500" />
          <span>AI STT · Speech-to-Text Captions</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="ai-stt-endpoint" className="text-[10px] font-medium studio-text-secondary block">
              Custom STT Endpoint URL (optional — defaults to Base URL + /audio/transcriptions)
            </label>
            <input
              id="ai-stt-endpoint"
              data-testid="ai-stt-endpoint-input"
              type="url"
              value={prefs.aiSttEndpoint}
              onChange={(e) => updatePrefs({ aiSttEndpoint: e.target.value })}
              placeholder="Leave blank to use <Base URL>/audio/transcriptions"
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-stt-model" className="text-[10px] font-medium studio-text-secondary block">
              STT Model
            </label>
            <input
              id="ai-stt-model"
              data-testid="ai-stt-model-input"
              type="text"
              value={prefs.aiSttModel}
              onChange={(e) => updatePrefs({ aiSttModel: e.target.value })}
              placeholder="whisper-1"
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="ai-stt-lang" className="text-[10px] font-medium studio-text-secondary block">
              Language Code (or auto)
            </label>
            <input
              id="ai-stt-lang"
              data-testid="ai-stt-language-input"
              type="text"
              value={prefs.aiSttLanguage}
              onChange={(e) => updatePrefs({ aiSttLanguage: e.target.value })}
              placeholder="auto, en, es, ja..."
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>
        </div>
      </div>

      {/* AI Director Card */}
      <div className="p-3.5 rounded-xl glass-well border studio-border space-y-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold studio-text">
          <Wand2 className="w-3.5 h-3.5 text-amber-500" />
          <span>AI Director · Timeline Editing Model</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="ai-director-endpoint" className="text-[10px] font-medium studio-text-secondary block">
              Custom Chat Endpoint URL (optional — defaults to Base URL + /chat/completions)
            </label>
            <input
              id="ai-director-endpoint"
              data-testid="ai-director-endpoint-input"
              type="url"
              value={prefs.aiDirectorEndpoint}
              onChange={(e) => updatePrefs({ aiDirectorEndpoint: e.target.value })}
              placeholder="Leave blank to use <Base URL>/chat/completions"
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label htmlFor="ai-director-model" className="text-[10px] font-medium studio-text-secondary block">
              Chat / Reasoning Model
            </label>
            <input
              id="ai-director-model"
              data-testid="ai-director-model-input"
              type="text"
              value={prefs.aiDirectorModel}
              onChange={(e) => updatePrefs({ aiDirectorModel: e.target.value })}
              placeholder="gpt-4o-mini"
              className="w-full h-8 px-2.5 rounded-md glass-well border studio-border font-mono text-[11px] studio-text focus:outline-none focus:border-[var(--studio-accent)]"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
