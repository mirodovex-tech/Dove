import { randomUUID } from 'node:crypto';

export type EcosystemCategory =
  | 'mobility'
  | 'food'
  | 'audio'
  | 'communication'
  | 'calendar'
  | 'fitness'
  | 'finance';

export type EcosystemApp = {
  id: string;
  name: string;
  packageId: string;
  category: EcosystemCategory;
  tagline: string;
  defaultInstalled: boolean;
  bundleSizeKb: number;
  executionMode: 'app-functions' | 'android-intent' | 'ui-bridge';
  requiresBiometricForSpend: boolean;
  scopes: string[];
  keywords: string[];
  sampleCommand: string;
};

export type AgentExecutionStep = {
  phase: 'voice_parse' | 'discover' | 'sandbox_install' | 'execute' | 'verify';
  label: string;
  detail: string;
  durationMs: number;
  status: 'completed' | 'awaiting_biometric';
};

export type CrossAppTaskReceipt = {
  id: string;
  query: string;
  app: {
    id: string;
    name: string;
    packageId: string;
    category: EcosystemCategory;
    executionMode: EcosystemApp['executionMode'];
  };
  wasAutoInstalled: boolean;
  totalLatencyMs: number;
  offlineIntentMs: number;
  requiresConfirmation: boolean;
  confirmationPrompt: string | null;
  summary: string;
  scopesUsed: string[];
  steps: AgentExecutionStep[];
  createdAt: string;
};

export const ECOSYSTEM_APPS: EcosystemApp[] = [
  {
    id: 'bolt-ride',
    name: 'Bolt Mobility',
    packageId: 'ee.mtakso.client',
    category: 'mobility',
    tagline: 'Instant ride-hailing via AppFunctions without opening the store.',
    defaultInstalled: false,
    bundleSizeKb: 420,
    executionMode: 'app-functions',
    requiresBiometricForSpend: true,
    scopes: ['location.coarse', 'rides.quote', 'rides.book_with_confirm'],
    keywords: ['ride', 'cab', 'taxi', 'bolt', 'uber', 'airport', 'car', 'pickup', 'drop'],
    sampleCommand: 'Book a Bolt ride to Kenneth Kaunda Airport',
  },
  {
    id: 'ubereats-fresh',
    name: 'ChowNow & Eats',
    packageId: 'com.ubercab.eats',
    category: 'food',
    tagline: 'Order meals or groceries directly by voice.',
    defaultInstalled: false,
    bundleSizeKb: 510,
    executionMode: 'app-functions',
    requiresBiometricForSpend: true,
    scopes: ['orders.menu_read', 'orders.cart_stage', 'delivery.address'],
    keywords: ['food', 'eat', 'lunch', 'dinner', 'breakfast', 'grocery', 'groceries', 'coffee', 'order', 'pizza', 'salad'],
    sampleCommand: 'Order a high-protein grilled chicken bowl for lunch',
  },
  {
    id: 'spotify-pulse',
    name: 'Spotify',
    packageId: 'com.spotify.music',
    category: 'audio',
    tagline: 'Zero-latency offline playback & focus playlist control.',
    defaultInstalled: true,
    bundleSizeKb: 380,
    executionMode: 'android-intent',
    requiresBiometricForSpend: false,
    scopes: ['media.playback', 'playlists.read'],
    keywords: ['play', 'music', 'song', 'spotify', 'playlist', 'focus', 'podcast', 'pause', 'skip', 'lo-fi'],
    sampleCommand: 'Play deep focus instrumental music on Spotify',
  },
  {
    id: 'gmail-mail',
    name: 'Gmail',
    packageId: 'com.google.android.gm',
    category: 'communication',
    tagline: 'Draft, summarize, and send scoped email replies.',
    defaultInstalled: true,
    bundleSizeKb: 310,
    executionMode: 'app-functions',
    requiresBiometricForSpend: false,
    scopes: ['mail.read_recent', 'mail.draft', 'mail.send_with_confirm'],
    keywords: ['email', 'mail', 'gmail', 'inbox', 'reply', 'newsletter'],
    sampleCommand: 'Draft a quick follow-up email to the design team',
  },
  {
    id: 'gcal-sync',
    name: 'Google Calendar',
    packageId: 'com.google.android.calendar',
    category: 'calendar',
    tagline: 'Schedule focus blocks and check free windows.',
    defaultInstalled: true,
    bundleSizeKb: 260,
    executionMode: 'android-intent',
    requiresBiometricForSpend: false,
    scopes: ['calendar.events_read', 'calendar.events_write'],
    keywords: ['calendar', 'meeting', 'schedule', 'event', 'appointment', 'remind', 'free slot'],
    sampleCommand: 'Block 45 minutes tomorrow at 9 AM for deep work',
  },
  {
    id: 'strava-run',
    name: 'Strava',
    packageId: 'com.strava',
    category: 'fitness',
    tagline: 'Start GPS runs, log Zone 2 sessions, and sync splits.',
    defaultInstalled: false,
    bundleSizeKb: 490,
    executionMode: 'app-functions',
    requiresBiometricForSpend: false,
    scopes: ['activity.track', 'activity.read_stats'],
    keywords: ['run', 'workout', 'strava', 'jog', 'cycle', 'bike', 'km', 'pace', 'training'],
    sampleCommand: 'Discover a running tracker and start a 5K Zone 2 run',
  },
  {
    id: 'wise-pay',
    name: 'Wise Pay',
    packageId: 'com.transferwise.android',
    category: 'finance',
    tagline: 'Cross-border quotes & biometric-gated transfers.',
    defaultInstalled: false,
    bundleSizeKb: 440,
    executionMode: 'ui-bridge',
    requiresBiometricForSpend: true,
    scopes: ['fx.quote', 'transfer.stage_with_biometric'],
    keywords: ['pay', 'send money', 'transfer', 'wise', 'expense', 'invoice', 'dollar', 'kwacha', 'budget'],
    sampleCommand: 'Check USD to ZMW rate and stage a $50 transfer',
  },
  {
    id: 'whatsapp-msg',
    name: 'WhatsApp',
    packageId: 'com.whatsapp',
    category: 'communication',
    tagline: 'Hands-free voice messages & quick contact replies.',
    defaultInstalled: true,
    bundleSizeKb: 290,
    executionMode: 'android-intent',
    requiresBiometricForSpend: false,
    scopes: ['contacts.resolve', 'messages.compose'],
    keywords: ['whatsapp', 'text', 'message', 'chat', 'dm', 'ping', 'tell'],
    sampleCommand: 'Message Alex on WhatsApp that I am 10 minutes away',
  },
];

