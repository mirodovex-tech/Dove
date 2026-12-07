import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, PenLine, Plus, Target } from 'lucide-react';
import { HabitForm, toFormValues, type HabitFormValues } from '../components/HabitForm';
import { HabitIcon } from '../components/HabitIcon';
import { Alert, Button, ErrorAlert, PageHeader } from '../components/ui';
import { useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api, errorMessage } from '../lib/api';
import { describeSchedule } from '../lib/dates';
import { useAsync, useAiStatus, useDraftState } from '../lib/hooks';
import { parseHabitsLocally, suggestHabitsLocally } from '../lib/offlineAgent';
import type { HabitProposal } from '../lib/types';

type ProposalItem = {
  key: string;
  proposal: HabitProposal;
  /** Set once the habit has been created. */
  habitId: string | null;
  adding: boolean;
};

const COUNTS = [3, 4, 5, 6];

function toItems(proposals: HabitProposal[], prefix: string): ProposalItem[] {
  return proposals.map((proposal, index) => ({
    key: `${prefix}-${index}-${proposal.name}`,
    proposal,
    habitId: null,
    adding: false,
  }));
}

function ProposalList({
  items,
  weekStartsOn,
  onAdd,
  onAddAll,
}: {
  items: ProposalItem[];
  weekStartsOn: number;
  onAdd: (key: string) => void;
  onAddAll: () => void;
}) {
  const remaining = items.filter((item) => !item.habitId).length;

  return (
    <div className="mt-4 space-y-2.5">
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex items-start gap-3 rounded-2xl border border-white/[0.14] bg-[#0c0c10] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            <HabitIcon
              icon={item.proposal.icon}
              color={item.proposal.color}
              name={item.proposal.name}
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-white">{item.proposal.name}</p>
              <p className="text-xs text-zinc-400">
                {describeSchedule(item.proposal.schedule, weekStartsOn)}
              </p>
              {item.proposal.description && (
                <p className="mt-1 text-sm text-zinc-300">{item.proposal.description}</p>
              )}
              {item.proposal.reason && (
                <p className="mt-1 text-sm text-zinc-400 italic">“{item.proposal.reason}”</p>
              )}
            </div>
            {item.habitId ? (
              <Link
                to={`/habits/${item.habitId}`}
                className="chip shrink-0 border border-white/25 bg-white/10 text-white hover:bg-white/20"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                Added
              </Link>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                loading={item.adding}
                onClick={() => onAdd(item.key)}
                className="shrink-0"
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add
              </Button>
            )}
          </li>
        ))}
      </ul>
      {remaining > 1 && (
        <Button variant="secondary" size="sm" onClick={onAddAll}>
          <Plus className="h-4 w-4" aria-hidden />
          Add all {remaining}
        </Button>
      )}
    </div>
  );
}

