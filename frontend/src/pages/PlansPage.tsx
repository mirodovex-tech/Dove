import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';

type Plan = { id: string; name: string; priceMonthly: number; priceAnnual: number; launchPriceMonthly: number; launchPriceAnnual: number };
type Catalogue = { plans: Plan[]; pricingPolicy: { terms: string; checkoutEnabled: false; launch: { status: 'not_started' } } };
const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export default function PlansPage() {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [annual, setAnnual] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController(); setError('');
    api<Catalogue>('/subscriptions/plans', { auth: false, signal: abort.signal }).then(setCatalogue).catch(e => {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : 'Prices could not be loaded.');
    });
    return () => abort.abort();
  }, [attempt]);
  return <main className="min-h-screen bg-cream px-4 py-10 text-ink sm:px-8">
    <div className="mx-auto max-w-6xl">
      <nav className="flex justify-between text-sm font-bold"><Link to="/">← Dove home</Link><Link to="/settings">Your account</Link></nav>
      <header className="mx-auto mt-10 max-w-2xl text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-sage">Clear prices. You stay in control.</p>
        <h1 className="mt-3 text-4xl font-extrabold">A little less to carry.</h1>
        <p className="mt-4 text-muted">Choose the level of help that fits your day. This is a pricing preview, not an invitation to pay.</p>
        <p role="status" className="mt-5 rounded-xl border border-line bg-paper p-3 text-sm"><strong>Launch not started.</strong> No payment is taken here. The 30-day offer window has not begun.</p>
        <div className="mt-6 inline-flex flex-wrap justify-center gap-2" role="group" aria-label="Billing period">
          <button className={`rounded-xl border border-line px-5 py-3 font-bold ${!annual ? 'bg-ink text-white' : 'bg-paper'}`} aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly</button>
          <button className={`rounded-xl border border-line px-5 py-3 font-bold ${annual ? 'bg-ink text-white' : 'bg-paper'}`} aria-pressed={annual} onClick={() => setAnnual(true)}>Annual · 2 months equivalent savings</button>
        </div>
      </header>
      {error && <div role="alert" className="mt-6 text-center"><p>{error}</p><button className="mt-2 underline" onClick={() => setAttempt(n => n + 1)}>Retry loading prices</button></div>}
      {!catalogue && !error && <p role="status" className="mt-10 text-center">Loading approved prices…</p>}
      {catalogue && <>
        <section aria-label="Dove plans" className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {catalogue.plans.map(plan => {
            const free = plan.id === 'free', standard = annual ? plan.priceAnnual : plan.priceMonthly, founding = annual ? plan.launchPriceAnnual : plan.launchPriceMonthly;
            return <article key={plan.id} data-testid={`plan-${plan.id}`} className={`flex flex-col rounded-3xl border bg-paper p-6 ${plan.id === 'plus' ? 'border-sage shadow-lg' : 'border-line'}`}>
              <p className="min-h-5 text-xs font-bold uppercase tracking-widest text-sage">{plan.id === 'plus' ? 'Our core assistant plan' : free ? 'Start small' : 'Your pace, your plan'}</p>
              <h2 className="mt-2 text-2xl font-extrabold">{plan.name}</h2>
              <p className="mt-6 text-sm font-semibold">{free ? 'Always free basics' : 'Standard price'}</p>
              <p className="mt-1 text-3xl font-extrabold" data-testid="standard-price">{money(standard)}<span className="text-sm font-normal">/{annual ? 'year' : 'month'}</span></p>
              {!free && <div className="mt-5 rounded-2xl bg-sage-pale p-4"><p className="text-xs font-bold uppercase">Approved launch offer · not active</p><p className="mt-2 text-2xl font-extrabold" data-testid="launch-price">{money(founding)}<span className="text-sm font-normal">/{annual ? 'first year' : 'month'}</span></p><p className="mt-2 text-sm">{annual ? 'First year paid upfront. Then ' + money(standard) + '/year.' : 'First 12 months while your qualifying subscription stays active. Then ' + money(standard) + '/month.'}</p></div>}
              <p className="mt-5 text-sm text-muted">{free ? 'Explore everyday habits and limited AI assistance.' : plan.id === 'mid' ? 'Everyday planning and bounded AI assistance.' : plan.id === 'plus' ? 'The main assistant tier, with higher usage capacity.' : 'Higher-capacity assistance for demanding individual use.'}</p>
              <p className="mt-3 text-xs text-muted">{free ? 'Existing Free limits still apply.' : 'Usage limits still apply. This price preview does not add features or change existing entitlements.'}</p>
              <button disabled className="mt-6 rounded-xl border border-line px-4 py-3 text-sm font-bold opacity-60">{free ? 'Pricing preview' : 'Checkout not open'}</button>
            </article>;
          })}
        </section>
        <section aria-labelledby="pricing-terms" className="mt-8 rounded-3xl border border-line bg-paper p-6">
          <h2 id="pricing-terms" className="text-lg font-extrabold">Before you subscribe</h2>
          <p className="mt-3 text-sm leading-relaxed">{catalogue.pricingPolicy.terms}</p>
          <p className="mt-3 text-sm text-muted">USD. Annual totals are billed upfront, not monthly. The annual offer equals ten launch monthly payments; no further discount stacks. Existing subscription prices are determined by your billing agreement, not this catalogue.</p>
          <p className="mt-3 text-sm text-muted">Project-memory cards, unattended briefings and phone/business autonomy are not included as shipped promises here. Background work is still planned. Sending email or creating connected-service items requires separate human review.</p>
        </section>
      </>}
    </div>
  </main>;
}
