import { useEffect, useRef, useState } from 'react';
import { Award, Check, Copy, Download, Share2, Sparkles, X } from 'lucide-react';
import type { TokenLeaderboardResponse, TokenMetalId, TokenWalletResponse } from '../lib/types';
import { Button, cx } from './ui';

export const METAL_STYLES: Record<
  TokenMetalId,
  {
    label: string;
    gradient: string;
    border: string;
    text: string;
    hex: string;
    ring: string;
  }
> = {
  wood: {
    label: 'Wood',
    gradient: 'from-zinc-100 via-white to-zinc-100 dark:from-zinc-900 dark:via-[#0c0c10] dark:to-zinc-900',
    border: 'border-zinc-300 dark:border-white/15',
    text: 'text-zinc-800 dark:text-zinc-200',
    hex: '#71717a',
    ring: 'bg-zinc-200 dark:bg-white/10',
  },
  bronze: {
    label: 'Bronze',
    gradient: 'from-zinc-100 via-zinc-50 to-zinc-200/70 dark:from-zinc-900 dark:via-[#101015] dark:to-zinc-800/70',
    border: 'border-zinc-400/70 dark:border-white/25',
    text: 'text-zinc-900 dark:text-zinc-100',
    hex: '#a1a1aa',
    ring: 'bg-zinc-200 dark:bg-white/15',
  },
  silver: {
    label: 'Silver',
    gradient: 'from-white via-zinc-100 to-zinc-200 dark:from-zinc-800/80 dark:via-[#141419] dark:to-zinc-900',
    border: 'border-zinc-500/70 dark:border-white/35',
    text: 'text-zinc-950 dark:text-white',
    hex: '#d4d4d8',
    ring: 'bg-zinc-300 dark:bg-white/20',
  },
  gold: {
    label: 'Gold',
    gradient: 'from-zinc-950 via-zinc-900 to-zinc-800 dark:from-white dark:via-zinc-100 dark:to-zinc-200',
    border: 'border-zinc-950 dark:border-white',
    text: 'text-white dark:text-zinc-950',
    hex: '#ffffff',
    ring: 'bg-zinc-900 dark:bg-white',
  },
};

export function TokenCoinIcon({
  metal,
  className = 'h-5 w-5',
}: {
  metal: TokenMetalId;
  className?: string;
}) {
  const fills: Record<TokenMetalId, [string, string, string]> = {
    wood: ['#27272a', '#52525b', '#ffffff'],
    bronze: ['#3f3f46', '#71717a', '#ffffff'],
    silver: ['#71717a', '#d4d4d8', '#09090b'],
    gold: ['#09090b', '#27272a', '#ffffff'],
  };
  const [dark, light, mark] = fills[metal];
  const gradId = `dove-coin-${metal}`;
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={light} />
          <stop offset="100%" stopColor={dark} />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="1" />
      <path
        d="M11.5 11.2 H16.5 C19.8 11.2 22.1 13.3 22.1 16 C22.1 18.7 19.8 20.8 16.5 20.8 H11.5 Z"
        fill={mark}
      />
    </svg>
  );
}

export function TokenMetalBadge({
  metal,
  multiplier,
  compact = false,
}: {
  metal: TokenMetalId;
  multiplier?: number;
  compact?: boolean;
}) {
  const style = METAL_STYLES[metal];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border bg-gradient-to-r font-semibold',
        style.gradient,
        style.border,
        style.text,
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
      )}
    >
      <TokenCoinIcon metal={metal} className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      <span>{style.label}</span>
      {multiplier !== undefined && <span className="opacity-80">{multiplier}x</span>}
    </span>
  );
}

