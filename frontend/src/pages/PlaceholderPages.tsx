/**
 * Habits, Coach and Settings.
 *
 * These are stubs on purpose: the rebuild goes one real screen at a time and
 * Today is the one that had to work first. Each stub says what will live here
 * instead of pretending to be finished.
 */
import { useOutletContext } from 'react-router-dom';
import { DoveFace } from '@/components/dove/DoveFace';
import { useAuth } from '@/context/AuthContext';

function Stub({
  title,
  mood,
  line,
  children,
}: {
  title: string;
  mood: 'idle' | 'encouraging' | 'focused' | 'inquisitive';
  line: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-5 rounded-3xl border border-line bg-paper p-6 sm:flex-row sm:items-center sm:p-7">
        <DoveFace size={96} mood={mood} speech={line} loadFonts={false} />
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
          <p className="mt-1.5 max-w-lg text-sm text-muted">{line}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function HabitsPage() {
  const { firstName } = useOutletContext<{ firstName: string }>();
  return (
    <Stub
      title="Habits"
      mood="focused"
      line={`This is where you build and edit the list, ${firstName}. Today shows what is due; this shows the whole shape of it.`}
    >
      <div className="rounded-3xl border border-dashed border-sage-soft bg-paper p-10 text-center text-sm text-muted">
        Habit editing lands here next.
      </div>
    </Stub>
  );
}

export function CoachPage() {
  return (
    <Stub
      title="Coach"
      mood="inquisitive"
      line="You talk, I answer and actually remember it. The conversation is the next screen to be wired up."
    >
      <div className="rounded-3xl border border-dashed border-sage-soft bg-paper p-10 text-center text-sm text-muted">
        The coaching chat lands here next.
      </div>
    </Stub>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  return (
    <Stub title="Settings" mood="idle" line="Your account, as the server has it right now.">
      <div className="rounded-3xl border border-line bg-paper p-6">
        <dl className="divide-y divide-line text-sm">
          {[
            ['Name', user?.name ?? '—'],
            ['Email', user?.email ?? '—'],
            ['Timezone', user?.timezone ?? '—'],
            ['Plan', user?.subscriptionTier ?? '—'],
          ].map(([term, value]) => (
            <div key={term} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
              <dt className="font-semibold text-muted">{term}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Stub>
  );
}

export function NotFoundPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-cream px-5 text-center">
      <div>
        <DoveFace size={120} mood="inquisitive" speech="This page is not a thing." loadFonts={false} />
        <h1 className="mt-6 text-2xl font-extrabold tracking-tight">Nothing here</h1>
        <p className="mt-1.5 text-sm text-muted">The link is wrong, or the page moved.</p>
        <a
          href="/"
          className="mt-6 inline-block rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sage"
        >
          Back home
        </a>
      </div>
    </div>
  );
}