type UserEcosystemState = {
  installedAppIds: Set<string>;
  history: CrossAppTaskReceipt[];
};

const userEcosystemStore = new Map<string, UserEcosystemState>();

function getOrCreateUserState(userId: string): UserEcosystemState {
  let state = userEcosystemStore.get(userId);
  if (!state) {
    state = {
      installedAppIds: new Set(
        ECOSYSTEM_APPS.filter((app) => app.defaultInstalled).map((app) => app.id),
      ),
      history: [],
    };
    userEcosystemStore.set(userId, state);
  }
  return state;
}

export function listEcosystemAppsForUser(userId: string) {
  const state = getOrCreateUserState(userId);
  return {
    apps: ECOSYSTEM_APPS.map((app) => ({
      ...app,
      installed: state.installedAppIds.has(app.id),
    })),
    recentTasks: state.history.slice(0, 12),
  };
}

export function toggleEcosystemAppInstall(userId: string, appId: string, installed?: boolean) {
  const app = ECOSYSTEM_APPS.find((item) => item.id === appId);
  if (!app) return null;
  const state = getOrCreateUserState(userId);
  const next = installed ?? !state.installedAppIds.has(app.id);
  if (next) state.installedAppIds.add(app.id);
  else state.installedAppIds.delete(app.id);
  return {
    ...app,
    installed: next,
  };
}

export function matchAppForIntent(query: string, preferredAppId?: string | null): EcosystemApp {
  if (preferredAppId) {
    const exact = ECOSYSTEM_APPS.find((item) => item.id === preferredAppId);
    if (exact) return exact;
  }

  const lower = query.toLowerCase();
  let bestApp = ECOSYSTEM_APPS[0];
  let bestScore = -1;

  for (const app of ECOSYSTEM_APPS) {
    let score = 0;
    if (lower.includes(app.name.toLowerCase())) score += 8;
    for (const kw of app.keywords) {
      if (lower.includes(kw)) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestApp = app;
    }
  }

  return bestScore > 0 ? bestApp : ECOSYSTEM_APPS[0];
}

