import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Coins,
  Copy,
  Crown,
  Flame,
  Gift,
  History,
  Lock,
  Map as MapIcon,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import {
  METAL_STYLES,
  ShareRankCardModal,
  TokenCoinIcon,
  TokenMetalBadge,
} from '../components/TokenMetalBadge';
import { Badge, Button, ErrorAlert, PageHeader, Skeleton, TokensSkeleton, cx } from '../components/ui';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';
import { useAsync, useDelayedLoading } from '../lib/hooks';
import type { TokenMetalId, TokenStoreItem } from '../lib/types';

type TabId = 'leaderboard' | 'store' | 'roadmap' | 'referrals';

const CATEGORY_LABELS: Record<TokenStoreItem['category'], { title: string; subtitle: string }> = {
  tier_passes: {
    title: 'Try Higher Tiers (24h Passes)',
    subtitle: 'Unlock out-of-tier Dove capabilities for 24 hours without changing your plan.',
  },
  power_ups: {
    title: 'Feature Power-Ups',
    subtitle: 'Add Streak Freezes, Deep AI reasoning turns, or 100-Customer Market Tests.',
  },
  discounts: {
    title: 'Future Upgrade Discounts',
    subtitle: 'Redeem tokens for instant % off coupons applied automatically at Checkout.',
  },
  rankings: {
    title: 'Leaderboard Boosts & Prestige',
    subtitle: 'Climb the Weekly & All-Time Top 100 and equip a Crown spotlight.',
  },
};

