import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { BYOK_PROVIDERS, type ByokProvider } from '@/lib/ai/byokClient';

const PROVIDER_ORDER: ByokProvider[] = ['gemini', 'groq', 'openrouter', 'custom'];

const PROVIDER_STEPS: Record<
  ByokProvider,
  {
    badge: string;
    steps: string[];
    tip: string;
  }
> = {
  gemini: {
    badge: 'Easiest · Free with Google account',
    steps: [
      'Open Google AI Studio using the link below and sign in with your Google account.',
      'Click "Create API key" (create a new project if asked) and copy the key starting with AIza…',
      'Return to SquadPrep → Profile → AI Key, select Google Gemini, paste the key, and click "Test & Save".',
    ],
    tip: 'Gemini 3.5 Flash Lite works well on the free personal tier with no credit card required.',
  },
  groq: {
    badge: 'Very fast · Free tier',
    steps: [
      'Open Groq Console using the link below and sign in (Google or GitHub).',
      'Go to API Keys → click "Create API Key", name it "SquadPrep", and copy the key starting with gsk_…',
      'Return to SquadPrep → Profile → AI Key, select Groq, paste the key, and click "Test & Save".',
    ],
    tip: 'GPT OSS 20B and Llama 3.1 8B Instant give fast, clear explanations on Groq’s free personal tier.',
  },
  openrouter: {
    badge: 'Multiple free models · 1 key',
    steps: [
      'Open OpenRouter Keys using the link below and sign in.',
      'Click "Create Key", give it a name like "SquadPrep", and copy the key starting with sk-or-v1-…',
      'In SquadPrep → Profile → AI Key, select OpenRouter, keep "Auto Free Models Router", paste the key, and click "Test & Save".',
    ],
    tip: 'The Auto Free Models Router (openrouter/free) automatically picks a live ₹0 model so you never have to chase retired IDs.',
  },
  custom: {
    badge: '100% local · No API key needed',
    steps: [
      'Install Ollama (ollama.com) on your laptop and pull a model, e.g. run: ollama run llama3.2',
      'Allow browser access by starting Ollama with OLLAMA_ORIGINS=* (or use LM Studio with CORS enabled).',
      'In SquadPrep → Profile → AI Key, pick Custom / Local, keep http://localhost:11434/v1/chat/completions, and click "Test & Save".',
    ],
    tip: 'Runs completely offline on your own machine without sending questions to any cloud provider.',
  },
};

interface ApiKeySetupGuideProps {
  /** When passed, locks the guide to the currently selected provider (e.g. inside ByokSettingsCard). */
  provider?: ByokProvider;
  /** Compact spacing for dialogs. */
  compact?: boolean;
}

export default function ApiKeySetupGuide({ provider, compact = false }: ApiKeySetupGuideProps) {
  const [selectedTab, setSelectedTab] = useState<ByokProvider>(provider ?? 'gemini');
  const activeProvider = provider ?? selectedTab;
  const meta = BYOK_PROVIDERS[activeProvider];
  const guide = PROVIDER_STEPS[activeProvider];

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
      {/* Provider switcher only when standalone (not locked by parent form) */}
      {!provider && (
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-muted border border-border/60">
          {PROVIDER_ORDER.map((pid) => {
            const active = activeProvider === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => setSelectedTab(pid)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {BYOK_PROVIDERS[pid].shortLabel}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold text-foreground">
          {meta.label}
        </p>
        <span className="text-[11px] text-muted-foreground">{guide.badge}</span>
      </div>

      <ol className="space-y-2 text-xs text-foreground">
        {guide.steps.map((step, index) => (
          <li key={index} className="flex items-start gap-2.5 leading-relaxed">
            <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              {index + 1}
            </span>
            <span className="text-muted-foreground">{step}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
        <span>{guide.tip}</span>
        {meta.keyUrl && (
          <a
            href={meta.keyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
          >
            {meta.keyUrlLabel}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}
