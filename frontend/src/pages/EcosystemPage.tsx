import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  Fingerprint,
  Layers,
  Lock,
  Mic,
  MicOff,
  Play,
  Presentation,
  Rocket,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import { Badge, Button, PageHeader, cx } from '../components/ui';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { api, errorMessage } from '../lib/api';
import { routeOfflineIntent } from '../lib/offlineAgent';
import type { CrossAppTaskReceipt, EcosystemApp } from '../lib/types';

type TabId = 'agent' | 'architecture' | 'roadmap' | 'deck';

const ARCHITECTURE_LAYERS = [
  {
    layer: 'Layer 1 · <120ms Edge',
    title: 'Zero-Latency On-Device Voice Core',
    subtitle: 'Runs completely offline on Qualcomm Hexagon / Tensor NPU with zero cloud hop.',
    color: 'border-emerald-500/25 bg-emerald-500/[0.05]',
    badge: 'emerald' as const,
    specs: [
      'Always-on low-power DSP wake word (<12ms, <2mW battery draw)',
      'Streaming Conformer/Whisper-Tiny INT8 NPU speech-to-text (~55ms partial decode)',
      'Quantized 1.5B–3B Intent SLM classifying domain, slots, & safety locally (~35ms)',
      'Instant local TTS feedback + adaptive neural streaming fallback when online',
    ],
  },
  {
    layer: 'Layer 2 · Orchestrator',
    title: 'Autonomous Cross-App Discovery & Execution Engine',
    subtitle: 'Replaces manual Play Store browsing with intent-to-capability resolution.',
    color: 'border-sky-500/25 bg-sky-500/[0.05]',
    badge: 'sky' as const,
    specs: [
      'Signed app-actions.json manifest registry indexing capabilities, schemas & latency',
      'Ephemeral micro-bundle installer (250–550 KB scoped AppFunction modules on demand)',
      '3-tier execution router: Android 16 AppFunctions → Typed Intents → Accessibility UI Bridge',
      'Parallel state verification & rollback recovery if a third-party screen diverges',
    ],
  },
  {
    layer: 'Layer 3 · Zero-Trust TEE',
    title: 'Hardware-Backed Sandbox & Biometric Gate',
    subtitle: 'Least-privilege permissions enforced inside Android StrongBox / TEE.',
    color: 'border-amber-500/25 bg-amber-500/[0.05]',
    badge: 'amber' as const,
    specs: [
      'Per-task ephemeral capability tokens (e.g. rides.quote without full contacts access)',
      'Mandatory BiometricPrompt gate for financial transfers, purchases, & external sends',
      'Local encrypted audit ledger recording every third-party app step & parameter',
      '1-tap instant revoke or sandbox uninstall for any ephemeral micro-app',
    ],
  },
  {
    layer: 'Layer 4 · Hybrid Mesh',
    title: 'Selective Cloud Escalation & Live Knowledge',
    subtitle: 'Only open-ended reasoning and real-time web facts leave the device.',
    color: 'border-zinc-500/25 bg-white/[0.03]',
    badge: 'neutral' as const,
    specs: [
      'Multi-provider AI router escalates complex multi-step planning automatically',
      'Live web/weather/FX/market lookups streamed back into on-device action plans',
      'Zero user data sold; personal habit & preference graph stays local-first in SQLite',
    ],
  },
];

const LATENCY_BENCHMARKS = [
  { stage: 'Wake + VAD endpointing', dove: '12 ms (DSP)', legacy: '280 ms (Upload buffer)' },
  { stage: 'Speech-to-Text (ASR)', dove: '55 ms (NPU INT8)', legacy: '650 ms (Cloud ASR)' },
  { stage: 'Intent + App Resolution', dove: '34 ms (On-device SLM)', legacy: '1,150 ms (Cloud LLM)' },
  { stage: 'Action Dispatch', dove: '18 ms (AppFunctions)', legacy: '320 ms (Deep link / manual)' },
  { stage: 'Total Voice-to-Action', dove: '~119 ms (Offline-capable)', legacy: '~2,400 ms (Cloud-only)' },
];

