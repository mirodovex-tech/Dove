import { useState } from 'react';
import { DoveFace } from '@/components/dove/DoveFace';
import type { DoveExpression } from '@/lib/doveExpressions';
import { storyDraftProgress } from '@/lib/doveStoryDraft';
import draft from '@/data/doveStoryDraft.json';

/** Standalone creator-review entry only; deliberately not mounted in the production router. */
export default function StoryDraft() {
  const [author, setAuthor] = useState(true);
  const [earned, setEarned] = useState(0);
  const [signals, setSignals] = useState(0);
  const [selected, setSelected] = useState(0);
  const [readThrough, setReadThrough] = useState(0);
  const progress = storyDraftProgress(earned, signals, readThrough);
  const chapter = draft.chapters[selected];
  const canRead = author || progress.unlocked.includes(chapter.id);
  const button =
    'rounded-xl border border-line bg-paper px-3 py-2 text-xs font-bold transition hover:bg-sage-pale';
  function select(index: number) {
    setSelected(index);
    if (!author && progress.unlocked.includes(draft.chapters[index].id))
      setReadThrough((n) => Math.max(n, index));
  }
  return (
    <main className="min-h-screen bg-cream px-4 py-7 text-ink sm:px-8 sm:py-10">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3 text-xs">
          <p>
            <strong className="text-sage">Creator-review draft.</strong> All chapter text is
            included in this file. Progress controls are simulations, not real rewards or spending.
          </p>
          <label className="flex cursor-pointer items-center gap-2 font-bold">
            <input
              type="checkbox"
              checked={author}
              onChange={(e) => setAuthor(e.target.checked)}
              className="accent-sage"
            />
            Creator view · spoilers
          </label>
        </div>
        <header className="grid items-center gap-5 border-b border-line py-8 sm:grid-cols-[1fr_150px]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.2em] text-sage">
              Dove / the origin archive
            </p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-tight sm:text-5xl">
              The Unsent
              <br />
              <span className="text-sage">Message.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base font-semibold leading-relaxed">{draft.tagline}</p>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{draft.premise}</p>
          </div>
          <div className="hidden sm:block">
            <DoveFace size={150} mood="curious" loadFonts={false} />
          </div>
        </header>
        <section
          className="mt-5 grid gap-4 rounded-3xl border border-line bg-paper p-5 sm:grid-cols-2"
          aria-label="Simulated progression"
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <label
                htmlFor="story-earned"
                className="text-xs font-bold uppercase tracking-widest text-muted"
              >
                Personal archive
              </label>
              <span className="rounded-full bg-sage-pale px-3 py-1 text-xs font-bold text-sage">
                {progress.rank.name}
              </span>
            </div>
            <div className="mt-3 flex items-end gap-2">
              <strong className="text-3xl font-extrabold" data-testid="story-earned-count">
                {earned}
              </strong>
              <span className="pb-1 text-xs text-muted">
                eligible lifetime tokens earned · simulated
              </span>
            </div>
            <input
              id="story-earned"
              aria-label="Simulated earned tokens"
              type="range"
              min={0}
              max={300}
              value={earned}
              onChange={(e) => setEarned(Number(e.target.value))}
              className="mt-3 w-full accent-sage"
            />
            <p className="mt-2 text-xs text-muted" data-testid="story-progress">
              {progress.unlocked.length}/12 main chapters unlocked.{' '}
              {progress.next
                ? `${progress.next.tokens - earned} more earned tokens to the next chapter.`
                : 'The complete origin is unlocked. No purchase needed.'}
            </p>
          </div>
          <div>
            <label
              htmlFor="story-signals"
              className="text-xs font-bold uppercase tracking-widest text-muted"
            >
              Community signals
            </label>
            <div className="mt-3 flex items-end gap-2">
              <strong className="text-3xl font-extrabold">{signals.toLocaleString()}</strong>
              <span className="pb-1 text-xs text-muted">
                qualifying contributor-days · simulated
              </span>
            </div>
            <input
              id="story-signals"
              aria-label="Simulated community signals"
              type="range"
              min={0}
              max={5000}
              step={100}
              value={signals}
              onChange={(e) => setSignals(Number(e.target.value))}
              className="mt-3 w-full accent-sage"
            />
            <p className="mt-2 text-xs text-muted">
              Opens supplementary mysteries, never your main ending. Reveals wait until the relevant
              personal chapter has been read.
            </p>
          </div>
        </section>
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-3xl border border-line bg-paper p-4">
            <p className="mb-3 px-2 text-xs font-bold uppercase tracking-widest text-muted">
              Twelve remembered fragments
            </p>
            <div
              className="grid max-h-[240px] gap-1 overflow-y-auto lg:max-h-[580px]"
              aria-label="Main chapters"
            >
              {draft.chapters.map((c, i) => {
                const open = progress.unlocked.includes(c.id);
                return (
                  <button
                    key={c.id}
                    onClick={() => select(i)}
                    className={`rounded-xl border p-3 text-left ${i === selected ? 'border-sage bg-sage-pale' : 'border-transparent hover:bg-cream'}`}
                    aria-pressed={i === selected}
                    data-testid={`chapter-${c.number}`}
                  >
                    <span className="block text-xs text-muted">
                      {c.number === 0
                        ? 'Prologue'
                        : `Fragment ${String(c.number).padStart(2, '0')}`}{' '}
                      · {c.tokens} earned
                    </span>
                    <strong className="mt-1 block text-sm">{c.title}</strong>
                    <span className="mt-1 block text-xs text-sage">
                      {open
                        ? 'Unlocked · no charge'
                        : author
                          ? 'Creator preview · player locked'
                          : 'Locked'}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
          <article
            className="overflow-hidden rounded-3xl border border-line bg-paper"
            aria-labelledby="story-chapter-title"
          >
            <div className="flex items-center gap-4 border-b border-line p-5">
              <DoveFace
                size={78}
                mood={canRead ? (chapter.expression as DoveExpression) : 'thinking'}
                loadFonts={false}
              />
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-sage">
                  {chapter.number === 0 ? 'Prologue' : `Fragment ${chapter.number}`} /{' '}
                  {author ? 'Creator manuscript' : 'Player view'}
                </p>
                <h2 id="story-chapter-title" className="mt-1 text-xl font-extrabold">
                  {chapter.title}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  {chapter.tokens} earned tokens · main story · free to read
                </p>
              </div>
            </div>
            {canRead ? (
              <div className="p-5 sm:p-7">
                <p className="mb-5 rounded-xl bg-cream px-4 py-3 text-xs font-semibold text-muted">
                  Recovered keepsake: {chapter.artifact}
                </p>
                <div className="space-y-4 text-sm leading-7" data-testid="story-prose">
                  {chapter.paragraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
                <blockquote className="mt-6 border-l-4 border-sage pl-4 text-lg font-bold leading-relaxed">
                  “{chapter.line}”
                </blockquote>
                {author && (
                  <div className="mt-6 rounded-2xl border border-line bg-sage-pale p-4 text-xs leading-relaxed">
                    <strong>Writer's reveal:</strong> {chapter.reveal}
                    <p className="mt-2">
                      <strong>Question carried forward:</strong> {chapter.question}
                    </p>
                  </div>
                )}
                <div className="mt-6 flex justify-between gap-2">
                  <button
                    className={button}
                    disabled={selected === 0}
                    onClick={() => select(Math.max(0, selected - 1))}
                  >
                    ← Previous
                  </button>
                  <button
                    className={button}
                    disabled={selected === 11}
                    onClick={() => select(Math.min(11, selected + 1))}
                  >
                    Next fragment →
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-7" data-testid="story-locked">
                <h3 className="text-lg font-bold">This part of the archive is still quiet.</h3>
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  Earn {Math.max(0, chapter.tokens - earned)} more eligible tokens through your own
                  progress. Reading will not spend them. There is no countdown and nothing to lose
                  by taking a break.
                </p>
                <p className="mt-4 text-xs text-sage">
                  This creator preview includes all manuscript text; it is not production spoiler
                  protection.
                </p>
              </div>
            )}
          </article>
        </div>
        <section className="mt-6">
          <h2 className="text-xl font-extrabold">A bigger world. Not a bigger obligation.</h2>
          <p className="mt-2 text-sm text-muted">
            Shared discoveries are additional rooms, not missing pages from your ending.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {draft.community.map((c) => {
              const available = progress.communityAvailable.includes(c.id);
              return (
                <article key={c.id} className="rounded-2xl border border-line bg-paper p-5">
                  <p className="text-xs font-bold uppercase tracking-widest text-sage">
                    Community mystery · {c.contributions.toLocaleString()} signals
                  </p>
                  <h3 className="mt-2 text-base font-extrabold">{c.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted">{c.reward}</p>
                  <p className="mt-3 text-xs font-semibold">
                    {available
                      ? 'Available in this simulation'
                      : `Needs shared milestone + personal fragment ${c.afterChapter} read`}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
        <section className="mt-6">
          <h2 className="text-xl font-extrabold">Optional extras, never the truth for sale.</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {draft.extras.map((e) => (
              <article key={e.id} className="rounded-2xl border border-line bg-paper p-5">
                <p className="text-xs font-bold uppercase tracking-widest text-sage">
                  {e.kind} · proposed {e.powerCost} Power
                </p>
                <h3 className="mt-2 text-base font-extrabold">{e.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-muted">{e.description}</p>
                <p className="mt-3 text-xs text-muted">
                  After fragment {e.afterChapter}. Planned extra only—no purchase button is
                  connected.
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="mt-6 rounded-3xl border border-line bg-sage-pale p-5">
          <h2 className="text-sm font-extrabold">The rule behind the story</h2>
          <p className="mt-2 text-sm leading-relaxed">
            Dove's origin can be a reward for progress. His wellbeing must never be a bill the user
            has to pay. Taking a break does not hurt him, erase chapters, or make him disappointed
            in you.
          </p>
        </section>
        <footer className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
          Draft milestone numbers and prices need playtesting. Archive titles are permanent story
          ranks, separate from the app's existing weekly leagues. This fictional world does not
          claim platform affiliation or access to other apps. Story recovery is not access to
          private user memories. No wallet, community counter, reward, or entitlement has been
          changed.
        </footer>
      </div>
    </main>
  );
}