export default function NewHabitPage() {
  const user = useUser();
  const navigate = useNavigate();
  const toast = useToast();
  const { version, invalidate } = useData();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const activeHabits = useAsync((signal) => api.habits(false, signal), [version]);
  const activeCount = activeHabits.data?.habits.length ?? 0;
  const freeAtCap = user.subscriptionTier === 'free' && activeCount >= 5;

  const [text, setText, clearTextDraft] = useDraftState('dove.draft.newHabit.text', '');
  const [goal, setGoal, clearGoalDraft] = useDraftState('dove.draft.newHabit.goal', '');
  const [count, setCount] = useState(4);
  const [parsed, setParsed] = useState<ProposalItem[]>([]);
  const [notes, setNotes] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<ProposalItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [aiError, setAiError] = useState<ApiError | null>(null);

  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<ApiError | null>(null);

  const callAi = async (action: () => Promise<void>) => {
    setAiError(null);
    try {
      await action();
    } catch (error) {
      setAiError(error as ApiError);
    }
  };

  const parse = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || parsing) return;
    setParsing(true);
    void callAi(async () => {
      if (aiReady || ai.loading) {
        try {
          const result = await api.parseHabits(text.trim());
          setParsed(toItems(result.habits, 'text'));
          setNotes(result.notes);
          clearTextDraft();
          return;
        } catch (err) {
          if (!(err instanceof ApiError && (err.status === 503 || err.code === 'AI_NOT_CONFIGURED'))) {
            throw err;
          }
        }
      }
      const local = parseHabitsLocally(text.trim());
      setParsed(toItems(local.habits, 'text'));
      setNotes(local.notes);
      clearTextDraft();
    }).finally(() => setParsing(false));
  };

  const suggest = (event: FormEvent) => {
    event.preventDefault();
    if (!goal.trim() || suggesting) return;
    setSuggesting(true);
    void callAi(async () => {
      if (aiReady || ai.loading) {
        try {
          const result = await api.suggestHabits(goal.trim(), count);
          setSuggested(toItems(result.suggestions, 'goal'));
          clearGoalDraft();
          return;
        } catch (err) {
          if (!(err instanceof ApiError && (err.status === 503 || err.code === 'AI_NOT_CONFIGURED'))) {
            throw err;
          }
        }
      }
      const local = suggestHabitsLocally(goal.trim(), count);
      setSuggested(toItems(local, 'goal'));
      clearGoalDraft();
    }).finally(() => setSuggesting(false));
  };

  const add = async (
    list: ProposalItem[],
    setList: Dispatch<SetStateAction<ProposalItem[]>>,
    key: string,
  ) => {
    const item = list.find((candidate) => candidate.key === key);
    if (!item || item.habitId || item.adding) return;

    // `list` is the snapshot this call started from; the updates below go
    // through the setter so they never undo each other.
    setList((current) =>
      current.map((candidate) => (candidate.key === key ? { ...candidate, adding: true } : candidate)),
    );

    try {
      const {
        name,
        description,
        icon,
        color,
        schedule,
        startTime,
        durationMinutes,
        timeOfDay,
        energyLevel,
        targetValue,
        targetUnit,
        minimumLabel,
      } = item.proposal;
      const created = await api.createHabit({
        name,
        description,
        icon,
        color,
        schedule,
        startTime,
        durationMinutes,
        timeOfDay,
        energyLevel,
        targetValue,
        targetUnit,
        minimumLabel,
      });
      setList((current) =>
        current.map((candidate) =>
          candidate.key === key ? { ...candidate, adding: false, habitId: created.id } : candidate,
        ),
      );
      toast.show(`Added "${created.name}"`, 'success');
      invalidate();
    } catch (error) {
      setList((current) =>
        current.map((candidate) => (candidate.key === key ? { ...candidate, adding: false } : candidate)),
      );
      toast.show(errorMessage(error), 'error');
    }
  };

  const addAll = async (
    list: ProposalItem[],
    setList: Dispatch<SetStateAction<ProposalItem[]>>,
  ) => {
    for (const item of list.filter((candidate) => !candidate.habitId)) {
      await add(list, setList, item.key);
    }
  };

  const createManually = async (values: HabitFormValues) => {
    setCreating(true);
    setFormError(null);
    try {
      const created = await api.createHabit(values);
      invalidate();
      toast.show(`Added "${created.name}"`, 'success');
      navigate(`/habits/${created.id}`);
    } catch (error) {
      setFormError(error as ApiError);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        to="/habits"
        className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-white"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Habits
      </Link>

      <PageHeader title="New habit" subtitle="Describe what you want to do, or build it yourself." />

      {freeAtCap && (
        <Alert tone="info" title="Free plan limit reached (5 of 5 active habits)">
          <p>
            Archive an existing habit or upgrade to <strong>Mid ($10/month)</strong> for unlimited
            habits.
          </p>
          <div className="mt-2.5">
            <Link to="/plans" className="btn btn-primary btn-sm">
              Upgrade plan
            </Link>
          </div>
        </Alert>
      )}

      <section className="card p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-200">
            <PenLine className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Describe it in your own words</h2>
            <p className="mt-0.5 text-sm text-zinc-400">
              Write one or more habits the way you would say them and Dove structures the schedule
              automatically. Nothing is saved until you add it.
            </p>
          </div>
        </div>

        <form onSubmit={parse} className="mt-4 space-y-3">
          <textarea
            className="input min-h-24 resize-y"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={1000}
            placeholder="Run on Monday, Wednesday and Friday, and read 20 pages every night"
            aria-label="Describe your habits"
          />
          <Button type="submit" loading={parsing} disabled={!text.trim()}>
            Turn into habits
          </Button>
        </form>

        {parsed.length > 0 && (
          <ProposalList
            items={parsed}
            weekStartsOn={user.weekStartsOn}
            onAdd={(key) => void add(parsed, setParsed, key)}
            onAddAll={() => void addAll(parsed, setParsed)}
          />
        )}
        {notes && (
          <p className="mt-3 text-sm text-zinc-400">
            <span className="font-medium text-zinc-200">Note from the assistant:</span> {notes}
          </p>
        )}
      </section>

      <section className="card p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-200">
            <Target className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white">Get ideas for a goal</h2>
            <p className="mt-0.5 text-sm text-zinc-400">
              Enter a goal to receive a structured set of practical daily habits.
            </p>
          </div>
        </div>

        <form onSubmit={suggest} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            className="input flex-1"
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            maxLength={500}
            placeholder="Sleep better"
            aria-label="Your goal"
          />
          <div
            role="group"
            aria-label="How many suggestions"
            className="inline-flex shrink-0 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-white/15 dark:bg-white/[0.04]"
          >
            {COUNTS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={count === value}
                onClick={() => setCount(value)}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition ${
                  count === value
                    ? 'bg-[#0C0C0C] text-[#FFFFF4] shadow-xs dark:bg-white dark:text-[#0C0C0C]'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {value} ideas
              </button>
            ))}
          </div>
          <Button type="submit" loading={suggesting} disabled={!goal.trim()}>
            Generate Habit Plan
          </Button>
        </form>

        {suggested.length > 0 && (
          <ProposalList
            items={suggested}
            weekStartsOn={user.weekStartsOn}
            onAdd={(key) => void add(suggested, setSuggested, key)}
            onAddAll={() => void addAll(suggested, setSuggested)}
          />
        )}
      </section>

      <ErrorAlert error={aiError} />

      <section className="card p-4 sm:p-5">
        <h2 className="mb-4 text-sm font-semibold text-white">Build it yourself</h2>
        <HabitForm
          initial={toFormValues()}
          submitLabel="Create habit"
          busy={creating}
          error={formError}
          weekStartsOn={user.weekStartsOn}
          existingHabits={activeHabits.data?.habits ?? []}
          onSubmit={(values) => void createManually(values)}
        />
      </section>
    </div>
  );
}