const ROADMAP_PHASES = [
  {
    phase: 'Phase 1 · Q1 2027 (Jan 1 Launch)',
    title: 'Android Companion + Offline Voice Wedge',
    status: 'Shipping',
    badge: 'emerald' as const,
    kpis: ['<120ms local voice routing', 'Jan 1 Android launch', 'Daily habit & goal retention'],
    deliverables: [
      'Launch Dove on Android (Capacitor + native Voice Tile) with Instant 0ms + Neural streaming voice',
      'Ship on-device command router for local habits, voice controls, and quick actions',
      'Establish daily behavioral loop (Morning Briefing, Movable 3D Orb, Live Knowledge, Market Test)',
    ],
  },
  {
    phase: 'Phase 2 · Q2 2027',
    title: 'AppFunctions & Intent Bridge SDK',
    status: 'Next',
    badge: 'sky' as const,
    kpis: ['25+ launch partner apps', '96% intent slot accuracy', '<200ms local execution'],
    deliverables: [
      'Release open-source Dove AppActions Manifest SDK (app-actions.json) for Android developers',
      'Wire Android native Intent + Accessibility fallback bridge for legacy apps without AppFunctions',
      'Deploy hardware-backed BiometricPrompt confirmation layer for all sensitive actions',
    ],
  },
  {
    phase: 'Phase 3 · Q3 2027',
    title: 'Zero-Browse Discovery & Ephemeral Micro-Apps',
    status: 'Planned',
    badge: 'amber' as const,
    kpis: ['<500 KB micro-bundles', '<2s discover-to-execute', '0 manual store searches'],
    deliverables: [
      'Launch intent-indexed App Registry replacing manual Play Store search & multi-page installs',
      'Support Dynamic Feature / Instant micro-bundle install-on-demand inside isolated sandboxes',
      'Introduce cross-app multi-step workflows (e.g. Flight delayed → Rebook Bolt → Notify WhatsApp)',
    ],
  },
  {
    phase: 'Phase 4 · Q4 2027 – 2028',
    title: 'Autonomous Ecosystem & OEM System Layer',
    status: 'Vision',
    badge: 'neutral' as const,
    kpis: ['OEM pre-install deals', '15% transaction take / SDK SaaS', '10M+ daily autonomous tasks'],
    deliverables: [
      'Package Dove OS Agent Runtime as a privileged Android system assistant / OEM ROM module',
      'Launch Enterprise Fleet & Developer Revenue Share (pay-per-verified-completion)',
      'Full multimodal screen + voice + sensor proactive autonomy across the device',
    ],
  },
];

type PitchSlide = {
  number: string;
  tag: string;
  title: string;
  subtitle: string;
  bullets: string[];
  highlight: { label: string; value: string; note: string };
};

