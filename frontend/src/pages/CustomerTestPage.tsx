import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, Crown, Search, Upload, Users } from 'lucide-react';
import { DoveCardList } from '../components/DoveCards';
import { getClassBadgeClass, MarketSimulationStage } from '../components/MarketSimulationStage';
import { Alert, Button, ErrorAlert, PageHeader, cx } from '../components/ui';
import { useAuth, useUser } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { ApiError, api } from '../lib/api';
import { useAiStatus } from '../lib/hooks';
import type { CustomerTestResponse } from '../lib/types';

type BuyFilter = 'all' | 'yes' | 'maybe' | 'no';

export default function CustomerTestPage() {
  const navigate = useNavigate();
  const user = useUser();
  const { updateUser } = useAuth();
  const { invalidate } = useData();
  const toast = useToast();
  const voice = useVoice();
  const ai = useAiStatus();
  const aiReady = ai.data?.configured === true;
  const isBusiness = user.subscriptionTier === 'business';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [upgrading, setUpgrading] = useState(false);

  const upgradeToBusiness = async () => {
    if (upgrading) return;
    setUpgrading(true);
    setError(null);
    try {
      const res = await api.selectSubscription('business');
      updateUser(res.user);
      invalidate();
      toast.show('Switched to Dove Business ($29/month)', 'success');
    } catch (caught) {
      setError(caught as ApiError);
    } finally {
      setUpgrading(false);
    }
  };

  const [pitch, setPitch] = useState('');
  const [catalog, setCatalog] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingResult, setPendingResult] = useState<CustomerTestResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [result, setResult] = useState<CustomerTestResponse | null>(null);

  const [filter, setFilter] = useState<BuyFilter>('all');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '').trim().slice(0, 6000);
      if (content) setCatalog(content);
    };
    reader.readAsText(file);
  };

  const runTest = async (event: FormEvent) => {
    event.preventDefault();
    if (pitch.trim().length < 10 || busy) return;
    setBusy(true);
    setPendingResult(null);
    setError(null);
    try {
      const data = await api.customerTest(pitch.trim(), catalog);
      setPendingResult(data);
    } catch (caught) {
      setError(caught as ApiError);
      setBusy(false);
    }
  };

  const commitPendingResult = () => {
    if (!pendingResult) return;
    setResult(pendingResult);
    setFilter('all');
    setQuery('');
    setShowAll(false);
    if (voice.autoSpeak) voice.speakReply('customer-test-result', pendingResult);
    setPendingResult(null);
    setBusy(false);
  };

  const filteredPersonas = useMemo(() => {
    if (!result) return [];
    const term = query.trim().toLowerCase();
    return result.personas.filter((persona) => {
      if (filter !== 'all' && persona.wouldBuy !== filter) return false;
      if (!term) return true;
      return (
        persona.name.toLowerCase().includes(term) ||
        persona.role.toLowerCase().includes(term) ||
        persona.location.toLowerCase().includes(term) ||
        persona.objection.toLowerCase().includes(term) ||
        persona.liked.toLowerCase().includes(term)
      );
    });
  }, [result, filter, query]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="100-Customer Test"
        subtitle="Stress-test your product pitch across 100 diverse fictional customer personas before launching."
      />

      {!isBusiness && (
        <Alert tone="info" title="Included on the Business plan ($29/month)">
          <p>
            The 100-Customer Market Test, CSV product catalog analysis, and opt-in outreach drafts
            unlock on the <strong>Business</strong> tier.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" loading={upgrading} onClick={() => void upgradeToBusiness()}>
              <Crown className="h-3.5 w-3.5" aria-hidden />
              Switch to Business ($29/mo)
            </Button>
            <Link to="/plans" className="btn btn-secondary btn-sm">
              Compare all 3 plans
            </Link>
          </div>
        </Alert>
      )}

      {ai.error ? (
        <Alert tone="error" title="Could not check AI status">
          <p>{ai.error.message}</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={ai.refresh}>
            Try again
          </Button>
        </Alert>
      ) : (
        !ai.loading &&
        !aiReady && (
          <Alert tone="info" title="AI is not set up on the server yet">
            The customer simulation needs an API key in the backend settings.
          </Alert>
        )
      )}

      <form onSubmit={(e) => void runTest(e)} className="card space-y-4 p-4 sm:p-5">
        <div>
          <label htmlFor="pitch" className="label">
            Your product or service pitch
          </label>
          <textarea
            id="pitch"
            className="input min-h-28 resize-y"
            value={pitch}
            onChange={(event) => setPitch(event.target.value)}
            maxLength={4000}
            placeholder="Example: A monthly box of freshly roasted Zambian specialty coffee beans delivered to your door in Ndola and Lusaka for K280 per bag."
            disabled={!aiReady || busy}
          />
          <p className="mt-1 text-xs text-zinc-500">
            Include what you sell, who it is for, and your target price if you have one.
          </p>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="catalog" className="text-sm font-medium text-zinc-300">
              Product catalog or CSV (optional)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={handleFile}
              className="hidden"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!aiReady || busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden />
              Upload CSV
            </Button>
          </div>
          <textarea
            id="catalog"
            className="input min-h-20 resize-y font-mono text-xs"
            value={catalog}
            onChange={(event) => setCatalog(event.target.value)}
            maxLength={6000}
            placeholder="Product,Price,Notes&#10;Starter Bag 250g,280,Whole bean or ground"
            disabled={!aiReady || busy}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-zinc-500">
            Simulates 100 diverse personas across incomes, professions, and locations.
          </p>
          <Button
            type="submit"
            loading={busy}
            disabled={!isBusiness || !aiReady || pitch.trim().length < 10}
          >
            <BarChart3 className="h-4 w-4" aria-hidden />
            Run 100-Customer Test
          </Button>
        </div>
      </form>

      <ErrorAlert error={error} />

      {busy && (
        <MarketSimulationStage
          pitch={pitch}
          backendReady={Boolean(pendingResult)}
          onAnimationComplete={commitPendingResult}
        />
      )}

      {result && !busy && (
        <div className="space-y-6">
          {/* Summary metrics */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card p-4">
              <p className="text-xs font-medium text-zinc-400">Would buy</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-400">
                {result.stats.wouldBuy}
                <span className="text-sm font-normal text-zinc-500">/{result.stats.tested}</span>
              </p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium text-zinc-400">Maybe</p>
              <p className="mt-1 text-2xl font-semibold text-amber-400">{result.stats.maybe}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium text-zinc-400">Avg. interest</p>
              <p className="mt-1 text-2xl font-semibold text-white">
                {result.stats.averageInterest}
                <span className="text-sm font-normal text-zinc-500">/5</span>
              </p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-medium text-zinc-400">Typical price</p>
              <p className="mt-1 text-2xl font-semibold text-white">
                {result.stats.typicalPrice !== null
                  ? `${result.stats.currency} ${result.stats.typicalPrice}`
                  : '—'}
              </p>
              {result.stats.priceLow !== null && result.stats.priceHigh !== null && (
                <p className="mt-0.5 text-xs text-zinc-500">
                  Range: {result.stats.currency} {result.stats.priceLow}–{result.stats.priceHigh}
                </p>
              )}
            </div>
          </section>

          {/* Dove synthesis cards */}
          <section>
            <DoveCardList
              reply={result}
              replyId="customer-test-result"
              showQuickReplies
              onQuickReply={(text) =>
                navigate(`/chat?prompt=${encodeURIComponent(text)}`)
              }
            />
          </section>

          {/* Individual persona reactions */}
          <section className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Users className="h-4 w-4 text-zinc-400" aria-hidden />
                Customer reactions ({filteredPersonas.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500"
                  aria-hidden
                />
                <input
                  className="input pl-9"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Filter by role, city, objection…"
                  aria-label="Filter persona reactions"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {(
                [
                  ['all', `All (${result.personas.length})`],
                  ['yes', `Would buy (${result.stats.wouldBuy})`],
                  ['maybe', `Maybe (${result.stats.maybe})`],
                  ['no', `Would not (${result.stats.wouldNot})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={cx(
                    'chip border transition',
                    filter === key
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <ul className="mt-4 space-y-2.5">
              {(showAll ? filteredPersonas : filteredPersonas.slice(0, 12)).map((persona) => (
                <li
                  key={persona.id}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-white">
                          {persona.name}, {persona.age} · {persona.role}
                        </p>
                        <span
                          className={cx(
                            'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                            getClassBadgeClass(persona.income),
                          )}
                        >
                          {persona.income} class
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {persona.location}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {persona.maxPrice !== null && (
                        <span className="chip border border-white/10 bg-white/[0.05] text-zinc-300">
                          Max {result.stats.currency} {persona.maxPrice}
                        </span>
                      )}
                      <span
                        className={cx(
                          'chip border',
                          persona.wouldBuy === 'yes' &&
                            'border-emerald-500/25 bg-emerald-500/15 text-emerald-300',
                          persona.wouldBuy === 'maybe' &&
                            'border-amber-500/25 bg-amber-500/15 text-amber-300',
                          persona.wouldBuy === 'no' &&
                            'border-white/10 bg-white/[0.06] text-zinc-300',
                        )}
                      >
                        {persona.interest}/5 · {persona.wouldBuy}
                      </span>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-zinc-400">{persona.context}</p>
                  <div className="mt-2 grid gap-1.5 text-sm sm:grid-cols-2">
                    <p className="text-zinc-300">
                      <span className="font-medium text-emerald-400">Liked:</span> {persona.liked}
                    </p>
                    <p className="text-zinc-300">
                      <span className="font-medium text-amber-400">Objection:</span>{' '}
                      {persona.objection}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            {filteredPersonas.length > 12 && (
              <div className="mt-4 flex justify-center">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowAll((current) => !current)}
                >
                  {showAll
                    ? 'Show fewer'
                    : `Show all ${filteredPersonas.length} reactions`}
                </Button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