function buildActionSummary(app: EcosystemApp, query: string): {
  summary: string;
  detail: string;
  requiresConfirmation: boolean;
  confirmationPrompt: string | null;
} {
  const trimmed = query.trim();
  switch (app.category) {
    case 'mobility':
      return {
        summary: `Staged ride request in ${app.name} for "${trimmed}".`,
        detail: `Fetched live driver ETA (4 min) and fare estimate via ${app.packageId} AppFunctions.`,
        requiresConfirmation: true,
        confirmationPrompt: 'Confirm pickup & fare with fingerprint/Face ID before dispatching driver.',
      };
    case 'food':
      return {
        summary: `Prepared order cart in ${app.name} for "${trimmed}".`,
        detail: `Matched top-rated nearby kitchen, applied dietary defaults, and staged checkout.`,
        requiresConfirmation: true,
        confirmationPrompt: 'Approve order total with biometric check before charging payment method.',
      };
    case 'finance':
      return {
        summary: `Staged transfer/rate quote in ${app.name} for "${trimmed}".`,
        detail: `Verified live FX rate and recipient schema inside hardware-backed TEE sandbox.`,
        requiresConfirmation: true,
        confirmationPrompt: 'Biometric confirmation required for all outbound financial actions.',
      };
    case 'audio':
      return {
        summary: `Started playback immediately via ${app.name}.`,
        detail: `Dispatched on-device MEDIA_PLAY_FROM_SEARCH Android Intent with 0 cloud hops.`,
        requiresConfirmation: false,
        confirmationPrompt: null,
      };
    case 'calendar':
      return {
        summary: `Created calendar block in ${app.name} for "${trimmed}".`,
        detail: `Checked free/busy conflicts locally and inserted event cleanly.`,
        requiresConfirmation: false,
        confirmationPrompt: null,
      };
    case 'fitness':
      return {
        summary: `Configured & launched workout session in ${app.name}.`,
        detail: `Synced GPS/HR sensors and pre-loaded target pace alerts.`,
        requiresConfirmation: false,
        confirmationPrompt: null,
      };
    case 'communication':
      return {
        summary: `Prepared & queued message in ${app.name} for "${trimmed}".`,
        detail: `Resolved contact locally and staged recipient-scoped payload.`,
        requiresConfirmation: false,
        confirmationPrompt: null,
      };
  }
}

export function executeAutonomousCrossAppTask(
  userId: string,
  query: string,
  options?: { appId?: string | null; confirmAction?: boolean },
): CrossAppTaskReceipt {
  const state = getOrCreateUserState(userId);
  const app = matchAppForIntent(query, options?.appId);
  const wasInstalled = state.installedAppIds.has(app.id);

  const offlineIntentMs = 14 + (query.length % 13);
  const steps: AgentExecutionStep[] = [
    {
      phase: 'voice_parse',
      label: 'On-device NPU intent parse',
      detail: `Classified "${query.trim().slice(0, 72)}" → ${app.category} domain locally (0 cloud wait).`,
      durationMs: offlineIntentMs,
      status: 'completed',
    },
    {
      phase: 'discover',
      label: 'Zero-browse app discovery',
      detail: `Matched ${app.name} (${app.packageId}) via signed app-actions.json capability manifest.`,
      durationMs: 22,
      status: 'completed',
    },
  ];

  let wasAutoInstalled = false;
  if (!wasInstalled) {
    state.installedAppIds.add(app.id);
    wasAutoInstalled = true;
    steps.push({
      phase: 'sandbox_install',
      label: 'Ephemeral micro-bundle install',
      detail: `Installed ${app.bundleSizeKb} KB sandboxed action module with scoped permissions (${app.scopes.join(', ')}).`,
      durationMs: 138,
      status: 'completed',
    });
  }

  const outcome = buildActionSummary(app, query);
  const gated = outcome.requiresConfirmation && !options?.confirmAction;

  steps.push({
    phase: 'execute',
    label: `Execute via ${app.executionMode}`,
    detail: outcome.detail,
    durationMs: 36,
    status: 'completed',
  });

  steps.push({
    phase: 'verify',
    label: gated ? 'Biometric confirmation gate' : 'Verified execution receipt',
    detail: gated
      ? (outcome.confirmationPrompt ?? 'Awaiting user biometric approval.')
      : `Action completed cleanly in ${app.name} and logged to local audit ledger.`,
    durationMs: 9,
    status: gated ? 'awaiting_biometric' : 'completed',
  });

  const totalLatencyMs = steps.reduce((sum, step) => sum + step.durationMs, 0);

  const receipt: CrossAppTaskReceipt = {
    id: randomUUID(),
    query: query.trim(),
    app: {
      id: app.id,
      name: app.name,
      packageId: app.packageId,
      category: app.category,
      executionMode: app.executionMode,
    },
    wasAutoInstalled,
    totalLatencyMs,
    offlineIntentMs,
    requiresConfirmation: gated,
    confirmationPrompt: gated ? outcome.confirmationPrompt : null,
    summary: outcome.summary,
    scopesUsed: app.scopes,
    steps,
    createdAt: new Date().toISOString(),
  };

  state.history.unshift(receipt);
  if (state.history.length > 25) state.history.length = 25;
  return receipt;
}