const PITCH_SLIDES: PitchSlide[] = [
  {
    number: '01 / 10',
    tag: 'Vision',
    title: 'Dove OS: The Post-App-Store Android Platform',
    subtitle: 'Zero-latency offline voice + autonomous cross-app execution on the user’s behalf.',
    bullets: [
      'Replaces manual app store searching, 80 MB installs, and multi-tap UI friction.',
      'Combines sub-120ms on-device NPU voice understanding with sandboxed third-party action execution.',
      'Launching Jan 1, 2027 on Android via our daily AI companion wedge.',
    ],
    highlight: { label: 'Core Wedge', value: '<120ms', note: 'Offline voice-to-action' },
  },
  {
    number: '02 / 10',
    tag: 'The Problem',
    title: 'Mobile Computing Is Stuck in 2008 App Silos',
    subtitle: 'Users waste hours browsing app stores and babysitting slow cloud assistants.',
    bullets: [
      'Average smartphone has 80+ installed apps, yet 77% of daily tasks jump between 3–5 siloed UIs.',
      'Cloud voice assistants take 2–4 seconds per turn, fail offline, and only open links instead of finishing tasks.',
      'App discovery is broken: SEO/ad-driven stores force users to hunt, install 100 MB APKs, and sign up manually.',
    ],
    highlight: { label: 'Legacy Latency', value: '2.4s+', note: 'Cloud round-trip + manual taps' },
  },
  {
    number: '03 / 10',
    tag: 'The Solution',
    title: 'Say It Once. Dove Discovers, Installs & Executes.',
    subtitle: 'Intent-first Android ecosystem powered by on-device AI and ephemeral micro-apps.',
    bullets: [
      'User speaks naturally (“Book a ride to the airport” or “Start a 5K Zone 2 run”).',
      'On-device NPU resolves intent offline in ~35ms and matches a signed capability manifest.',
      'Missing app? Dove installs a <500 KB sandboxed micro-bundle in milliseconds and executes the task safely.',
    ],
    highlight: { label: 'Bundle Footprint', value: '<500 KB', note: 'vs 85 MB legacy APK' },
  },
  {
    number: '04 / 10',
    tag: 'Why Now',
    title: 'Three Hardware & OS Shifts Converged in 2026–2027',
    subtitle: 'Edge NPUs + Android AppFunctions + compact SLMs make on-device agency inevitable.',
    bullets: [
      'Flagship & mid-range Android NPUs now run 1.5B–3B INT4 models at >40 tokens/sec locally.',
      'Android 15/16 AppFunctions & Credential Manager standardize typed cross-app actions natively.',
      'Users expect ChatGPT-level reasoning combined with instant physical-device reliability.',
    ],
    highlight: { label: 'Edge NPU Speed', value: '40+ tok/s', note: 'Zero server cost per intent' },
  },
  {
    number: '05 / 10',
    tag: 'System Architecture',
    title: 'Four-Layer Hybrid Edge-First Architecture',
    subtitle: 'Built for sub-120ms responsiveness, privacy, and universal app compatibility.',
    bullets: [
      'L1 Edge Voice Core: DSP wake-word + NPU Conformer ASR + quantized Intent SLM.',
      'L2 Cross-App Orchestrator: Capability Graph + Micro-Bundle Installer + AppFunctions/Intent/UI Bridge.',
      'L3 Zero-Trust TEE Sandbox: Scoped tokens, BiometricPrompt spend gates, encrypted audit log.',
      'L4 Hybrid Cloud Mesh: Escalates only complex planning & live web data.',
    ],
    highlight: { label: 'Cloud Cost Cut', value: '82%', note: 'Handled locally on device' },
  },
  {
    number: '06 / 10',
    tag: 'Zero-Browse Ecosystem',
    title: 'Replacing the App Store Search Bar with Capability Graphs',
    subtitle: 'Developers publish actions (`app-actions.json`), not just marketing screenshots.',
    bullets: [
      'Tasks route to the best-rated, lowest-fee, or user-preferred provider automatically.',
      'No bloated ad-filled store browsing or forgotten zombie apps clogging storage.',
      'Developers reach users at the exact moment of spoken intent with higher conversion.',
    ],
    highlight: { label: 'Discovery Friction', value: '1 Step', note: 'Intent → verified action' },
  },
  {
    number: '07 / 10',
    tag: 'Trust & Security',
    title: 'Autonomous Doesn’t Mean Unchecked',
    subtitle: 'Hardware-backed safety gates protect user money, messages, and data.',
    bullets: [
      'Every micro-bundle runs with least-privilege scoped permissions (no blanket device access).',
      'Financial transfers, purchases, and external sends pause for BiometricPrompt confirmation.',
      '100% transparent step-by-step execution receipts with one-tap rollback or uninstall.',
    ],
    highlight: { label: 'Spend Safety', value: '100%', note: 'Biometric-gated execution' },
  },
  {
    number: '08 / 10',
    tag: 'Go-To-Market Wedge',
    title: 'Start with Daily Discipline, Expand to Every App',
    subtitle: 'Dove Companion builds the daily morning-to-night voice habit first.',
    bullets: [
      'Jan 1, 2027 Android Launch: AI habit coach, real-time streaming voice, movable OS-style orb, & live tools.',
      'Built-in 100-persona Market Test & Goal Planner attract builders, founders, and high-intent Android power users.',
      'Once Dove owns the daily voice orb, expanding into rides, food, calendar, & fintech is a seamless software update.',
    ],
    highlight: { label: 'Launch Target', value: 'Jan 1', note: 'Android public rollout' },
  },
  {
    number: '09 / 10',
    tag: 'Business Model',
    title: 'Three High-Margin Monetization Engines',
    subtitle: 'Consumer SaaS + Developer Completion Fees + OEM Licensing.',
    bullets: [
      'Consumer Subscriptions: Free (local voice & core habits) · Plus ($9/mo) · Business ($24/mo).',
      'Ecosystem Take Rate: 3–8% or CPA fee on verified third-party task completions (rides, bookings, food).',
      'OEM & Enterprise Runtime: Per-device licensing for Android hardware makers wanting a sovereign AI layer.',
    ],
    highlight: { label: 'Margin Driver', value: 'On-Device', note: 'Near-zero inference COGS' },
  },
  {
    number: '10 / 10',
    tag: 'Roadmap & Ask',
    title: 'From Jan 1 Android Wedge to the Default Android AI Layer',
    subtitle: 'Join Mirodove in building the zero-latency, post-app-store mobile OS.',
    bullets: [
      'Q1 2027: Jan 1 Android launch with offline voice core & daily companion.',
      'Q2–Q3 2027: AppFunctions SDK, 25+ launch apps, & ephemeral micro-bundle discovery.',
      'Q4 2027+: OEM system integration & developer transaction marketplace.',
    ],
    highlight: { label: 'Team', value: 'Mirodove', note: 'Built for speed & discipline' },
  },
];

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export default function EcosystemPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: TabId =
    rawTab === 'architecture' || rawTab === 'roadmap' || rawTab === 'deck' ? rawTab : 'agent';

  const setTab = (tab: TabId) => {
    setSearchParams(tab === 'agent' ? {} : { tab }, { replace: true });
  };

  const toast = useToast();
  const voice = useVoice();

  const [apps, setApps] = useState<EcosystemApp[]>([]);
  const [recentTasks, setRecentTasks] = useState<CrossAppTaskReceipt[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);
  const [commandInput, setCommandInput] = useState('');
  const [running, setRunning] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<CrossAppTaskReceipt | null>(null);
  const [localParseMs, setLocalParseMs] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .agentApps(controller.signal)
      .then((data) => {
        setApps(data.apps);
        setRecentTasks(data.recentTasks);
        if (data.recentTasks.length > 0 && !activeReceipt) {
          setActiveReceipt(data.recentTasks[0]);
        }
      })
      .catch(() => {
        // ignore abort/transient load errors
      })
      .finally(() => setLoadingApps(false));
    return () => controller.abort();
  }, []);

  const runTask = async (queryText: string, options?: { appId?: string; confirmAction?: boolean }) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setRunning(true);
    const offline = routeOfflineIntent(trimmed);
    setLocalParseMs(offline?.latencyMs ?? 3.2);

    try {
      const { receipt } = await api.agentExecute({
        query: trimmed,
        appId: options?.appId,
        confirmAction: options?.confirmAction,
      });
      setActiveReceipt(receipt);
      setRecentTasks((prev) => [receipt, ...prev.filter((r) => r.id !== receipt.id)].slice(0, 12));
      setApps((prev) =>
        prev.map((app) => (app.id === receipt.app.id ? { ...app, installed: true } : app)),
      );
      if (voice.autoSpeak) {
        voice.speakText(
          `agent-${receipt.id}`,
          `${receipt.summary}${receipt.requiresConfirmation && receipt.confirmationPrompt ? ` ${receipt.confirmationPrompt}` : ''}`,
        );
      }
      toast.show(
        receipt.wasAutoInstalled
          ? `Discovered, sandbox-installed & ran ${receipt.app.name}`
          : `Executed via ${receipt.app.name}`,
        'success',
      );
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runTask(commandInput);
  };

  const toggleVoiceListen = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.show('Browser speech recognition is unavailable here; type a command instead.', 'info');
      return;
    }
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
      if (transcript) {
        setCommandInput(transcript);
        void runTask(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleToggleInstall = async (app: EcosystemApp) => {
    try {
      const res = await api.agentToggleApp(app.id, !app.installed);
      setApps((prev) => prev.map((item) => (item.id === app.id ? res.app : item)));
      toast.show(
        res.app.installed
          ? `Installed ${res.app.name} micro-bundle (${res.app.bundleSizeKb} KB)`
          : `Removed ${res.app.name} sandbox bundle`,
        'info',
      );
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    }
  };

  const currentSlide = PITCH_SLIDES[slideIdx];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dove OS · Android Ecosystem"
        subtitle="Zero-latency offline voice assistant, autonomous cross-app discovery & execution, system architecture, roadmap, and investor deck."
        actions={
          <Badge tone="emerald">
            <Zap className="h-3 w-3" aria-hidden />
            {localParseMs ? `${localParseMs}ms NPU parse` : '<120ms Edge Voice'}
          </Badge>
        }
      />

      {/* Section tabs */}
      <div
        role="tablist"
        aria-label="Dove OS modules"
        className="flex flex-wrap gap-1.5 rounded-2xl border border-white/[0.08] bg-[#0c0c10] p-1.5"
      >
        {[
          { id: 'agent' as const, label: 'Cross-App Agent', icon: Terminal },
          { id: 'architecture' as const, label: 'System Architecture', icon: Layers },
          { id: 'roadmap' as const, label: 'Product Roadmap', icon: Rocket },
          { id: 'deck' as const, label: 'Pitch Deck', icon: Presentation },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setTab(tab.id)}
            className={cx(
              'inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition sm:flex-initial',
              activeTab === tab.id
                ? 'bg-white text-zinc-950 shadow'
                : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100',
            )}
          >
            <tab.icon className="h-3.5 w-3.5" aria-hidden />
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: LIVE CROSS-APP AGENT & OFFLINE VOICE */}
      {activeTab === 'agent' && (
        <div className="dove-pop-in space-y-6">
          <section className="card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Zero-Browse Autonomous Task Runner
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Speak or type any third-party task. Dove parses intent locally, discovers the matching app, sandbox-installs it on demand, and executes safely.
                </p>
              </div>
              <Badge tone="sky">Android AppFunctions + Intent Bridge</Badge>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <input
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder="Try: Book a Bolt ride to the airport, or Start a 5K Zone 2 run..."
                  className="input pr-11"
                  maxLength={350}
                />
                <button
                  type="button"
                  onClick={toggleVoiceListen}
                  title={listening ? 'Stop listening' : 'Speak command'}
                  aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                  className={cx(
                    'absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 transition',
                    listening
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'text-zinc-400 hover:bg-white/[0.08] hover:text-white',
                  )}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              </div>
              <Button type="submit" loading={running} disabled={!commandInput.trim()}>
                <Play className="h-3.5 w-3.5" aria-hidden />
                Run Agent
              </Button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Book a Bolt ride to Kenneth Kaunda Airport',
                'Order a high-protein grilled chicken bowl for lunch',
                'Discover a running tracker and start a 5K Zone 2 run',
                'Play deep focus instrumental music on Spotify',
                'Check USD to ZMW rate and stage a $50 transfer',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setCommandInput(preset);
                    void runTask(preset);
                  }}
                  className="rounded-full border border-white/[0.09] bg-white/[0.03] px-3 py-1 text-[11px] text-zinc-300 transition hover:border-white/25 hover:bg-white/[0.07] hover:text-white"
                >
                  {preset}
                </button>
              ))}
            </div>
          </section>

          {activeReceipt && (
            <section className="card dove-pop-in p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{activeReceipt.app.name}</span>
                    <Badge tone="neutral">{activeReceipt.app.packageId}</Badge>
                    <Badge tone="sky">{activeReceipt.app.executionMode}</Badge>
                    {activeReceipt.wasAutoInstalled && (
                      <Badge tone="emerald">Auto-installed on demand</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-300">{activeReceipt.summary}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-emerald-400">
                    {activeReceipt.totalLatencyMs} ms total
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {activeReceipt.offlineIntentMs} ms on-device NPU
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {activeReceipt.steps.map((step, index) => (
                  <div
                    key={`${step.phase}-${index}`}
                    className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5"
                  >
                    <div className="mt-0.5 shrink-0">
                      {step.status === 'awaiting_biometric' ? (
                        <Fingerprint className="h-4 w-4 text-amber-400" aria-hidden />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-white">{step.label}</p>
                        <span className="text-[11px] font-mono text-zinc-400">
                          {step.durationMs}ms
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">{step.detail}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-zinc-400" aria-hidden />
                  <span className="text-[11px] text-zinc-400">Scoped permissions:</span>
                  {activeReceipt.scopesUsed.map((scope) => (
                    <span
                      key={scope}
                      className="rounded-md border border-white/10 bg-[#08080b] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
                {activeReceipt.requiresConfirmation && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() =>
                      void runTask(activeReceipt.query, {
                        appId: activeReceipt.app.id,
                        confirmAction: true,
                      })
                    }
                    loading={running}
                  >
                    <Fingerprint className="h-3.5 w-3.5" aria-hidden />
                    Approve with Biometric Gate
                  </Button>
                )}
              </div>
            </section>
          )}

          {/* Discoverable App Sandbox Catalog */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Discoverable App Registry ({apps.length} manifests)
              </h3>
              <span className="text-xs text-zinc-400">
                Zero bloat · Ephemeral sandbox bundles
              </span>
            </div>

            {loadingApps ? (
              <div className="card p-5 text-xs text-zinc-400">Loading app registry…</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {apps.map((app) => (
                  <div
                    key={app.id}
                    className="card flex flex-col justify-between gap-3 p-4 transition hover:border-white/20"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">{app.name}</p>
                        <Badge tone={app.installed ? 'emerald' : 'neutral'}>
                          {app.installed ? 'Sandboxed' : `${app.bundleSizeKb} KB`}
                        </Badge>
                      </div>
                      <p className="text-[11px] font-mono text-zinc-500">
                        {app.packageId} · {app.executionMode}
                      </p>
                      <p className="text-xs text-zinc-400">{app.tagline}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCommandInput(app.sampleCommand);
                          void runTask(app.sampleCommand, { appId: app.id });
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-white hover:underline"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden />
                        Run sample
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleInstall(app)}
                        className={cx(
                          'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition',
                          app.installed
                            ? 'border-white/15 bg-white/[0.05] text-zinc-300 hover:border-rose-500/40 hover:text-rose-300'
                            : 'border-white bg-white text-zinc-950 hover:bg-zinc-200',
                        )}
                      >
                        <Download className="h-3 w-3" aria-hidden />
                        {app.installed ? 'Uninstall' : 'Install'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {recentTasks.length > 1 && (
              <div className="card p-4 space-y-2">
                <p className="text-xs font-semibold text-zinc-300">Recent Autonomous Receipts</p>
                <div className="space-y-1.5">
                  {recentTasks.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveReceipt(item)}
                      className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-left text-xs transition hover:border-white/15 hover:bg-white/[0.05]"
                    >
                      <span className="truncate font-medium text-zinc-200">
                        {item.app.name}: {item.query}
                      </span>
                      <span className="ml-3 shrink-0 font-mono text-[11px] text-emerald-400">
                        {item.totalLatencyMs}ms
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: SYSTEM ARCHITECTURE */}
      {activeTab === 'architecture' && (
        <div className="dove-pop-in space-y-6">
          <div className="grid gap-4">
            {ARCHITECTURE_LAYERS.map((item) => (
              <section key={item.title} className={cx('rounded-2xl border p-4 sm:p-5', item.color)}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge tone={item.badge}>{item.layer}</Badge>
                    <h2 className="mt-2 text-base font-semibold text-white">{item.title}</h2>
                    <p className="mt-0.5 text-xs text-zinc-400">{item.subtitle}</p>
                  </div>
                  <Cpu className="h-5 w-5 text-zinc-400" aria-hidden />
                </div>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {item.specs.map((spec) => (
                    <li
                      key={spec}
                      className="flex items-start gap-2 rounded-xl border border-white/[0.07] bg-[#08080b]/80 px-3 py-2 text-xs text-zinc-300"
                    >
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/75" aria-hidden />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <section className="card p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Latency Comparison: Dove Edge Core vs Legacy Cloud Assistants
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-zinc-400">
                    <th className="py-2 pr-4 font-medium">Pipeline Stage</th>
                    <th className="py-2 pr-4 font-medium text-emerald-300">Dove OS (On-Device)</th>
                    <th className="py-2 font-medium text-zinc-400">Legacy Cloud Assistant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {LATENCY_BENCHMARKS.map((row) => (
                    <tr key={row.stage}>
                      <td className="py-2.5 pr-4 font-medium text-white">{row.stage}</td>
                      <td className="py-2.5 pr-4 font-mono text-emerald-400">{row.dove}</td>
                      <td className="py-2.5 font-mono text-zinc-400">{row.legacy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: PRODUCT ROADMAP */}
      {activeTab === 'roadmap' && (
        <div className="dove-pop-in space-y-4">
          {ROADMAP_PHASES.map((phase) => (
            <section key={phase.phase} className="card p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      {phase.phase}
                    </span>
                    <Badge tone={phase.badge}>{phase.status}</Badge>
                  </div>
                  <h2 className="mt-1 text-base font-semibold text-white">{phase.title}</h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {phase.kpis.map((kpi) => (
                    <span
                      key={kpi}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300"
                    >
                      {kpi}
                    </span>
                  ))}
                </div>
              </div>

              <ul className="space-y-1.5">
                {phase.deliverables.map((del) => (
                  <li key={del} className="flex items-start gap-2 text-xs text-zinc-300">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden />
                    <span>{del}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* TAB 4: INVESTOR PITCH DECK */}
      {activeTab === 'deck' && (
        <div className="dove-pop-in space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#0c0c10] px-4 py-3">
            <div className="text-xs text-zinc-300">
              <span className="font-semibold text-white">Interactive 10-Slide Pitch Deck</span> · Exported `.pptx` & Architecture Blueprint also saved in your deliverables folder.
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={slideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                Prev
              </Button>
              <span className="text-xs font-mono text-zinc-400">{currentSlide.number}</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={slideIdx === PITCH_SLIDES.length - 1}
                onClick={() => setSlideIdx((i) => Math.min(PITCH_SLIDES.length - 1, i + 1))}
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          </div>

          <section className="relative overflow-hidden rounded-3xl border border-white/[0.12] bg-gradient-to-br from-[#121218] via-[#09090d] to-[#040406] p-6 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.95)] sm:p-8">
            <div
              className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-white/[0.05] blur-3xl"
              aria-hidden
            />
            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1 space-y-4">
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">{currentSlide.tag}</Badge>
                  <span className="text-xs font-mono text-zinc-500">{currentSlide.number}</span>
                </div>
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                    {currentSlide.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-zinc-400">{currentSlide.subtitle}</p>
                </div>
                <ul className="space-y-2.5 pt-1">
                  {currentSlide.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5 text-sm text-zinc-200">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="shrink-0 rounded-2xl border border-white/15 bg-white/[0.04] p-5 text-center lg:w-56">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {currentSlide.highlight.label}
                </p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-white">
                  {currentSlide.highlight.value}
                </p>
                <p className="mt-1 text-xs text-zinc-400">{currentSlide.highlight.note}</p>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {PITCH_SLIDES.map((slide, idx) => (
              <button
                key={slide.number}
                type="button"
                onClick={() => setSlideIdx(idx)}
                aria-label={`Go to slide ${idx + 1}: ${slide.tag}`}
                className={cx(
                  'rounded-full px-2.5 py-1 text-[11px] font-medium transition',
                  idx === slideIdx
                    ? 'bg-white text-zinc-950'
                    : 'border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white',
                )}
              >
                {idx + 1}. {slide.tag}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
