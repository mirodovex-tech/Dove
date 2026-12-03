import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  ListTodo,
  Mail,
  MessageSquare,
  MessageSquareText,
  Play,
  Plus,
  Quote,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  Users,
  Volume2,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { api, errorMessage } from '../lib/api';
import type { BubbleMood, DoveCard, DoveReply, MarketTestReport } from '../lib/types';
import { Badge, Button, cx } from './ui';
import { DoveMark } from './Layout';
import { getClassBadgeClass } from './MarketSimulationStage';

const MOOD_STYLES: Record<BubbleMood, { label: string; badge: string; border: string }> = {
  encouraging: {
    label: 'Encouraging',
    badge: 'border-amber-500/30 bg-amber-500/15 text-amber-300',
    border: 'border-amber-500/25',
  },
  focused: {
    label: 'Focused',
    badge: 'border-sky-500/30 bg-sky-500/15 text-sky-300',
    border: 'border-sky-500/25',
  },
  celebratory: {
    label: 'Celebratory',
    badge: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300',
    border: 'border-emerald-500/25',
  },
};

export function MoodBadge({ mood }: { mood: BubbleMood }) {
  const style = MOOD_STYLES[mood];
  return <span className={cx('chip border', style.badge)}>{style.label}</span>;
}

function ChecklistCard({ card }: { card: DoveCard }) {
  const items = card.items ?? [];
  const [selected, setSelected] = useState<boolean[]>(() => items.map(() => true));
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const toast = useToast();
  const { invalidate } = useData();

  const toggle = (index: number) => {
    if (savedCount !== null) return;
    setSelected((prev) => prev.map((value, i) => (i === index ? !value : value)));
  };

  const chosenItems = items.filter((_, i) => selected[i]);

  const saveAsHabits = async () => {
    if (chosenItems.length === 0 || saving || savedCount !== null) return;
    setSaving(true);
    try {
      const result = await api.createHabitsFromChecklist(chosenItems);
      setSavedCount(result.habits.length);
      invalidate();
      toast.show(
        `Added ${result.habits.length} ${result.habits.length === 1 ? 'habit' : 'habits'} to your tracker`,
        'success',
      );
    } catch (caught) {
      toast.show(errorMessage(caught), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card p-4">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-zinc-200">
          <ListTodo className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-white">{card.title}</h3>
          <p className="mt-1 text-sm text-zinc-400">{card.body}</p>
        </div>
      </div>

      {items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {items.map((item, index) => (
            <li key={index}>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-sm text-zinc-200 transition hover:bg-white/[0.06]">
                <input
                  type="checkbox"
                  checked={selected[index] ?? false}
                  disabled={savedCount !== null}
                  onChange={() => toggle(index)}
                  className="mt-0.5 h-4 w-4 rounded border-white/20 bg-black text-white accent-white focus:ring-white"
                />
                <span>{item}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {savedCount !== null ? (
            <Link
              to="/habits"
              className="chip border border-emerald-500/25 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
              Saved {savedCount} {savedCount === 1 ? 'habit' : 'habits'} — View Habits
            </Link>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              loading={saving}
              disabled={chosenItems.length === 0}
              onClick={() => void saveAsHabits()}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add {chosenItems.length} to my habits
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function VideoCard({ card }: { card: DoveCard }) {
  const query = card.video_query ?? card.title;
  const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const video = card.video;
  const href = video?.url || fallbackUrl;

  return (
    <div className="card overflow-hidden">
      {video?.isDirectVideo && video.thumbnailUrl && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="block bg-black">
          <img
            src={video.thumbnailUrl}
            alt={video.title ?? card.title}
            className="h-40 w-full object-cover"
          />
        </a>
      )}
      <div className="p-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
            <Play className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-white">
              {video?.isDirectVideo && video.title ? video.title : card.title}
            </h3>
            {video?.isDirectVideo && video.channel && (
              <p className="text-xs text-zinc-400">{video.channel}</p>
            )}
            <p className="mt-1 text-sm text-zinc-400">{card.body}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="truncate text-xs text-zinc-500">Query: {query}</span>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-sm shrink-0"
          >
            {video?.isDirectVideo ? 'Watch on YouTube' : 'Search on YouTube'}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      </div>
    </div>
  );
}

function ActionDraftCard({ card }: { card: DoveCard }) {
  const [draft, setDraft] = useState(card.body);
  const [approved, setApproved] = useState(false);
  const toast = useToast();

  const copyDraft = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      toast.show('Copied draft — paste into your Email or WhatsApp to send', 'success');
    } catch {
      toast.show('Select the text above to copy it manually', 'info');
    }
  };

  const mailtoUrl = `mailto:?subject=${encodeURIComponent(card.title)}&body=${encodeURIComponent(draft)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(draft)}`;

  return (
    <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Mail className="h-4 w-4" aria-hidden />
          </span>
          <h3 className="text-sm font-semibold text-white">{card.title}</h3>
        </div>
        <span className="chip border border-amber-500/30 bg-amber-500/15 text-amber-300">
          {approved ? 'Approved draft (not sent)' : 'Draft — awaiting approval'}
        </span>
      </div>

      <textarea
        className="input mt-3 min-h-24 resize-y text-sm"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        aria-label="Message draft"
      />

      {!approved ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-zinc-400">
            Review or edit this draft first. Nothing is sent automatically.
          </p>
          <Button size="sm" onClick={() => setApproved(true)}>
            <Send className="h-3.5 w-3.5" aria-hidden />
            {card.action_label ?? 'Approve & Send'}
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-2 rounded-xl border border-emerald-500/25 bg-[#0a0f0d] p-3">
          <p className="text-xs font-medium text-emerald-300">
            Draft approved for your handoff — this app never sends messages on your behalf. Choose
            how to send it from your own app:
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void copyDraft()}>
              <Copy className="h-3.5 w-3.5" aria-hidden />
              Copy message
            </Button>
            <a href={mailtoUrl} className="btn btn-secondary btn-sm">
              <Mail className="h-3.5 w-3.5" aria-hidden />
              Open in Email app
            </a>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <MessageSquare className="h-3.5 w-3.5" aria-hidden />
              Open in WhatsApp
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

function MarketTestInlineCard({ report }: { report: MarketTestReport }) {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<'all' | 'yes' | 'maybe' | 'no'>('all');

  const { stats, topPositiveFeedback, topReasonsNotToBuy, personas } = report;
  const total = Math.max(1, stats.tested);
  const buyPct = Math.round((stats.wouldBuy / total) * 100);
  const maybePct = Math.round((stats.maybe / total) * 100);
  const noPct = Math.max(0, 100 - buyPct - maybePct);

  const filteredPersonas = useMemo(() => {
    if (filter === 'all') return personas;
    return personas.filter((p) => p.wouldBuy === filter);
  }, [personas, filter]);

  const classBreakdown = useMemo(() => {
    const order = ['Low', 'Modest', 'Middle', 'Upper-middle', 'High'];
    const buckets = new Map<string, { total: number; yes: number }>();
    for (const p of personas) {
      const cls = p.income || 'Middle';
      const entry = buckets.get(cls) ?? { total: 0, yes: 0 };
      entry.total += 1;
      if (p.wouldBuy === 'yes') entry.yes += 1;
      buckets.set(cls, entry);
    }
    return [...buckets.entries()].sort((a, b) => {
      const ia = order.indexOf(a[0]);
      const ib = order.indexOf(b[0]);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [personas]);

  return (
    <div className="rounded-2xl border border-sky-500/25 bg-[#0b0d12] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/15 text-sky-300">
            <Users className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-white">
                100-Person Market Simulation
              </h3>
              <Badge tone="sky">{stats.tested} artificial buyers</Badge>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Tested product: <span className="text-zinc-200">{report.productPitch}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Segmented buy-intent distribution bar */}
      <div className="space-y-1.5">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
          <div className="bg-emerald-400 transition-all" style={{ width: `${buyPct}%` }} />
          <div className="bg-amber-400 transition-all" style={{ width: `${maybePct}%` }} />
          <div className="bg-rose-400/80 transition-all" style={{ width: `${noPct}%` }} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-2.5">
            <p className="text-[11px] font-medium text-emerald-300">Likely to buy</p>
            <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
              {buyPct}%{' '}
              <span className="text-xs font-normal text-zinc-400">({stats.wouldBuy})</span>
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-2.5">
            <p className="text-[11px] font-medium text-amber-300">Maybe</p>
            <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
              {maybePct}%{' '}
              <span className="text-xs font-normal text-zinc-400">({stats.maybe})</span>
            </p>
          </div>
          <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.07] p-2.5">
            <p className="text-[11px] font-medium text-rose-300">Won&apos;t buy</p>
            <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
              {noPct}%{' '}
              <span className="text-xs font-normal text-zinc-400">({stats.wouldNot})</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
            <p className="text-[11px] font-medium text-zinc-400">Interest &amp; price</p>
            <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
              {stats.averageInterest}/5
              {stats.typicalPrice !== null && (
                <span className="block text-[11px] font-medium text-sky-300">
                  Median {stats.currency} {stats.typicalPrice}
                  {stats.priceLow !== null && stats.priceHigh !== null
                    ? ` (${stats.priceLow}–${stats.priceHigh})`
                    : ''}
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Class Breakdown */}
      {classBreakdown.length > 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
          <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
            Buy rate by customer class
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {classBreakdown.map(([cls, data]) => {
              const rate = Math.round((data.yes / Math.max(1, data.total)) * 100);
              return (
                <div
                  key={cls}
                  className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2.5 py-1.5"
                >
                  <p className="truncate text-[11px] font-medium text-zinc-300">{cls}</p>
                  <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
                    {rate}%{' '}
                    <span className="text-[10px] font-normal text-zinc-400">
                      ({data.yes}/{data.total})
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feedback & Reasons Not to Buy */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
            Positive feedback
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-zinc-300">
            {(topPositiveFeedback.length > 0
              ? topPositiveFeedback
              : ['No strong positive signals recorded.']
            ).map((item, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden />
            Top reasons not to buy
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-zinc-300">
            {(topReasonsNotToBuy.length > 0
              ? topReasonsNotToBuy
              : ['No major objections recorded.']
            ).map((item, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Expandable 100-persona breakdown */}
      <div className="border-t border-white/[0.08] pt-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 transition hover:text-sky-200"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden />
              Hide 100 simulated reactions
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              Inspect all {personas.length} simulated buyer reactions
            </>
          )}
        </button>

        {expanded && (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${personas.length})` },
                  { id: 'yes', label: `Likely (${stats.wouldBuy})` },
                  { id: 'maybe', label: `Maybe (${stats.maybe})` },
                  { id: 'no', label: `Won't buy (${stats.wouldNot})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cx(
                    'rounded-lg border px-2.5 py-1 text-[11px] font-medium transition',
                    filter === tab.id
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {filteredPersonas.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-white">
                        {p.name}{' '}
                        <span className="font-normal text-zinc-400">
                          · {p.age} · {p.role} · {p.location}
                        </span>
                      </p>
                      {p.income && (
                        <span
                          className={cx(
                            'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                            getClassBadgeClass(p.income),
                          )}
                        >
                          {p.income} class
                        </span>
                      )}
                    </div>
                    <Badge
                      tone={
                        p.wouldBuy === 'yes'
                          ? 'emerald'
                          : p.wouldBuy === 'maybe'
                            ? 'amber'
                            : 'neutral'
                      }
                    >
                      {p.wouldBuy === 'yes'
                        ? 'Likely to buy'
                        : p.wouldBuy === 'maybe'
                          ? 'Maybe'
                          : "Won't buy"}{' '}
                      · {p.interest}/5
                    </Badge>
                  </div>
                  <p className="mt-1 text-zinc-300">
                    <span className="text-emerald-300">Liked:</span> {p.liked}
                  </p>
                  <p className="mt-0.5 text-zinc-400">
                    <span className="text-rose-300">Concern:</span> {p.objection}
                    {p.maxPrice !== null ? ` · Max price: ${stats.currency} ${p.maxPrice}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function DoveCardList({
  reply,
  replyId,
  showQuickReplies,
  disabledQuickReplies,
  onQuickReply,
}: {
  reply: DoveReply;
  replyId?: string;
  showQuickReplies: boolean;
  disabledQuickReplies?: boolean;
  onQuickReply?: (text: string) => void;
}) {
  const voice = useVoice();
  const fallbackId = useId();
  const speechId = replyId ?? fallbackId;
  const isSpeakingThis = voice.speakingId === speechId;
  const mood = MOOD_STYLES[reply.bubble_mood];

  const toggleSpeak = () => {
    if (isSpeakingThis) voice.stop();
    else voice.speakReply(speechId, reply);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black text-white">
            <DoveMark className="h-4 w-4" />
          </span>
          <span className="text-xs font-semibold tracking-wide text-zinc-300 uppercase">Dove</span>
          <span className={cx('chip border', mood.badge)}>{mood.label}</span>
        </div>

        {voice.supported && (
          <button
            type="button"
            onClick={toggleSpeak}
            aria-label={isSpeakingThis ? 'Stop speaking reply' : 'Listen to Dove reply'}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition',
              isSpeakingThis
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white',
            )}
          >
            {isSpeakingThis ? (
              <>
                <Square className="h-3 w-3 fill-current" aria-hidden />
                Stop
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" aria-hidden />
                Listen
              </>
            )}
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {reply.cards.map((card, index) => {
          if (card.type === 'dove_message') {
            return (
              <div
                key={index}
                className={cx(
                  'rounded-2xl border bg-[#0c0c10] p-4 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.85)]',
                  mood.border,
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-zinc-200">
                    <MessageSquareText className="h-4 w-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-white">{card.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-300">{card.body}</p>
                  </div>
                </div>
                {card.action_label && onQuickReply && (
                  <div className="mt-3">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onQuickReply(card.action_label!)}
                    >
                      {card.action_label}
                    </Button>
                  </div>
                )}
              </div>
            );
          }

          if (card.type === 'quote_banner') {
            return (
              <div
                key={index}
                className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-amber-500/10 via-[#0e0c09] to-[#0c0c10] p-4"
              >
                <div className="flex items-start gap-2.5">
                  <Quote className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden />
                  <div>
                    <p className="text-xs font-semibold tracking-wide text-amber-300/90 uppercase">
                      {card.title}
                    </p>
                    <p className="mt-1 text-sm font-medium text-zinc-100 italic">“{card.body}”</p>
                  </div>
                </div>
              </div>
            );
          }

          if (card.type === 'task_checklist') {
            return <ChecklistCard key={index} card={card} />;
          }

          if (card.type === 'video_card') {
            return <VideoCard key={index} card={card} />;
          }

          if (card.type === 'action_draft') {
            return <ActionDraftCard key={index} card={card} />;
          }

          // insight_stat
          return (
            <div key={index} className="card p-4">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <BarChart3 className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-white">{card.title}</h3>
                  <p className="mt-1 text-sm text-zinc-400">{card.body}</p>
                </div>
              </div>
              {card.items && card.items.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {card.items.map((item, itemIdx) => (
                    <li
                      key={itemIdx}
                      className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-sm text-zinc-200"
                    >
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400"
                        aria-hidden
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {card.action_label && onQuickReply && (
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onQuickReply(card.action_label!)}
                  >
                    {card.action_label}
                  </Button>
                </div>
              )}
            </div>
          );
        })}

        {reply.marketTest && <MarketTestInlineCard report={reply.marketTest} />}
      </div>

      {showQuickReplies && reply.quick_replies.length > 0 && onQuickReply && (
        <div className="flex flex-wrap gap-2 pt-1">
          {reply.quick_replies.map((label) => (
            <button
              key={label}
              type="button"
              disabled={disabledQuickReplies}
              onClick={() => onQuickReply(label)}
              className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/35 hover:bg-white/[0.09] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
