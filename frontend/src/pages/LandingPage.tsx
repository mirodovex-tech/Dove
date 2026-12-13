/**
 * The front door.
 *
 * Dove says what he does in one line, his face reacts to the line as it plays,
 * and the two things a visitor can do sit in real buttons underneath. The
 * headline builds itself; nothing here blocks the click.
 */
import { Link } from 'react-router-dom';
import { DoveFace } from '@/components/dove/DoveFace';
import { WordRevealHeadlineCopy } from '@/components/swishy/word-reveal-headline-copy';
import { useAuth } from '@/context/AuthContext';

export default function LandingPage() {
  const { status } = useAuth();
  const signedIn = status === 'signedIn';

  return (
    <div className="min-h-screen bg-cream text-ink">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2.5">
          <DoveFace size={34} mood="idle" loadFonts={false} />
          <span className="text-lg font-extrabold tracking-tight text-sage">Dove</span>
        </div>
        <nav className="flex items-center gap-2">
          <Link to="/plans" className="rounded-xl px-3 py-2 text-sm font-semibold text-sage">Pricing</Link>
          {signedIn ? (
            <Link
              to="/today"
              className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-sage"
            >
              Open today
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-xl px-3 py-2 text-sm font-semibold text-sage transition hover:bg-sage-pale"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-sage"
              >
                Get started
              </Link>
            </>
          )}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5">
        <section className="pt-6">
          <WordRevealHeadlineCopy
            showNav={false}
            headline="get ur life straight with Dove"
            keyword="Dove"
            highlightStyle="marker"
            subhead="Plan your day, stay on top of what matters, and give every task a place to land."
            ctaLabel=""
            secondaryLabel=""
            ctaColor="#FAF6EE"
            ctaTextColor="#FAF6EE"
            loop={false}
            headlineSize={1.15}
            backgroundColor="#FAF6EE"
            textColor="#1F2421"
            accentColor="#d9ff45"
            mutedColor="#6b6a66"
            style={{ width: '100%', aspectRatio: '1920 / 1080' }}
          />
        </section>

        <section className="mx-auto -mt-4 flex max-w-2xl flex-col items-center pb-20 text-center">
          <DoveFace size={132} mood="encouraging" speech="Small things, handled." loadFonts={false} />
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              to={signedIn ? '/today' : '/register'}
              className="rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-sage"
            >
              {signedIn ? 'Open today' : 'Get started'}
            </Link>
            <Link
              to="/login"
              className="rounded-xl border border-sage-soft bg-paper px-6 py-3 text-sm font-semibold text-sage transition hover:bg-white"
            >
              Sign in
            </Link>
          </div>
          <p className="mt-4 text-xs text-muted">
            Demo account: demo@example.com · Demo1234!
          </p>
        </section>
      </main>
    </div>
  );
}
