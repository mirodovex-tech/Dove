import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  Cpu,
  Dumbbell,
  Feather,
  Flame,
  Lightbulb,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { DoveCardList } from '../components/DoveCards';
import { DoveOrb3D } from '../components/DoveBubble3D';
import { DoveThinking3D } from '../components/DoveThinking3D';
import { HomescreenSummaryCard } from '../components/HomescreenSummaryCard';
import { Badge, Button, ErrorAlert, StreakXpPill } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useVoice } from '../context/VoiceContext';
import { ApiError, api } from '../lib/api';
import { getDailyInspiration } from '../lib/dailyInspiration';
import { computeConsistencyScore, computeLevel, computeTopStreak, computeTotalXp } from '../lib/gamification';
import { useAiStatus, useAsync } from '../lib/hooks';
import { generateLocalDoveReply } from '../lib/offlineAgent';
import { PURPOSE_OPTIONS, getThinkingPowerInfo } from '../lib/modes';
import type { ChatResponse } from '../lib/types';

export default function CoachPage() {
  const user = useUser();
  const { version } = useData();
  const navigate = useNavigate();
  const voice = useVoice();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const [review, setReview] = useState<ChatResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const habitsQuery = useAsync((signal) => api.habits(false, signal), [version]);
  const habitList = habitsQuery.data?.habits ?? [];
  const doneToday = habitList.filter((h) => h.stats?.completedToday).length;
  const topStreak = computeTopStreak(habitList, doneToday);
  const level = computeLevel(computeTotalXp(habitList, doneToday, habitList.length));

  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const inspiration = getDailyInspiration();
  const thinking = getThinkingPowerInfo(user.subscriptionTier);
  const focusLabels = useMemo(
    () =>
      PURPOSE_OPTIONS.filter((opt) => (user.useCases ?? []).includes(opt.id)).map(
        (opt) => opt.label,
      ),
    [user.useCases],
  );

  const dailyAdvice = useMemo(() => {
    const remaining = Math.max(0, habitList.length - doneToday);
    const focusLine =
      focusLabels.length > 0
        ? `Keep your attention on ${focusLabels.slice(0, 2).join(' and ')} today.`
        : 'Protect your first 25-minute deep-focus block before checking messages.';
    const streakLine =
      topStreak > 0
        ? `You are carrying a ${topStreak}-day streak — even doing the smallest busy-day minimum keeps that chain unbroken.`
        : 'Start small today: completing just one habit builds immediate momentum.';
    const actionLine =
      remaining > 0
        ? `You have ${remaining} habit${remaining === 1 ? '' : 's'} remaining today. Pick the easiest one first to unlock early dopamine.`
        : habitList.length > 0
          ? 'All scheduled habits for today are done! Use your extra margin to rest or prepare tomorrow.'
          : 'Add one keystone habit or start a guided workout session to anchor your day.';

    return {
      headline: `Daily Coach Advice for ${firstName}`,
      summary: `${focusLine} ${streakLine} ${actionLine}`,
      actionSteps: [focusLine, streakLine, actionLine],
    };
  }, [doneToday, firstName, focusLabels, habitList.length, topStreak]);

  const speakingAdvice = voice.speakingId === 'daily-advice';

  const run = async () => {
    setBusy(true);
    setError(null);
    const prompt =
      'Give me an honest check-in on my habits over the past 14 days with fresh daily coaching advice.';
    try {
      let res: ChatResponse;
      if (aiReady || ai.loading) {
        try {
          res = await api.chat(prompt, [], 'check_in');
        } catch (caught) {
          if (caught instanceof ApiError && (caught.status === 503 || caught.code === 'AI_NOT_CONFIGURED')) {
            res = generateLocalDoveReply(prompt, {
              userName: user.name,
              primaryMode: user.primaryMode,
              history: [],
              intent: 'check_in',
              habits: habitList,
            });
          } else {
            throw caught;
          }
        }
      } else {
        res = generateLocalDoveReply(prompt, {
          userName: user.name,
          primaryMode: user.primaryMode,
          history: [],
          intent: 'check_in',
          habits: habitList,
        });
      }
      setReview(res);
      if (voice.autoSpeak) voice.speakReply('coach-checkin', res);
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const consistencyScore = computeConsistencyScore(habitList, doneToday, habitList.length);

  return (
    <div className="space-y-5">
      <HomescreenSummaryCard
        user={user}
        consistencyScore={consistencyScore}
        doneCount={doneToday}
        dueCount={habitList.length}
        plannedMinutes={habitList.reduce((sum, h) => sum + (h.durationMinutes ?? 0), 0)}
        streakDays={topStreak}
        level={level.level}
      />

      {/* Tangible ROI & Value Proof Strip */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" aria-label="Dove ROI and value proof">
        <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#0c0c10]">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">Time Reclaimed</p>
          <p className="mt-1 text-base font-bold text-zinc-950 tabular-nums dark:text-white">
            {Math.max(1.5, Number(((doneToday * 25 + habitList.length * 15) / 60).toFixed(1)))} hrs/wk
          </p>
          <p className="text-[11px] text-zinc-500">Auto-scheduling &amp; checklists</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#0c0c10]">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">Ad Risk Saved</p>
          <p className="mt-1 text-base font-bold text-zinc-950 tabular-nums dark:text-white">$250+ / test</p>
          <p className="text-[11px] text-zinc-500">100-Persona Market Sim</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#0c0c10]">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">7d Consistency</p>
          <p className="mt-1 text-base font-bold text-zinc-950 tabular-nums dark:text-white">{consistencyScore}%</p>
          <p className="text-[11px] text-zinc-500">Top streak: {topStreak}d</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-white/10 dark:bg-[#0c0c10]">
          <p className="text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">Token Savings</p>
          <p className="mt-1 text-base font-bold text-zinc-950 tabular-nums dark:text-white">Up to 30% off</p>
          <p className="text-[11px] text-zinc-500">
            <Link to="/tokens" className="underline hover:opacity-80">Redeem in Token Store</Link>
          </p>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            <Cpu className="mr-1 h-3 w-3 text-zinc-900 dark:text-zinc-100" aria-hidden />
            {thinking.shortLabel}
          </Badge>
          <StreakXpPill streak={topStreak} level={level.level} xp={level.totalXp} />
        </div>
      </div>

      {/* Daily Advice Hero Card */}
      <section className="card-tactile space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <DoveOrb3D size="sm" mood="encouraging" speaking={speakingAdvice} />
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-300 bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-900 dark:border-white/20 dark:bg-white/10 dark:text-zinc-100">
                <Lightbulb className="h-3.5 w-3.5" aria-hidden />
                Today&apos;s Daily Advice
              </span>
              <h2 className="mt-2 text-lg font-semibold text-zinc-950 dark:text-white">{dailyAdvice.headline}</h2>
            </div>
          </div>

          {voice.supported && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                speakingAdvice
                  ? voice.stop()
                  : voice.speakText('daily-advice', `${dailyAdvice.headline}. ${dailyAdvice.summary}`)
              }
            >
              {speakingAdvice ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
                  Stop advice
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4" aria-hidden />
                  Hear daily advice
                </>
              )}
            </Button>
          )}
        </div>

        <ul className="space-y-2 text-sm text-zinc-700 dark:text-zinc-200">
          {dailyAdvice.actionSteps.map((step, idx) => (
            <li
              key={idx}
              className="flex items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]"
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900 dark:text-white" aria-hidden />
              <span>{step}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-300">
          <span className="font-semibold text-zinc-500 uppercase dark:text-zinc-400">Daily Thought: </span>
          <span className="italic">“{inspiration.quote}”</span> —{' '}
          <strong className="text-zinc-950 dark:text-white">{inspiration.speaker}</strong>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Link
            to="/today"
            className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-950 transition hover:border-zinc-400 hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-white/[0.03] dark:text-white dark:hover:border-white/25 dark:hover:bg-white/[0.06]"
          >
            <span className="flex items-center gap-2.5">
              <CalendarCheck className="h-4 w-4 text-zinc-900 dark:text-white" aria-hidden />
              Open Today&apos;s Checklist ({doneToday}/{habitList.length})
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden />
          </Link>

          <Link
            to="/workouts"
            className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-950 transition hover:border-zinc-400 hover:bg-zinc-100 dark:border-white/[0.1] dark:bg-white/[0.03] dark:text-white dark:hover:border-white/25 dark:hover:bg-white/[0.06]"
          >
            <span className="flex items-center gap-2.5">
              <Dumbbell className="h-4 w-4 text-zinc-900 dark:text-white" aria-hidden />
              Guided Workouts &amp; Anatomy
            </span>
            <ArrowRight className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden />
          </Link>
        </div>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="max-w-md space-y-1">
          <p className="flex items-center gap-2 text-sm font-semibold text-zinc-950 dark:text-white">
            <Flame className="h-4 w-4 text-zinc-900 dark:text-white" aria-hidden />
            Deep Dove Progress Check-in
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Ask Dove to analyze your 14-day habit streaks and generate personalized coaching cards.
          </p>
        </div>
        <Button onClick={() => void run()} loading={busy}>
          <Feather className="h-4 w-4" aria-hidden />
          {review ? 'Refresh check-in' : 'Get Dove Check-in'}
        </Button>
      </section>

      <ErrorAlert error={error} />

      {busy && !review && (
        <DoveThinking3D
          title="Coach Check-in"
          estimatedTotalSeconds={12}
          fallbackStages={[
            { stage: 'analyzing_stats', label: 'Reading your 14-day habit streaks…', detail: 'Checking consistency & momentum' },
            { stage: 'thinking', label: 'Spotting what helps & what slipped…', detail: 'Finding highest-leverage adjustments' },
            { stage: 'crafting_plan', label: 'Building your Dove coaching cards…', detail: 'Preparing tailored next actions' },
          ]}
        />
      )}

      {review && (
        <DoveCardList
          reply={review}
          replyId="coach-checkin"
          showQuickReplies
          onQuickReply={(text) => navigate(`/chat?prompt=${encodeURIComponent(text)}`)}
        />
      )}
    </div>
  );
}