export default function TokensPage() {
  const { version, invalidate } = useData();
  const toast = useToast();

  const [tab, setTab] = useState<TabId>('leaderboard');
  const [scope, setScope] = useState<'weekly' | 'all_time'>('weekly');
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const [handleInput, setHandleInput] = useState<string>('');
  const [handleDirty, setHandleDirty] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [referralInput, setReferralInput] = useState('');
  const [claimingRef, setClaimingRef] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const walletReq = useAsync((signal) => api.tokenWallet(signal), [version]);
  const storeReq = useAsync((signal) => api.tokenStore(signal), [version]);
  const boardReq = useAsync((signal) => api.tokenLeaderboard(scope, signal), [version, scope]);
  const showTokensSkeleton = useDelayedLoading(!walletReq.data && walletReq.loading, 350);

  const wallet = walletReq.data;
  const store = storeReq.data;
  const board = boardReq.data;

  const handleRedeem = async (item: TokenStoreItem) => {
    if (redeemingId) return;
    const prevWallet = walletReq.data;

    // Rule 4 (Fix 03 · Taps): Update balance & perks immediately on tap, sync in background.
    walletReq.update((curr) => {
      if (!curr) return curr;
      const nextPower = Math.max(0, curr.balances.powerBalance - item.powerCost);
      return {
        ...curr,
        balances: {
          ...curr.balances,
          powerBalance: nextPower,
        },
        profile: {
          ...curr.profile,
          hasCrown: item.id === 'crown_7d' ? true : curr.profile.hasCrown,
        },
      };
    });

    setRedeemingId(item.id);
    try {
      const res = await api.redeemTokenItem(item.id);
      toast.show(res.message, 'success');
      invalidate();
    } catch (err) {
      walletReq.update(() => prevWallet);
      toast.show(errorMessage(err), 'error');
    } finally {
      setRedeemingId(null);
    }
  };

  const handleSaveProfile = async (nextShow?: boolean) => {
    setSavingProfile(true);
    try {
      const payload: { leaderboardHandle?: string | null; showOnLeaderboard?: boolean } = {};
      if (handleDirty) {
        payload.leaderboardHandle = handleInput.trim() ? handleInput.trim() : null;
      }
      if (nextShow !== undefined) {
        payload.showOnLeaderboard = nextShow;
      }
      await api.updateTokenProfile(payload);
      setHandleDirty(false);
      toast.show('Leaderboard profile updated', 'success');
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleClaimReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referralInput.trim()) return;
    setClaimingRef(true);
    try {
      const res = await api.claimReferralCode(referralInput.trim());
      toast.show(res.message, 'success');
      setReferralInput('');
      invalidate();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setClaimingRef(false);
    }
  };

  const copyReferralCode = async () => {
    if (!wallet) return;
    try {
      await navigator.clipboard.writeText(wallet.profile.referralCode);
      setCopiedCode(true);
      toast.show(`Copied ${wallet.profile.referralCode}`, 'success');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      toast.show('Could not copy referral code', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dove Tokens & Rankings"
        subtitle="Earn Wood, Bronze, Silver, or Gold tokens from daily discipline. Unlock higher-tier passes, future discounts, and climb the Top 100."
        actions={
          wallet ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setShareOpen(true)}>
                <Share2 className="h-4 w-4" />
                Share Rank Card
              </Button>
              <Link to="/plans" className="btn btn-primary btn-sm">
                <Crown className="h-4 w-4" />
                Upgrade Token Metal
              </Link>
            </div>
          ) : null
        }
      />

      {walletReq.error && <ErrorAlert error={walletReq.error} />}

      {!wallet ? (
        showTokensSkeleton ? (
          <TokensSkeleton />
        ) : null
      ) : (
        <>
          {/* Hero Token & League Overview (Monochrome B&W) */}
          <div className="card-tactile relative overflow-hidden p-5 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <TokenMetalBadge
                    metal={wallet.currentMetal.metal}
                    multiplier={wallet.currentMetal.multiplier}
                  />
                  <Badge tone="neutral">{wallet.currentMetal.tierName} Tier</Badge>
                  {wallet.effectiveTier !== wallet.tier && (
                    <Badge tone="emerald">
                      <Sparkles className="mr-1 h-3 w-3" />
                      Active Pass: {wallet.effectiveTier.toUpperCase()}
                    </Badge>
                  )}
                  {wallet.profile.activeDiscountPercent && (
                    <Badge tone="emerald">
                      <Tag className="mr-1 h-3 w-3" />
                      {wallet.profile.activeDiscountPercent}% Off Coupon Ready
                    </Badge>
                  )}
                  {wallet.profile.hasCrown && (
                    <Badge tone="emerald">
                      <Crown className="mr-1 h-3 w-3" />
                      Crown Active
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-baseline gap-4">
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Spendable Token Power
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-3xl font-bold text-zinc-950 dark:text-white">
                      <Zap className="h-6 w-6 text-zinc-950 dark:text-white" />
                      <span>{wallet.balances.powerBalance}</span>
                      <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400">
                        ({wallet.balances.totalTokensEarned} tokens earned)
                      </span>
                    </div>
                  </div>
                </div>

                <p className="max-w-2xl text-xs text-zinc-600 dark:text-zinc-400">
                  {wallet.currentMetal.tagline}. Every task grants{' '}
                  <strong className="text-zinc-950 dark:text-white">+1 {wallet.currentMetal.name}</strong> and completing all daily objectives grants{' '}
                  <strong className="text-zinc-950 dark:text-white">+{wallet.currentMetal.fullDayBonusTokens} bonus</strong>.
                </p>

                {/* Metal wallet pills */}
                <div className="flex flex-wrap gap-2 pt-1">
                  {(['wood', 'bronze', 'silver', 'gold'] as TokenMetalId[]).map((m) => (
                    <div
                      key={m}
                      className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs dark:border-white/15 dark:bg-white/[0.04]"
                    >
                      <TokenCoinIcon metal={m} className="h-3.5 w-3.5" />
                      <span className="font-medium capitalize text-zinc-700 dark:text-zinc-300">{m}</span>
                      <span className="font-bold text-zinc-950 dark:text-white">
                        {wallet.balances.byMetal[m]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* XP, League & Streak Right Column */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:w-[400px]">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/15 dark:bg-white/[0.04]">
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">League</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-zinc-950 dark:text-white">
                    <Trophy className="h-4 w-4 text-zinc-900 dark:text-white" />
                    <span>{wallet.xp.league.name}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {wallet.xp.nextLeague
                      ? `${Math.max(0, wallet.xp.nextLeague.minScore - wallet.xp.weeklyRankingScore)} pts to ${wallet.xp.nextLeague.name}`
                      : 'Top League'}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/15 dark:bg-white/[0.04]">
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Total XP</div>
                  <div className="mt-1 text-lg font-bold text-zinc-950 dark:text-white">
                    {wallet.xp.xpTotal} XP
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Level {wallet.xp.level} · {wallet.xp.weeklyXp} wk
                  </div>
                </div>

                <div className="col-span-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 sm:col-span-1 dark:border-white/15 dark:bg-white/[0.04]">
                  <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Full-Day Streak</div>
                  <div className="mt-1 flex items-center gap-1 text-lg font-bold text-zinc-950 dark:text-white">
                    <Flame className="h-4 w-4 text-zinc-900 dark:text-white" />
                    <span>{wallet.xp.fullDayStreak}d</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {board?.myEntry?.rank ? `Rank #${board.myEntry.rank}` : 'Opted in'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3 dark:border-white/10">
            {[
              { id: 'leaderboard', label: 'Leaderboard & Leagues', icon: Trophy },
              { id: 'store', label: 'Token Store & Unlocks', icon: ShoppingBag },
              { id: 'roadmap', label: 'Tier Reward Roadmap', icon: MapIcon },
              { id: 'referrals', label: 'Referrals & Ledger', icon: History },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as TabId)}
                  className={cx(
                    'inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition',
                    active
                      ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-zinc-950'
                      : 'border-[1.5px] border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-white/15 dark:bg-white/[0.04] dark:text-zinc-300 dark:hover:bg-white/[0.08]',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: LEADERBOARD & LEAGUES */}
          {tab === 'leaderboard' && (
            <div className="space-y-5">
              {board && (
                <div className="card-tactile p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                        Dove Leagues & Top 100
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Ranked by XP + Lifetime Token Power + Active Rank Boosts.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-white/10 dark:bg-white/[0.04]">
                      <button
                        type="button"
                        onClick={() => setScope('weekly')}
                        className={cx(
                          'rounded-md px-3 py-1 text-xs font-medium transition',
                          scope === 'weekly'
                            ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400',
                        )}
                      >
                        Weekly
                      </button>
                      <button
                        type="button"
                        onClick={() => setScope('all_time')}
                        className={cx(
                          'rounded-md px-3 py-1 text-xs font-medium transition',
                          scope === 'all_time'
                            ? 'bg-[#151717] text-white shadow-sm dark:bg-white dark:text-zinc-950'
                            : 'text-zinc-600 dark:text-zinc-400',
                        )}
                      >
                        All-Time
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-5">
                    {board.leagues.map((lg) => {
                      const isCurrent = lg.id === wallet.xp.league.id;
                      return (
                        <div
                          key={lg.id}
                          className={cx(
                            'rounded-xl border px-3 py-2 text-xs transition',
                            isCurrent
                              ? 'border-zinc-950 bg-[#151717] font-semibold text-white dark:border-white dark:bg-white dark:text-zinc-950'
                              : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-400',
                          )}
                        >
                          <div className="flex items-center justify-between">
                            <span>{lg.name}</span>
                            {isCurrent && <span className="text-[10px] font-bold">YOU</span>}
                          </div>
                          <div className="mt-0.5 text-[11px] opacity-80">{lg.minScore}+ score</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Public Handle & Privacy Controls */}
              <div className="card-tactile p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm font-semibold text-zinc-950 dark:text-white">
                      Your Public Handle ({wallet.profile.displayName})
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      Anonymous by default. Customize your handle or toggle visibility anytime.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={28}
                      placeholder={wallet.profile.displayName}
                      value={handleDirty ? handleInput : (wallet.profile.leaderboardHandle ?? '')}
                      onChange={(e) => {
                        setHandleInput(e.target.value);
                        setHandleDirty(true);
                      }}
                      className="h-9 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-950 outline-none focus:border-zinc-950 dark:border-white/20 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
                    />
                    <Button
                      size="sm"
                      disabled={!handleDirty || savingProfile}
                      onClick={() => handleSaveProfile()}
                    >
                      Save Handle
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={savingProfile}
                      onClick={() => handleSaveProfile(!wallet.profile.showOnLeaderboard)}
                    >
                      {wallet.profile.showOnLeaderboard ? 'Public: ON' : 'Public: Hidden'}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Top 100 Table */}
              <div className="card-tactile overflow-hidden">
                {!board ? (
                  <div className="space-y-2 p-4">
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                    <Skeleton className="h-12" />
                  </div>
                ) : board.top100.length === 0 ? (
                  <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    Complete your first habit today to claim Rank #1 on the board!
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-200 dark:divide-white/10">
                    {board.top100.map((entry) => (
                      <div
                        key={`${entry.rank}-${entry.displayName}`}
                        className={cx(
                          'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm transition',
                          entry.hasCrown && 'bg-zinc-100/80 dark:bg-white/[0.06]',
                          entry.isSelf && 'ring-1 ring-inset ring-zinc-950/30 dark:ring-white/30',
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={cx(
                              'flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold',
                              entry.rank === 1
                                ? 'bg-[#151717] text-white dark:bg-white dark:text-zinc-950'
                                : entry.rank === 2
                                  ? 'bg-zinc-700 text-white dark:bg-zinc-300 dark:text-zinc-950'
                                  : entry.rank === 3
                                    ? 'bg-zinc-500 text-white dark:bg-zinc-500 dark:text-white'
                                    : 'bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-300',
                            )}
                          >
                            {entry.rank}
                          </span>
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-zinc-950 dark:text-white">
                              {entry.hasCrown && <Crown className="h-4 w-4 text-zinc-950 dark:text-white" />}
                              <span>{entry.displayName}</span>
                              {entry.isSelf && <Badge tone="emerald">You</Badge>}
                              {entry.isBoosted && (
                                <Badge tone="neutral">
                                  <Zap className="mr-0.5 h-3 w-3" />
                                  Boosted
                                </Badge>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                              <TokenMetalBadge metal={entry.metal} compact />
                              <span>{entry.league}</span>
                              <span>· {entry.fullDayStreak}d streak</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-4 text-right">
                          <div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">Tokens</div>
                            <div className="font-semibold text-zinc-950 dark:text-white">
                              {entry.tokensEarned}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">XP</div>
                            <div className="font-semibold text-zinc-950 dark:text-white">
                              {entry.xp}
                            </div>
                          </div>
                          <div className="min-w-[74px]">
                            <div className="text-xs text-zinc-500 dark:text-zinc-400">Score</div>
                            <div className="font-bold text-zinc-950 dark:text-white">{entry.rankingScore}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: TOKEN STORE */}
          {tab === 'store' && (
            <div className="space-y-6">
              {!store ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Skeleton className="h-40" />
                  <Skeleton className="h-40" />
                  <Skeleton className="h-40" />
                </div>
              ) : (
                (['tier_passes', 'power_ups', 'discounts', 'rankings'] as const).map((cat) => {
                  const meta = CATEGORY_LABELS[cat];
                  const items = store.items.filter((i) => i.category === cat);
                  return (
                    <section key={cat} className="space-y-3">
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                            {meta.title}
                          </h3>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">{meta.subtitle}</p>
                        </div>
                        {cat === 'discounts' && wallet.profile.activeDiscountPercent && (
                          <Link
                            to="/plans"
                            className="text-xs font-semibold text-zinc-950 underline dark:text-white"
                          >
                            Apply your {wallet.profile.activeDiscountPercent}% coupon on Plans →
                          </Link>
                        )}
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {items.map((item) => (
                          <div key={item.id} className="card-tactile flex flex-col justify-between p-4">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <Badge tone={item.affordable ? 'emerald' : 'neutral'}>{item.badge}</Badge>
                                <span className="inline-flex items-center gap-1 text-sm font-bold text-zinc-950 dark:text-white">
                                  <Zap className="h-4 w-4" />
                                  {item.powerCost} Power
                                </span>
                              </div>
                              <h4 className="mt-3 text-sm font-semibold text-zinc-950 dark:text-white">
                                {item.name}
                              </h4>
                              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                                {item.description}
                              </p>
                            </div>

                            <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-white/10">
                              <Button
                                className="w-full"
                                variant={item.affordable ? 'primary' : 'secondary'}
                                disabled={!item.affordable || redeemingId !== null}
                                onClick={() => handleRedeem(item)}
                              >
                                {redeemingId === item.id ? (
                                  'Unlocking…'
                                ) : item.affordable ? (
                                  <>
                                    <Sparkles className="h-3.5 w-3.5" />
                                    Unlock for {item.powerCost} Power
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3.5 w-3.5" />
                                    Need {item.powerCost - wallet.balances.powerBalance} more Power
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: TIER REWARD ROADMAP */}
          {tab === 'roadmap' && (
            <div className="space-y-6">
              <div className="card-tactile p-5">
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                  Tier Token Metals: Same Work, Higher Purchasing Power
                </h3>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Every user earns <strong>1 token per task</strong> and <strong>+2 bonus tokens per full day</strong>. Your active tier determines the token metal and its multiplier!
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {wallet.allMetals.map((spec) => {
                    const isMine = spec.tierId === wallet.tier;
                    const style = METAL_STYLES[spec.metal];
                    const isSolidGold = spec.metal === 'gold';
                    return (
                      <div
                        key={spec.tierId}
                        className={cx(
                          'rounded-2xl border p-4 bg-gradient-to-br',
                          style.gradient,
                          style.border,
                          isMine && 'ring-2 ring-zinc-950 dark:ring-white',
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <TokenMetalBadge metal={spec.metal} multiplier={spec.multiplier} />
                          {isMine && <Badge tone="emerald">Current</Badge>}
                        </div>
                        <div
                          className={cx(
                            'mt-3 text-sm font-bold',
                            isSolidGold ? 'text-white dark:text-zinc-950' : 'text-zinc-950 dark:text-white',
                          )}
                        >
                          {spec.tierName} Tier · {spec.name}
                        </div>
                        <ul
                          className={cx(
                            'mt-2 space-y-1 text-xs',
                            isSolidGold ? 'text-zinc-200 dark:text-zinc-700' : 'text-zinc-600 dark:text-zinc-300',
                          )}
                        >
                          <li>• {spec.perTaskTokens} {spec.name} / task ({spec.multiplier} Power)</li>
                          <li>• +{spec.fullDayBonusTokens} {spec.name} / full day ({spec.fullDayBonusTokens * spec.multiplier} Power)</li>
                          <li>• +{spec.perTaskXp} XP per task</li>
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="card-tactile p-5">
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                  Reward-Giving Milestone Roadmap
                </h3>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Paid automatically in your tier metal ({wallet.currentMetal.name}, {wallet.currentMetal.multiplier}x power each) with anti-farming protection.
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {wallet.roadmap.map((step) => (
                    <div
                      key={step.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-white/10 dark:bg-white/[0.03]"
                    >
                      <div>
                        <Badge tone="neutral">{step.badge}</Badge>
                        <div className="mt-2 text-sm font-semibold text-zinc-950 dark:text-white">
                          {step.title}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {step.requirement}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-base font-bold text-zinc-950 dark:text-white">
                          +{step.tokens}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          = +{step.tokens * wallet.currentMetal.multiplier} Power
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: REFERRALS & LEDGER */}
          {tab === 'referrals' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card-tactile space-y-4 p-5">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-zinc-950 dark:text-white" />
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                    Invite Friends (+10 Tokens Each)
                  </h3>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Share your code below. When a friend enters it, you BOTH receive +10 Dove Tokens in your respective tier metals!
                </p>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-zinc-400 bg-zinc-50 px-4 py-3 dark:border-white/25 dark:bg-white/[0.04]">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Your Referral Code
                    </div>
                    <div className="text-lg font-bold tracking-wide text-zinc-950 dark:text-white">
                      {wallet.profile.referralCode}
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={copyReferralCode}>
                    {copiedCode ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copiedCode ? 'Copied' : 'Copy'}
                  </Button>
                </div>

                {!wallet.profile.hasClaimedReferral ? (
                  <form onSubmit={handleClaimReferral} className="space-y-2 pt-2">
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Have a friend’s referral code?
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="DOVE-XXXXXX"
                        value={referralInput}
                        onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                        className="h-9 flex-1 rounded-lg border border-zinc-300 bg-white px-3 text-sm uppercase text-zinc-950 outline-none focus:border-zinc-950 dark:border-white/20 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
                      />
                      <Button type="submit" disabled={claimingRef || !referralInput.trim()}>
                        <Gift className="h-4 w-4" />
                        Claim +10
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:border-white/15 dark:bg-white/[0.05] dark:text-zinc-200">
                    <ShieldCheck className="h-4 w-4" />
                    Referral welcome bonus already claimed!
                  </div>
                )}
              </div>

              <div className="card-tactile p-5">
                <div className="flex items-center gap-2">
                  <Coins className="h-5 w-5 text-zinc-950 dark:text-white" />
                  <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                    Recent Token Ledger
                  </h3>
                </div>

                {wallet.recentLedger.length === 0 ? (
                  <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
                    No token transactions yet. Check off your first habit on Today to earn your first Dove Token!
                  </p>
                ) : (
                  <div className="mt-3 max-h-[340px] divide-y divide-zinc-200 overflow-y-auto dark:divide-white/10">
                    {wallet.recentLedger.map((entry) => (
                      <div key={entry.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-zinc-950 dark:text-white">
                            {entry.description}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {new Date(entry.createdAt).toLocaleString()} · {entry.metal.toUpperCase()}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-bold text-zinc-950 dark:text-white">
                            {entry.powerDelta >= 0 ? `+${entry.powerDelta}` : entry.powerDelta} Power
                          </div>
                          {entry.xpDelta > 0 && (
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              +{entry.xpDelta} XP
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {wallet && (
        <ShareRankCardModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          wallet={wallet}
          leaderboard={board ?? null}
        />
      )}
    </div>
  );
}
