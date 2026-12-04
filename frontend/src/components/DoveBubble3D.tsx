/*
 * From Uiverse.io by dexter-st - https://uiverse.io/dexter-st/bright-lizard-8
 * MIT License, Copyright (c) dexter-st
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Flame,
  Maximize2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVoice } from '../context/VoiceContext';
import { useWakeWord } from '../context/WakeWordContext';
import { api, errorMessage } from '../lib/api';
import type { ChatTurn } from '../lib/types';
import { DoveMark } from './Layout';
import { cx } from './ui';

type OrbSize = 'sm' | 'md' | 'lg';
type OrbMood = 'encouraging' | 'focused' | 'celebratory';

const SIZE_CLASSES: Record<OrbSize, string> = {
  sm: 'h-14 w-14 text-[11px] tracking-wide',
  md: 'h-24 w-24 text-sm tracking-wide',
  lg: 'h-36 w-36 text-base tracking-wider',
};

/**
 * Monochrome Black & White Rotating AI Bubble (dexter-st/bright-lizard-8).
 */
export function DoveOrb3D({
  size = 'md',
  speaking = false,
  dragging = false,
  onClick,
  label,
  text,
  className,
}: {
  size?: OrbSize;
  mood?: OrbMood;
  speaking?: boolean;
  dragging?: boolean;
  onClick?: () => void;
  label?: string;
  text?: string;
  className?: string;
}) {
  const displayWord = text ?? 'Dove';
  const letters = Array.from(displayWord);

  const orb = (
    <span
      className={cx(
        'uiverse-lizard-wrapper transition-transform duration-200',
        SIZE_CLASSES[size],
        size === 'lg' && 'is-lg',
        speaking && 'is-speaking',
        dragging && 'scale-105',
        className,
      )}
    >
      {letters.map((char, index) => (
        <span
          key={`${char}-${index}`}
          className="uiverse-lizard-letter"
          style={{ animationDelay: `${index * 0.1}s` }}
        >
          {char === ' ' ? '\u00A0' : char}
        </span>
      ))}
      <span className="uiverse-lizard-loader" aria-hidden />
    </span>
  );

  if (!onClick) return orb;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label ?? 'Talk to Dove'}
      className="group relative inline-flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 dark:focus-visible:ring-white"
    >
      {orb}
    </button>
  );
}

/**
 * Compact AI Coach card with dynamic reactions rendered on the Today dashboard.
 */
