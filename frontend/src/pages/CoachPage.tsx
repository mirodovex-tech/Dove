import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus, Target, TriangleAlert, Trophy } from 'lucide-react';
import { Alert, Button, ErrorAlert, PageHeader, cx } from '../components/ui';
import { ApiError, api } from '../lib/api';
import { formatLongDate } from '../lib/dates';
import { useAiStatus } from '../lib/hooks';
import type { CoachReview } from '../lib/types';

const PERIODS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

function ReviewSection({
  icon: Icon,
  title,
  items,
  iconClass,
}: {
  icon: typeof Trophy;
  title: string;
  items: string[];
  iconClass: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="card p-4 sm:p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
        <Icon className={cx('h-4 w-4', iconClass)} aria-hidden />
        {title}
      </h3>
      <ul className="mt-3 space-y-2">
        {items.map((item, index) => (
          <li key={index} className="flex gap-2.5 text-sm text-stone-700">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-300" aria-hidden />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function CoachPage() {
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const [days, setDays] = useState(30);
  const [review, setReview] = useState<CoachReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const run = async (period: number) => {
    setBusy(true);
    setError(null);
    try {
      setReview(await api.coach(period));
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coach"
        subtitle="A short, honest review of how your habits have been going."
      />

      {!ai.loading && !aiReady && (
        <Alert tone="info" title="AI is not set up on the server yet">
          The coach needs an API key in the backend settings.
        </Alert>
      )}

      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex gap-1 rounded-xl bg-stone-200/70 p-1">
            {PERIODS.map((period) => (
              <button
                key={period.days}
                type="button"
                onClick={() => setDays(period.days)}
                className={cx(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                  days === period.days
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-600 hover:text-stone-900',
                )}
              >
                {period.label}
              </button>
            ))}
          </div>
          <Button onClick={() => void run(days)} loading={busy} disabled={!aiReady}>
            {review ? 'Update review' : 'Write my review'}
          </Button>
        </div>
        <p className="mt-3 text-sm text-stone-500">
          Looks at your habit names, schedules, streaks and check-ins for the period. It does not
          see your notes or account details.
        </p>
      </section>

      <ErrorAlert error={error} />

      {busy && !review && (
        <p className="text-center text-sm text-stone-500" role="status">
          Reading your progress…
        </p>
      )}

      {review && (
        <div className="space-y-4">
          <section className="card p-5">
            <p className="text-xs text-stone-500">
              {formatLongDate(review.period.from)} to {formatLongDate(review.period.to)} ·{' '}
              {review.habitsReviewed} {review.habitsReviewed === 1 ? 'habit' : 'habits'} reviewed
            </p>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-stone-900">
              {review.headline}
            </h2>

            {review.habitsReviewed === 0 && (
              <div className="mt-4">
                <Link to="/habits/new" className="btn btn-primary">
                  <Plus className="h-4 w-4" aria-hidden />
                  Add your first habit
                </Link>
              </div>
            )}
          </section>

          {review.focusHabit && (
            <section className="card flex items-center gap-3 p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                <Target className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-medium text-stone-500">Focus next</p>
                <p className="truncate font-medium text-stone-900">{review.focusHabit}</p>
              </div>
            </section>
          )}

          <ReviewSection icon={Trophy} title="Wins" items={review.wins} iconClass="text-emerald-600" />
          <ReviewSection
            icon={TriangleAlert}
            title="Watch out for"
            items={review.watchOuts}
            iconClass="text-amber-600"
          />
          <ReviewSection
            icon={ArrowRight}
            title="Next steps"
            items={review.nextSteps}
            iconClass="text-stone-600"
          />
        </div>
      )}
    </div>
  );
}
