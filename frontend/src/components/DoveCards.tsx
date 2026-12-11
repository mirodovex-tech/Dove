import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  ListTodo,
  Mail,
  MessageSquare,
  MessageSquareText,
  Play,
  Plus,
  Quote,
  Repeat,
  Send,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import type { BubbleMood, DoveCard, DoveReply, MarketTestReport } from '../lib/types';
import { Badge, Button, cx } from './ui';
import { DoveFace, moodFromReply } from './dove/DoveFace';
import { useVoice } from '../context/VoiceContext';
import { getClassBadgeClass } from './MarketSimulationStage';
import { SafetyActionMenu } from './SafetyActions';

const MOOD_STYLES: Record<BubbleMood, { label: string; badge: string; border: string }> = {
  encouraging: {
    label: 'Encouraging',
    badge: 'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-zinc-100',
    border: 'border-zinc-200 dark:border-white/15',
  },
  focused: {
    label: 'Focused',
    badge: 'border-zinc-300 bg-zinc-100 text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-zinc-100',
    border: 'border-zinc-200 dark:border-white/15',
  },
  celebratory: {
    label: 'Celebratory',
    badge: 'border-zinc-900 bg-[#151717] text-white dark:border-white/30 dark:bg-white dark:text-zinc-950',
    border: 'border-zinc-300 dark:border-white/20',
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
              className="chip border border-white/25 bg-white/10 text-white hover:bg-white/20"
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
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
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
    <div className="rounded-2xl border border-white/20 bg-white/[0.05] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
            <Mail className="h-4 w-4" aria-hidden />
          </span>
          <h3 className="text-sm font-semibold text-white">{card.title}</h3>
        </div>
        <span className="chip border border-white/25 bg-white/10 text-zinc-200">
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
        <div className="mt-3 space-y-2 rounded-xl border border-white/20 bg-[#0a0a0d] p-3">
          <p className="text-xs font-medium text-zinc-200">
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
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<'all' | 'yes' | 'maybe' | 'no'>('all');
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [interviewPersonaId, setInterviewPersonaId] = useState<number | null>(null);
  const [interviewQuestion, setInterviewQuestion] = useState('');
  const [interviewBusy, setInterviewBusy] = useState(false);
  const [interviewChats, setInterviewChats] = useState<
    Record<number, Array<{ role: 'user' | 'buyer'; text: string }>>
  >({});

  const askBuyer = async (
    persona: MarketTestReport['personas'][number],
    rawQuestion: string,
  ) => {
    const q = rawQuestion.trim();
    if (q.length < 2 || interviewBusy) return;
    const prev = interviewChats[persona.id] ?? [];
    setInterviewQuestion('');
    setInterviewChats((state) => ({
      ...state,
      [persona.id]: [...prev, { role: 'user', text: q }],
    }));
    setInterviewBusy(true);
    try {
      const res = await api.interviewSimulatedBuyer({
        pitch: report.productPitch,
        question: q,
        persona: {
          id: persona.id,
          name: persona.name,
          age: persona.age,
          role: persona.role,
          income: persona.income,
          location: persona.location,
          wouldBuy: persona.wouldBuy,
          interest: persona.interest,
          maxPrice: persona.maxPrice,
          currency: report.stats.currency,
          liked: persona.liked,
          objection: persona.objection,
        },
        history: prev,
      });
      setInterviewChats((state) => ({
        ...state,
        [persona.id]: [...(state[persona.id] ?? prev), { role: 'buyer', text: res.reply }],
      }));
    } catch (caught) {
      toast.show(errorMessage(caught), 'error');
    } finally {
      setInterviewBusy(false);
    }
  };

  const { stats, topPositiveFeedback, topReasonsNotToBuy, personas, simulationDepth } = report;
  const total = Math.max(1, stats.tested);
  const buyPct = Math.round((stats.wouldBuy / total) * 100);
  const maybePct = Math.round((stats.maybe / total) * 100);
  const noPct = Math.max(0, 100 - buyPct - maybePct);

  const copyNotionMarkdown = async () => {
    const lines = [
      `# Dove Market Simulation — ${report.productPitch}`,
      `- **Depth:** ${simulationDepth?.depthLabel ?? '100-Persona Simulation'}`,
      `- **Buy Intent:** ${buyPct}% Likely (${stats.wouldBuy}) · ${maybePct}% Maybe (${stats.maybe}) · ${noPct}% Won't buy (${stats.wouldNot})`,
      `- **Interest & Price:** ${stats.averageInterest}/5${stats.typicalPrice !== null ? ` · Median ${stats.currency} ${stats.typicalPrice} (${stats.priceLow ?? ''}–${stats.priceHigh ?? ''})` : ''}`,
      '',
      '## Top Positive Signals',
      ...topPositiveFeedback.map((f) => `- ${f}`),
      '',
      '## Top Objections',
      ...topReasonsNotToBuy.map((o) => `- ${o}`),
    ];
    if (simulationDepth?.day1Rounds.length) {
      lines.push('', '## Day 1 Repeated Stress-Tests');
      for (const r of simulationDepth.day1Rounds) {
        lines.push(`- **${r.label}:** ${r.wouldBuy}% buy (${r.deltaBuyers >= 0 ? `+${r.deltaBuyers}` : r.deltaBuyers}) — ${r.insight}`);
      }
    }
    if (simulationDepth?.days && simulationDepth.days.length > 1) {
      lines.push('', '## 3-Day Market Timeline');
      for (const d of simulationDepth.days) {
        lines.push(`- **${d.title}:** ${d.wouldBuy}% buy — ${d.keySignal}`);
      }
      lines.push('', `**Verdict:** ${simulationDepth.verdict}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.show('Copied Notion-ready Markdown report!', 'success');
    } catch {
      toast.show('Clipboard unavailable — use CSV export instead.', 'info');
    }
  };

  const exportCsv = () => {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['ID', 'Name', 'Age', 'Role', 'Income', 'Location', 'Interest', 'WouldBuy', 'MaxPrice', 'Currency', 'Liked', 'Objection'].join(','),
      ...personas.map((p) =>
        [p.id, p.name, p.age, p.role, p.income, p.location, p.interest, p.wouldBuy, p.maxPrice ?? '', stats.currency, p.liked, p.objection]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dove-market-simulation-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.show('Downloaded 100-persona CSV!', 'success');
  };

  const filteredPersonas = useMemo(() => {
    const blockedSet = new Set(blockedIds);
    const visible = personas.filter((p) => !blockedSet.has(`persona-${p.id}`));
    if (filter === 'all') return visible;
    return visible.filter((p) => p.wouldBuy === filter);
  }, [personas, filter, blockedIds]);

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
    <div className="rounded-2xl border border-white/20 bg-[#08080a] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white text-black">
            <Users className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-white">
                100-Person Market Simulation
              </h3>
              <Badge tone="neutral">{stats.tested} artificial buyers</Badge>
              {simulationDepth && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/[0.1] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <Repeat className="h-3 w-3" aria-hidden />
                  {simulationDepth.depthLabel}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Tested product: <span className="text-zinc-200">{report.productPitch}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void copyNotionMarkdown()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/[0.14]"
          >
            <Copy className="h-3 w-3" aria-hidden />
            Copy Notion MD
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-black transition hover:opacity-90"
          >
            <Download className="h-3 w-3" aria-hidden />
            Export CSV
          </button>
        </div>
      </div>

      {/* Monochrome segmented buy-intent distribution bar */}
      <div className="space-y-1.5">
        <div className="flex h-2.5 overflow-hidden rounded-full border border-white/10 bg-zinc-900" aria-hidden>
          <div className="bg-white transition-all" style={{ width: `${buyPct}%` }} />
          <div className="bg-zinc-500 transition-all" style={{ width: `${maybePct}%` }} />
          <div className="bg-zinc-800 transition-all" style={{ width: `${noPct}%` }} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-white/25 bg-white/[0.08] p-2.5">
            <p className="text-[11px] font-medium text-white">Likely to buy</p>
            <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
              {buyPct}%{' '}
              <span className="text-xs font-normal text-zinc-300">({stats.wouldBuy})</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/[0.04] p-2.5">
            <p className="text-[11px] font-medium text-zinc-300">Maybe</p>
            <p className="mt-0.5 text-lg font-bold text-white tabular-nums">
              {maybePct}%{' '}
              <span className="text-xs font-normal text-zinc-400">({stats.maybe})</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
            <p className="text-[11px] font-medium text-zinc-400">Won&apos;t buy</p>
            <p className="mt-0.5 text-lg font-bold text-zinc-200 tabular-nums">
              {noPct}%{' '}
              <span className="text-xs font-normal text-zinc-500">({stats.wouldNot})</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/[0.03] p-2.5">
            <p className="text-[11px] font-medium text-zinc-400">Interest &amp; price</p>
            <p className="mt-0.5 text-sm font-bold text-white tabular-nums">
              {stats.averageInterest}/5
              {stats.typicalPrice !== null && (
                <span className="block text-[11px] font-medium text-zinc-200">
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

      {/* Tier-Scaled Depth: Repeated Day 1 Stress-Testing + 3-Day Simulation */}
      {simulationDepth && (
        <div className="space-y-3 rounded-xl border border-white/15 bg-white/[0.025] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-white" aria-hidden />
              <p className="text-xs font-semibold tracking-wide text-white uppercase">
                {simulationDepth.isPremiumMultiDay
                  ? `3-Day Deep Simulation · Day 1 Tested ${simulationDepth.day1Passes}× Over & Over`
                  : `Day 1 Depth · Tested ${simulationDepth.day1Passes}×`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-md border border-white/20 bg-white/[0.06] px-2 py-0.5 font-semibold text-white tabular-nums">
                Day-1 Shift: {simulationDepth.convergenceDeltaPct >= 0 ? `+${simulationDepth.convergenceDeltaPct}` : simulationDepth.convergenceDeltaPct} buyers
              </span>
              {simulationDepth.day3RetentionPct !== null && (
                <span className="rounded-md border border-white/25 bg-white px-2 py-0.5 font-bold text-black tabular-nums">
                  Day-3 Retention: {simulationDepth.day3RetentionPct}%
                </span>
              )}
            </div>
          </div>

          {/* Day 1 Repeated Passes */}
          {simulationDepth.day1Rounds.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-zinc-400">
                Day 1 Repeated Stress-Tests ({simulationDepth.day1Passes} passes on Launch Day)
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {simulationDepth.day1Rounds.map((rnd) => (
                  <div
                    key={rnd.round}
                    className={cx(
                      'rounded-lg border p-2.5 text-xs',
                      rnd.round === simulationDepth.day1Rounds.length
                        ? 'border-white/35 bg-white/[0.07]'
                        : 'border-white/10 bg-black/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-semibold text-white">{rnd.label}</span>
                      <span className="rounded border border-white/20 px-1.5 py-0.5 text-[10px] font-bold text-zinc-200 tabular-nums">
                        {rnd.wouldBuy}% buy
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-400">{rnd.insight}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3-Day Multi-Day Horizon (Plus & Ultra) */}
          {simulationDepth.days.length > 1 ? (
            <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
              <p className="text-[11px] font-semibold text-zinc-400">
                3-Day Simulated Market Timeline
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {simulationDepth.days.map((day) => (
                  <div
                    key={day.day}
                    className="rounded-lg border border-white/15 bg-black/50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{day.title}</span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-black tabular-nums">
                        {day.wouldBuy}% buy
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-zinc-400">{day.subtitle}</p>
                    <p className="mt-1.5 text-[11px] text-zinc-200">{day.keySignal}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 text-[11px] text-zinc-400">
              <span>
                {simulationDepth.verdict}
              </span>
              <Link
                to="/plans"
                className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:opacity-90"
              >
                <ShieldCheck className="h-3 w-3" aria-hidden />
                Unlock 3-Day Premium Sim
              </Link>
            </div>
          )}

          {simulationDepth.days.length > 1 && (
            <p className="border-t border-white/[0.08] pt-2 text-[11px] font-medium text-zinc-200">
              <strong className="text-white">Verdict:</strong> {simulationDepth.verdict}
            </p>
          )}
        </div>
      )}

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
                  className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5"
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
        <div className="rounded-xl border border-white/[0.1] bg-white/[0.025] p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
            Positive feedback
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-zinc-300">
            {(topPositiveFeedback.length > 0
              ? topPositiveFeedback
              : ['No strong positive signals recorded.']
            ).map((item, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-white/[0.1] bg-white/[0.025] p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden />
            Top reasons not to buy
          </p>
          <ul className="mt-2 space-y-1.5 text-xs text-zinc-400">
            {(topReasonsNotToBuy.length > 0
              ? topReasonsNotToBuy
              : ['No major objections recorded.']
            ).map((item, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-500" />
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
          className="inline-flex items-center gap-1.5 text-xs font-medium text-white transition hover:opacity-80"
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
                  className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-2.5 text-xs"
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
                    <Badge tone="neutral">
                      {p.wouldBuy === 'yes'
                        ? 'Likely to buy'
                        : p.wouldBuy === 'maybe'
                          ? 'Maybe'
                          : "Won't buy"}{' '}
                      · {p.interest}/5
                    </Badge>
                  </div>
                  <p className="mt-1 text-zinc-300">
                    <span className="font-semibold text-white">Liked:</span> {p.liked}
                  </p>
                  <p className="mt-0.5 text-zinc-400">
                    <span className="font-semibold text-zinc-300">Concern:</span> {p.objection}
                    {p.maxPrice !== null ? ` · Max price: ${stats.currency} ${p.maxPrice}` : ''}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setInterviewPersonaId((cur) => (cur === p.id ? null : p.id))
                      }
                      className={cx(
                        'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                        interviewPersonaId === p.id
                          ? 'border-white bg-white text-black'
                          : 'border-white/20 bg-white/[0.06] text-white hover:bg-white/[0.12]',
                      )}
                    >
                      <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
                      {interviewPersonaId === p.id
                        ? 'Close Interview'
                        : `Interview ${p.name.split(/\s+/)[0]}`}
                    </button>
                    <SafetyActionMenu
                      compact
                      targetType="persona_post"
                      targetId={`persona-${p.id}`}
                      reportedUserId={`persona-${p.id}`}
                      authorLabel={p.name}
                      contentSnapshot={`${p.liked} | ${p.objection}`}
                      onBlocked={(id) => setBlockedIds((prev) => [...prev, id])}
                    />
                  </div>

                  {interviewPersonaId === p.id && (
                    <div className="mt-2.5 space-y-2 rounded-xl border border-white/15 bg-black/60 p-2.5">
                      <p className="text-[11px] font-semibold text-zinc-300">
                        1-on-1 Mom Test Interview with {p.name} ({p.role})
                      </p>
                      {(interviewChats[p.id] ?? []).length > 0 && (
                        <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                          {(interviewChats[p.id] ?? []).map((msg, mIdx) => (
                            <div
                              key={mIdx}
                              className={cx(
                                'rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed',
                                msg.role === 'user'
                                  ? 'ml-6 bg-white/15 text-white'
                                  : 'mr-4 border border-white/10 bg-white/[0.04] text-zinc-200',
                              )}
                            >
                              <span className="font-semibold">
                                {msg.role === 'user' ? 'You: ' : `${p.name.split(/\s+/)[0]}: `}
                              </span>
                              {msg.text}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {[
                          'What did you try last time?',
                          'What would make you pay today?',
                          'What feels risky or missing?',
                        ].map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            disabled={interviewBusy}
                            onClick={() => void askBuyer(p, prompt)}
                            className="rounded-md border border-white/15 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-50"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void askBuyer(p, interviewQuestion);
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          type="text"
                          value={interviewQuestion}
                          onChange={(e) => setInterviewQuestion(e.target.value)}
                          placeholder={`Ask ${p.name.split(/\s+/)[0]} why they did or wouldn't buy…`}
                          className="input h-9 flex-1 text-xs"
                          disabled={interviewBusy}
                        />
                        <button
                          type="submit"
                          disabled={interviewBusy || interviewQuestion.trim().length < 2}
                          className="inline-flex h-9 items-center gap-1 rounded-lg bg-white px-3 text-xs font-semibold text-black transition hover:opacity-90 disabled:opacity-45"
                        >
                          <Send className="h-3 w-3" aria-hidden />
                          {interviewBusy ? 'Asking…' : 'Ask'}
                        </button>
                      </form>
                    </div>
                  )}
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
  const mood = MOOD_STYLES[reply.bubble_mood];
  // The face follows the reply's mood, not a timer. When the text reads badly
  // (missed days, a broken streak) it shows concern even though the backend
  // still calls that "encouraging".
  const faceMood = moodFromReply(
    reply.bubble_mood,
    reply.cards.map((c) => c.body).join(' '),
  );

  // Only the reply currently being read aloud gets a moving mouth; the others
  // hold their mood. `speakingId` is per-reply, so two cards never both talk.
  const voice = useVoice();
  const isSpeaking = showQuickReplies && voice.isSpeaking && voice.speakingId === replyId;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <DoveFace
            mood={faceMood}
            size={28}
            style={{ flexShrink: 0 }}
            speech={isSpeaking ? voice.speakingText : null}
          />
          <span className="text-xs font-semibold tracking-wide text-zinc-300 uppercase">Dove</span>
        </div>
        <SafetyActionMenu
          compact
          targetType="ai_message"
          targetId={reply.cards[0]?.title?.slice(0, 80) || 'dove-reply'}
          contentSnapshot={reply.cards.map((c) => `${c.title}: ${c.body}`).join(' | ')}
        />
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
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-white/15 dark:bg-[#0c0c10]"
              >
                <div className="flex items-start gap-2.5">
                  <Quote className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900 dark:text-white" aria-hidden />
                  <div>
                    <p className="text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
                      {card.title}
                    </p>
                    <p className="mt-1 text-sm font-medium text-zinc-950 italic dark:text-zinc-100">
                      “{card.body}”
                    </p>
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
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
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
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-white"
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