export function DoveHeroBubble({
  greeting,
  message,
  mood = 'encouraging',
  reactionLabel,
  primaryAction,
  secondaryActions,
}: {
  greeting: string;
  message: string;
  mood?: OrbMood;
  reactionLabel?: string;
  primaryAction?: { label: string; to: string };
  secondaryActions?: ReactNode;
}) {
  const voice = useVoice();
  const isHeroSpeaking = voice.speakingId === 'hero-briefing';

  const toggleSpeak = () => {
    if (isHeroSpeaking) {
      voice.stop();
    } else {
      voice.speakText('hero-briefing', `${greeting}. ${message}`);
    }
  };

  const reactionStyle =
    mood === 'celebratory'
      ? {
          iconWrap: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
          badge: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
          cardGlow: 'border-emerald-400/25 bg-gradient-to-r from-[#0e1513] via-[#0d0d13] to-[#0e0e15]',
          Icon: Sparkles,
        }
      : mood === 'focused'
        ? {
            iconWrap: 'border-[#5E6AD2]/45 bg-[#5E6AD2]/15 text-[#99a3ff]',
            badge: 'border-[#5E6AD2]/35 bg-[#5E6AD2]/15 text-[#99a3ff]',
            cardGlow: 'border-white/[0.14] bg-gradient-to-r from-[#10111a] via-[#0d0d12] to-[#0e0e13]',
            Icon: Zap,
          }
        : {
            iconWrap: 'border-amber-400/35 bg-amber-500/10 text-amber-300',
            badge: 'border-amber-400/30 bg-amber-500/10 text-amber-300',
            cardGlow: 'border-white/[0.14] bg-[#0d0d13]',
            Icon: Flame,
          };

  const ReactionIcon = reactionStyle.Icon;

  return (
    <section
      className={cx(
        'dove-pop-in flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors duration-300',
        reactionStyle.cardGlow,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={cx(
            'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-all duration-300',
            reactionStyle.iconWrap,
          )}
        >
          <ReactionIcon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs font-semibold text-zinc-100">{greeting}</p>
            {reactionLabel && (
              <span
                className={cx(
                  'hidden shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tracking-tight sm:inline-flex',
                  reactionStyle.badge,
                )}
              >
                {reactionLabel}
              </span>
            )}
          </div>
          <p className="truncate text-[11px] text-zinc-400">{message}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {secondaryActions}
        {voice.supported && (
          <button
            type="button"
            onClick={toggleSpeak}
            aria-label={isHeroSpeaking ? 'Stop briefing' : 'Hear briefing'}
            title={isHeroSpeaking ? 'Stop briefing' : 'Hear briefing'}
            className={cx(
              'flex h-8 w-8 items-center justify-center rounded-lg border transition active:scale-95',
              isHeroSpeaking
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/[0.14] bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white',
            )}
          >
            {isHeroSpeaking ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden />
            )}
          </button>
        )}
        {primaryAction && (
          <Link to={primaryAction.to} className="btn btn-primary btn-sm px-3 py-1.5 text-xs">
            {primaryAction.label}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </div>
    </section>
  );
}

const STORAGE_BUBBLE_POS = 'dove_floating_pos_v1';
const BUBBLE_SIZE = 56;
const EDGE_MARGIN = 16;

type BubblePoint = { x: number; y: number };

function defaultBubblePosition(): BubblePoint {
  if (typeof window === 'undefined') return { x: 24, y: 24 };
  const isDesktop = window.innerWidth >= 768;
  const rightSafe = isDesktop ? 256 + 24 : 16;
  const bottomSafe = isDesktop ? 24 : 80;
  return {
    x: Math.max(EDGE_MARGIN, window.innerWidth - rightSafe - BUBBLE_SIZE),
    y: Math.max(EDGE_MARGIN, window.innerHeight - bottomSafe - BUBBLE_SIZE),
  };
}

function clampBubblePosition(point: BubblePoint): BubblePoint {
  if (typeof window === 'undefined') return point;
  const isDesktop = window.innerWidth >= 768;
  const maxX = Math.max(
    EDGE_MARGIN,
    window.innerWidth - (isDesktop ? 256 + EDGE_MARGIN : EDGE_MARGIN) - BUBBLE_SIZE,
  );
  const maxY = Math.max(
    EDGE_MARGIN,
    window.innerHeight - (isDesktop ? EDGE_MARGIN : 72) - BUBBLE_SIZE,
  );
  const minY = isDesktop ? EDGE_MARGIN : 64;
  return {
    x: Math.min(Math.max(EDGE_MARGIN, point.x), maxX),
    y: Math.min(Math.max(minY, point.y), maxY),
  };
}

function readStoredBubblePosition(): { pos: BubblePoint; customized: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_BUBBLE_POS);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BubblePoint>;
      if (
        typeof parsed.x === 'number' &&
        Number.isFinite(parsed.x) &&
        typeof parsed.y === 'number' &&
        Number.isFinite(parsed.y)
      ) {
        return { pos: clampBubblePosition({ x: parsed.x, y: parsed.y }), customized: true };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { pos: defaultBubblePosition(), customized: false };
}

type BubbleChatMsg = { role: 'user' | 'assistant'; text: string };

type BubbleSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getBubbleSpeechCtor(): (new () => BubbleSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BubbleSpeechRecognition;
    webkitSpeechRecognition?: new () => BubbleSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

type CharacterPersona = {
  id: string;
  label: string;
  subtitle: string;
  greeting: string;
  quickPrompts: string[];
};

function getTimeGreeting(): 'Good morning' | 'Good afternoon' | 'Good evening' {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function buildCharacterGreeting(
  mode: string | undefined,
  firstName: string,
  useCases: string[] | undefined,
): { active: CharacterPersona; extras: CharacterPersona[] } {
  const timeWord = getTimeGreeting();
  const personasById: Record<string, CharacterPersona> = {
    coach: {
      id: 'coach',
      label: 'Coach',
      subtitle: 'Personal Coach',
      greeting:
        timeWord === 'Good morning'
          ? `Rise and lock in, ${firstName}! Coach here — what needs to get done today?`
          : timeWord === 'Good afternoon'
            ? `Hey ${firstName}, Coach checking in! Halfway through the day — what's on the board to get done right now?`
            : `Evening check-in, ${firstName}! Coach here — what do we still need to finish strong before you wrap up?`,
      quickPrompts: [
        "What should I knock out first?",
        "Keep me accountable today",
        "Push me through a quick workout",
      ],
    },
    business: {
      id: 'business',
      label: 'Business',
      subtitle: 'Business Strategist',
      greeting: `${timeWord}, Boss! Sharp focus today — what are the actions of the day?`,
      quickPrompts: [
        "Set today's top 3 revenue moves",
        "Run 100-customer market test",
        "Check my biggest business bottleneck",
      ],
    },
    secretary: {
      id: 'secretary',
      label: 'Secretary',
      subtitle: 'Personal Secretary',
      greeting: `${timeWord}, ${firstName}. I've got your schedule open in front of me — what should we organize, prioritize, or clear first today?`,
      quickPrompts: [
        "Organize today's time blocks",
        "Add a task to my schedule",
        "Check for any schedule conflicts",
      ],
    },
    chat: {
      id: 'chat',
      label: 'Friend',
      subtitle: 'Chat Friend',
      greeting: `Hey ${firstName}! Good to hear from you — how's your day treating you, and what's on your mind?`,
      quickPrompts: [
        "Talk through my day",
        "Brainstorm an idea together",
        "Just catching up",
      ],
    },
    fitness_workouts: {
      id: 'fitness_workouts',
      label: 'Trainer',
      subtitle: 'Fitness Coach',
      greeting: `Let's move, ${firstName}! Trainer mode on — what muscle group or workout are we hitting today?`,
      quickPrompts: ["Give me today's sets & reps", "20-minute bodyweight session", "Recovery & stretch plan"],
    },
    education: {
      id: 'education',
      label: 'Tutor',
      subtitle: 'Study Mentor',
      greeting: `Ready to sharpen up, ${firstName}? What topic or skill are we locking in today?`,
      quickPrompts: ["Run a 25m active-recall sprint", "Break down a tough concept", "Quiz me on what I learned"],
    },
    finance_hustle: {
      id: 'finance_hustle',
      label: 'Finance',
      subtitle: 'Wealth & Hustle',
      greeting: `Eyes on the numbers, ${firstName} — what financial goal or side-hustle move are we making today?`,
      quickPrompts: ["Review today's money move", "Side-hustle action plan", "Budget & savings check"],
    },
  };

  const primaryKey = mode && personasById[mode] ? mode : 'coach';
  const active = personasById[primaryKey];
  const extras: CharacterPersona[] = [];
  for (const uc of useCases ?? []) {
    const mapped =
      uc === 'personal_coach'
        ? 'coach'
        : uc === 'business_market'
          ? 'business'
          : uc === 'personal_secretary'
            ? 'secretary'
            : uc === 'chat_friend'
              ? 'chat'
              : uc;
    const p = personasById[mapped];
    if (p && p.id !== active.id && !extras.some((e) => e.id === p.id)) {
      extras.push(p);
    }
  }
  return { active, extras: extras.slice(0, 3) };
}

/**
 * Movable Floating 3D Dove Orb launcher — drag anywhere on screen, tap to open the chat frame directly.
 */
export function FloatingDoveWidget() {
  const [dragging, setDragging] = useState(false);
  const [{ pos }, setBubbleState] = useState(() => readStoredBubblePosition());
  const { user } = useAuth();
  const { invalidate } = useData();
  const voice = useVoice();
  const wake = useWakeWord();
  const open = wake.bubbleOpen;
  const setOpen = wake.setBubbleOpen;

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const characterGreeting = buildCharacterGreeting(
    user?.primaryMode,
    firstName,
    user?.useCases,
  );
  const [selectedPersonaId, setSelectedPersonaId] = useState<string | null>(null);
  const activePersona =
    [characterGreeting.active, ...characterGreeting.extras].find(
      (p) => p.id === selectedPersonaId,
    ) ?? characterGreeting.active;

  const [messages, setMessages] = useState<BubbleChatMsg[]>([]);
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<BubbleSpeechRecognition | null>(null);
  const greetedRef = useRef(false);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    latestX: number;
    latestY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onResize = () => {
      setBubbleState((prev) => ({
        pos: prev.customized ? clampBubblePosition(prev.pos) : defaultBubblePosition(),
        customized: prev.customized,
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (open) {
      if (messages.length === 0 && !greetedRef.current) {
        greetedRef.current = true;
        setMessages([{ role: 'assistant', text: activePersona.greeting }]);
        if (voice.supported) {
          voice.speakText(`bubble-greet-${activePersona.id}`, activePersona.greeting);
        }
      }
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, messages.length, sending, activePersona, voice]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const persistPosition = useCallback((next: BubblePoint, nextCustomized: boolean) => {
    try {
      if (nextCustomized) {
        localStorage.setItem(STORAGE_BUBBLE_POS, JSON.stringify(next));
      } else {
        localStorage.removeItem(STORAGE_BUBBLE_POS);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetPosition = useCallback(() => {
    const def = defaultBubblePosition();
    setBubbleState({ pos: def, customized: false });
    persistPosition(def, false);
  }, [persistPosition]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pos.x,
      originY: pos.y,
      latestX: pos.x,
      latestY: pos.y,
      moved: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || !state.active || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) >= 6) {
      state.moved = true;
      setDragging(true);
      setOpen(false);
    }
    if (state.moved) {
      const next = clampBubblePosition({ x: state.originX + dx, y: state.originY + dy });
      state.latestX = next.x;
      state.latestY = next.y;
      setBubbleState({ pos: next, customized: true });
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (state.moved) {
      setDragging(false);
      persistPosition({ x: state.latestX, y: state.latestY }, true);
    } else {
      setOpen(!open);
    }
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
    }

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setSending(true);
    try {
      const res = await api.chat(trimmed, history.slice(-16), 'chat', 'auto');
      const replyText =
        res.cards
          .map((c) => (c.title && c.body ? `${c.title}: ${c.body}` : c.body || c.title))
          .filter(Boolean)
          .join('\n\n') || 'Done!';
      setMessages((prev) => [...prev, { role: 'assistant', text: replyText }]);
      setHistory(res.history);
      if (res.actions.length > 0) invalidate();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: errorMessage(err) },
      ]);
    } finally {
      setSending(false);
    }
  };

  const toggleMic = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }

    const Ctor = getBubbleSpeechCtor();
    if (!Ctor || sending) return;

    const recognition = new Ctor();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    const base = input.trim();

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i]?.[0]?.transcript ?? '';
      }
      const combined = (base ? `${base} ${transcript.trim()}` : transcript.trim()).slice(0, 2000);
      setInput(combined);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendMessage(input);
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const openBelow = pos.y < vh * 0.45;
  const alignLeft = pos.x < vw * 0.45;

  const switchCharacter = (persona: CharacterPersona) => {
    setSelectedPersonaId(persona.id);
    setMessages([{ role: 'assistant', text: persona.greeting }]);
    setHistory([]);
    if (voice.supported) {
      voice.speakText(`bubble-greet-${persona.id}-${Date.now()}`, persona.greeting);
    }
  };

  return (
    <div
      style={{
        transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`,
        transition: dragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className="fixed top-0 left-0 z-30"
    >
      {open && (
        <div
          role="dialog"
          aria-label="Dove Chat"
          className={cx(
            'dove-pop-in absolute flex h-[26rem] max-h-[calc(100vh-7rem)] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[22px] border border-zinc-200 bg-white/95 text-zinc-900 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] backdrop-blur-xl sm:w-96 dark:border-white/[0.12] dark:bg-[#111116]/96 dark:text-zinc-100 dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)]',
            openBelow ? 'top-16' : 'bottom-16',
            alignLeft ? 'left-0' : 'right-0',
          )}
        >
          {/* Minimal Chatting Frame Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-white/[0.08]">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#151717] text-white dark:border dark:border-white/15 dark:bg-black">
                <DoveMark className="h-4 w-4" fill="#ffffff" />
              </span>
              <div>
                <p className="text-sm font-semibold leading-tight text-zinc-950 dark:text-white">
                  Dove
                </p>
                <p className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                  {activePersona.subtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link
                to="/chat"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
                aria-label="Expand full chat"
                title="Expand full chat"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
                aria-label="Close chat"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          {/* Chosen Characters Quick Switcher (when user selected multiple characters) */}
          {characterGreeting.extras.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto border-b border-zinc-200/70 bg-zinc-50/70 px-3 py-1.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
              {[characterGreeting.active, ...characterGreeting.extras].map((p) => {
                const isSel = p.id === activePersona.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => switchCharacter(p)}
                    className={cx(
                      'shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition',
                      isSel
                        ? 'border-[#151717] bg-zinc-200/80 text-zinc-950 dark:border-white/40 dark:bg-white/15 dark:text-white'
                        : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400 dark:border-white/10 dark:bg-transparent dark:text-zinc-400',
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Chat Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={cx('flex', msg.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cx(
                    'max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap',
                    msg.role === 'user'
                      ? 'bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                      : 'border border-zinc-200 bg-zinc-100 text-zinc-900 dark:border-white/[0.08] dark:bg-[#1a1a20] dark:text-zinc-100',
                  )}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {/* Quick action prompts right after Dove's character greeting */}
            {messages.length === 1 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {activePersona.quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-zinc-700 transition hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-950 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.08]"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-zinc-200 bg-zinc-100 px-3.5 py-2 text-xs text-zinc-500 dark:border-white/[0.08] dark:bg-[#1a1a20] dark:text-zinc-400">
                  Thinking…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Clean Input Box with Mic Icon + Send Icon */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 border-t border-zinc-200 bg-zinc-50 p-2 dark:border-white/[0.08] dark:bg-[#16161b]"
          >
            <button
              type="button"
              onClick={toggleMic}
              disabled={sending}
              aria-label={listening ? 'Stop microphone' : 'Microphone'}
              className={cx(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition',
                listening
                  ? 'animate-pulse bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                  : 'text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-white',
              )}
            >
              {listening ? <MicOff className="h-4 w-4" aria-hidden /> : <Mic className="h-4 w-4" aria-hidden />}
            </button>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? 'Listening…' : 'Message Dove…'}
              maxLength={2000}
              disabled={sending}
              className="min-w-0 flex-1 bg-transparent px-1.5 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#151717] text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Send className="h-4 w-4" aria-hidden />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={resetPosition}
        style={{ touchAction: 'none' }}
        aria-label={open ? 'Close Dove chat' : 'Open Dove chat'}
        title="Click to chat · Drag to move · Double-click to reset"
        className={cx(
          'group relative inline-flex select-none items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050507]',
          dragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        <DoveOrb3D
          size="sm"
          mood={wake.justWoke ? 'celebratory' : open ? 'focused' : 'encouraging'}
          speaking={voice.isSpeaking || wake.justWoke}
          dragging={dragging}
        />
      </button>
    </div>
  );
}
