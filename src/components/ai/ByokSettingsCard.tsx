import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import {
  BYOK_CONFIG_EVENT,
  BYOK_PROVIDERS,
  clearByokConfig,
  fetchProviderModels,
  getByokConfig,
  isByokConfigured,
  saveByokConfig,
  testByokConnection,
  type ByokConfig,
  type ByokErrorDetails,
  type ByokModelOption,
  type ByokProvider,
} from '@/lib/ai/byokClient';
import ApiKeySetupGuide from '@/components/ai/ApiKeySetupGuide';
import AiErrorBanner from '@/components/ai/AiErrorBanner';

interface ByokSettingsCardProps {
  /** Compact layout for embedding inside dialogs or drawers. */
  compact?: boolean;
  /** Called after the user saves or removes a key. */
  onSaved?: (config: ByokConfig) => void;
}

const PROVIDER_ORDER: ByokProvider[] = ['gemini', 'groq', 'openrouter', 'custom'];

export default function ByokSettingsCard({ compact = false, onSaved }: ByokSettingsCardProps) {
  const [config, setConfig] = useState<ByokConfig>(() => getByokConfig());
  const [showKey, setShowKey] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(() => {
    const initial = getByokConfig();
    const presets = BYOK_PROVIDERS[initial.provider].models.map((m) => m.value);
    return Boolean(initial.model && !presets.includes(initial.model));
  });
  const [testing, setTesting] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [liveModels, setLiveModels] = useState<ByokModelOption[] | null>(null);
  const [testResult, setTestResult] = useState<
    { ok: true; message: string } | { ok: false; message: string; errorDetails?: ByokErrorDetails } | null
  >(null);
  const [showGuide, setShowGuide] = useState(() => !compact && !isByokConfigured(getByokConfig()));

  useEffect(() => {
    const sync = () => {
      const fresh = getByokConfig();
      setConfig(fresh);
      const presets = BYOK_PROVIDERS[fresh.provider].models.map((m) => m.value);
      setCustomModelMode(Boolean(fresh.model && !presets.includes(fresh.model)));
    };
    window.addEventListener(BYOK_CONFIG_EVENT, sync);
    return () => window.removeEventListener(BYOK_CONFIG_EVENT, sync);
  }, []);

  const meta = BYOK_PROVIDERS[config.provider];
  const modelOptions = liveModels ?? meta.models;
  const savedOnDevice = isByokConfigured(getByokConfig());

  const handleProviderSelect = (nextProvider: ByokProvider) => {
    const nextMeta = BYOK_PROVIDERS[nextProvider];
    setConfig((prev) => ({
      ...prev,
      provider: nextProvider,
      model: nextMeta.defaultModel,
    }));
    setLiveModels(null);
    setCustomModelMode(false);
    setTestResult(null);
  };

  const handleFetchModels = async () => {
    setLoadingModels(true);
    const res = await fetchProviderModels(config);
    setLoadingModels(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setLiveModels(res.models);
    const values = res.models.map((m) => m.value);
    if (!values.includes(config.model)) {
      setConfig((prev) => ({ ...prev, model: res.models[0].value }));
      setCustomModelMode(false);
    } else {
      setCustomModelMode(false);
    }
    setTestResult(null);
    toast.success(`Loaded ${res.models.length} live models from ${meta.shortLabel}.`);
  };

  const handleSave = () => {
    if (meta.requiresKey && !config.apiKey.trim()) {
      toast.error(`Paste your ${meta.shortLabel} API key before saving.`);
      return;
    }
    if (config.provider === 'custom' && !config.customEndpoint?.trim()) {
      toast.error('Enter your custom endpoint URL first.');
      return;
    }
    const saved = saveByokConfig(config);
    setConfig(saved);
    toast.success(`${meta.shortLabel} AI key saved on this device.`);
    onSaved?.(saved);
  };

  const handleTest = async () => {
    if (meta.requiresKey && !config.apiKey.trim()) {
      toast.error(`Paste your ${meta.shortLabel} API key first.`);
      return;
    }
    setTesting(true);
    setTestResult(null);
    const res = await testByokConnection(config);
    setTesting(false);
    if (res.ok) {
      const saved = saveByokConfig(config);
      setConfig(saved);
      setTestResult({
        ok: true,
        message: `Connected to ${meta.shortLabel} (${(res.latencyMs / 1000).toFixed(1)}s) and saved locally.`,
      });
      onSaved?.(saved);
    } else {
      setTestResult({ ok: false, message: res.error, errorDetails: res.errorDetails });
    }
  };

  const handleClear = () => {
    clearByokConfig();
    const fresh = getByokConfig();
    setConfig(fresh);
    setCustomModelMode(false);
    setTestResult(null);
    toast.success('AI key removed from this device.');
    onSaved?.(fresh);
  };

  return (
    <div
      className={
        compact
          ? 'rounded-lg border border-border bg-muted/20 p-4 space-y-4'
          : 'border border-border rounded-xl p-6 bg-card shadow-sm space-y-5'
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className={compact ? 'text-sm font-semibold text-foreground' : 'text-lg font-semibold text-foreground'}>
              Bring Your Own AI Key (Optional)
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Connect your own free personal key to chat with AI while reviewing quiz explanations and turn mistakes into Recall flashcards—zero server cost.
            </p>
          </div>
        </div>
        {savedOnDevice && (
          <span className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
            <CheckCircle2 className="w-3 h-3" />
            Ready on this device
          </span>
        )}
      </div>

      {/* Provider Selector */}
      <div>
        <label className="block text-xs font-medium text-muted-foreground mb-1.5">AI Provider</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {PROVIDER_ORDER.map((pid) => {
            const item = BYOK_PROVIDERS[pid];
            const active = config.provider === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => handleProviderSelect(pid)}
                className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-background text-foreground hover:bg-muted/60'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{meta.description}</span>
          {meta.keyUrl && (
            <a
              href={meta.keyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline shrink-0"
            >
              {meta.keyUrlLabel}
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Custom endpoint for Ollama / LM Studio / custom OpenAI-compatible */}
      {config.provider === 'custom' && (
        <div>
          <label htmlFor="byok-custom-endpoint" className="block text-xs font-medium text-foreground mb-1">
            OpenAI-Compatible Endpoint URL
          </label>
          <Input
            id="byok-custom-endpoint"
            type="url"
            value={config.customEndpoint || ''}
            onChange={(e) => {
              setConfig((prev) => ({ ...prev, customEndpoint: e.target.value }));
              setTestResult(null);
            }}
            placeholder="http://localhost:11434/v1/chat/completions"
            className="font-mono text-xs"
          />
        </div>
      )}

      {/* Model Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label htmlFor="byok-model-select" className="block text-xs font-medium text-foreground">
              Model{liveModels ? ` (${liveModels.length} live)` : ''}
            </label>
            <button
              type="button"
              onClick={() => void handleFetchModels()}
              disabled={loadingModels}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loadingModels ? 'animate-spin' : ''}`} />
              {loadingModels ? 'Loading…' : 'Load live models'}
            </button>
          </div>
          <select
            id="byok-model-select"
            value={customModelMode ? '__custom__' : config.model}
            onChange={(e) => {
              const val = e.target.value;
              setTestResult(null);
              if (val === '__custom__') {
                setCustomModelMode(true);
              } else {
                setCustomModelMode(false);
                setConfig((prev) => ({ ...prev, model: val }));
              }
            }}
            className="w-full h-9 rounded-md border border-border bg-background px-3 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20"
          >
            {modelOptions.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
            <option value="__custom__">Custom model ID…</option>
          </select>
        </div>

        <div>
          <label htmlFor="byok-api-key" className="block text-xs font-medium text-foreground mb-1">
            {meta.requiresKey ? `${meta.shortLabel} API Key` : 'API Key (Optional for local models)'}
          </label>
          <div className="relative">
            <KeyRound className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              id="byok-api-key"
              type={showKey ? 'text' : 'password'}
              value={config.apiKey}
              onChange={(e) => {
                setConfig((prev) => ({ ...prev, apiKey: e.target.value }));
                setTestResult(null);
              }}
              placeholder={meta.keyPlaceholder}
              autoComplete="off"
              spellCheck={false}
              className="pl-8 pr-9 font-mono text-xs h-9"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1"
            >
              {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {customModelMode && (
        <div>
          <label htmlFor="byok-custom-model" className="block text-xs font-medium text-foreground mb-1">
            Custom Model Name
          </label>
          <Input
            id="byok-custom-model"
            type="text"
            value={config.model}
            onChange={(e) => {
              setConfig((prev) => ({ ...prev, model: e.target.value }));
              setTestResult(null);
            }}
            placeholder={meta.defaultModel}
            className="font-mono text-xs h-9"
          />
        </div>
      )}

      {/* Test status feedback */}
      {testResult &&
        (testResult.ok ? (
          <div className="flex items-start gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{testResult.message}</span>
          </div>
        ) : testResult.errorDetails ? (
          <AiErrorBanner error={testResult.errorDetails} onRetry={handleTest} compact />
        ) : (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{testResult.message}</span>
          </div>
        ))}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={handleSave}>
          Save Key Locally
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={handleTest} disabled={testing} className="gap-1.5">
          {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {testing ? 'Testing…' : 'Test & Save'}
        </Button>
        {(savedOnDevice || config.apiKey) && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleClear}
            className="text-muted-foreground hover:text-destructive gap-1.5 ml-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Remove Key
          </Button>
        )}
      </div>

      {/* Collapsible Step-by-Step Setup Guide */}
      <div className="rounded-lg border border-border/70 bg-muted/20 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/40 transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
            <HelpCircle className="w-3.5 h-3.5 text-primary shrink-0" />
            How to get &amp; add a {meta.shortLabel} API key (1-minute guide)
          </span>
          <ChevronDown
            className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${
              showGuide ? 'rotate-180' : ''
            }`}
          />
        </button>
        {showGuide && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-border/60">
            <ApiKeySetupGuide provider={config.provider} compact={compact} />
          </div>
        )}
      </div>

      {/* Privacy note */}
      <div className="flex items-start gap-2 rounded-lg bg-muted/40 border border-border/60 px-3 py-2 text-[11px] text-muted-foreground leading-relaxed">
        <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
        <span>
          Your API key stays strictly in this browser&apos;s local storage—it is sent directly to your chosen AI provider,
          never uploaded to SquadPrep, and excluded from exported backup files. Avoid saving personal keys on shared computers.
        </span>
      </div>
    </div>
  );
}