export function ShareRankCardModal({
  open,
  onClose,
  wallet,
  leaderboard,
}: {
  open: boolean;
  onClose: () => void;
  wallet: TokenWalletResponse;
  leaderboard: TokenLeaderboardResponse | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  const rankNum = leaderboard?.myEntry?.rank ?? null;
  const leagueName = wallet.xp.league.name;

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Pure monochrome Black & White card background
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#050507');
    bg.addColorStop(0.55, '#0c0c10');
    bg.addColorStop(1, '#141418');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle white radial spotlight
    const rad = ctx.createRadialGradient(w * 0.82, h * 0.2, 20, w * 0.82, h * 0.2, 340);
    rad.addColorStop(0, 'rgba(255,255,255,0.12)');
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Outer monochrome frame
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Brand header
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.fillText('DOVE · DISCIPLINE RANK CARD', 46, 72);

    ctx.fillStyle = '#d4d4d8';
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${wallet.currentMetal.name.toUpperCase()} (${wallet.currentMetal.multiplier}X POWER)`,
      46,
      104,
    );

    // User handle & crown
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, -apple-system, sans-serif';
    const title = `${wallet.profile.hasCrown ? '♛ ' : ''}${wallet.profile.displayName}`;
    ctx.fillText(title, 46, 174);

    // League & Rank pill
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${leagueName} League  ·  ${rankNum ? `Global Rank #${rankNum}` : 'Opt-in active'}`,
      46,
      214,
    );

    // 4 Stat boxes
    const stats = [
      { label: 'DOVE TOKENS', value: String(wallet.balances.totalTokensEarned) },
      { label: 'TOKEN POWER', value: `${wallet.balances.powerBalance} ⚡` },
      { label: 'TOTAL XP', value: `${wallet.xp.xpTotal} XP` },
      { label: 'FULL-DAY STREAK', value: `${wallet.xp.fullDayStreak}d` },
    ];
    const boxW = 196;
    const startX = 46;
    const boxY = 264;
    stats.forEach((s, idx) => {
      const x = startX + idx * (boxW + 14);
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(x, boxY, boxW, 108);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, boxY, boxW, 108);

      ctx.fillStyle = '#a1a1aa';
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(s.label, x + 16, boxY + 34);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
      ctx.fillText(s.value, x + 16, boxY + 78);
    });

    // Referral CTA footer
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Join me on Dove & claim +10 Tokens with code: ${wallet.profile.referralCode}`,
      46,
      422,
    );
  }, [open, wallet, leaderboard, leagueName, rankNum]);

  if (!open) return null;

  const shareText = `I'm in the ${leagueName} League on Dove (${
    rankNum ? `Rank #${rankNum}` : 'climbing fast'
  }) with ${wallet.balances.totalTokensEarned} ${wallet.currentMetal.name}s, ${wallet.xp.xpTotal} XP, and a ${wallet.xp.fullDayStreak}-day streak! Join with code ${wallet.profile.referralCode} for +10 free Dove Tokens.`;

  const handleDownload = () => {
    if (!canvasRef.current) return;
    const link = document.createElement('a');
    link.download = `dove-rank-${wallet.profile.displayName.replace(/\s+/g, '-').toLowerCase()}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'My Dove Rank Card',
          text: shareText,
          url: window.location.origin,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopy();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-[#0a0a0e] p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-white" />
            <h3 className="text-base font-semibold">Shareable Dove Rank Card</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1 text-xs text-zinc-400">
          Post your rank & referral code anywhere — every friend who joins gives you both +10 Dove Tokens.
        </p>

        <div className="mt-4 overflow-hidden rounded-xl border border-white/15 bg-black">
          <canvas ref={canvasRef} width={920} height={460} className="h-auto w-full" />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-white" />
            <span>Code: <strong className="text-white">{wallet.profile.referralCode}</strong></span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={handleCopy}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Post'}
            </Button>
            <Button variant="secondary" onClick={handleDownload}>
              <Download className="h-3.5 w-3.5" />
              Save PNG
            </Button>
            <Button onClick={handleNativeShare}>
              <Share2 className="h-3.5 w-3.5" />
              Share Now
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
