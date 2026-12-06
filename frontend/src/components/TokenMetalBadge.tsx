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
    gradient: 'from-amber-800/30 via-amber-900/20 to-stone-800/30',
    border: 'border-amber-700/40',
    text: 'text-amber-700 dark:text-amber-400',
    hex: '#b45309',
    ring: 'bg-amber-800/15',
  },
  bronze: {
    label: 'Bronze',
    gradient: 'from-orange-500/25 via-amber-700/20 to-orange-950/20',
    border: 'border-orange-500/40',
    text: 'text-orange-700 dark:text-orange-300',
    hex: '#cd7f32',
    ring: 'bg-orange-500/15',
  },
  silver: {
    label: 'Silver',
    gradient: 'from-slate-300/30 via-slate-400/15 to-zinc-700/20',
    border: 'border-slate-400/45',
    text: 'text-slate-700 dark:text-slate-200',
    hex: '#94a3b8',
    ring: 'bg-slate-400/15',
  },
  gold: {
    label: 'Gold',
    gradient: 'from-amber-400/30 via-yellow-500/20 to-amber-700/20',
    border: 'border-amber-400/50',
    text: 'text-amber-700 dark:text-amber-300',
    hex: '#f59e0b',
    ring: 'bg-amber-400/15',
  },
};

export function TokenCoinIcon({
  metal,
  className = 'h-5 w-5',
}: {
  metal: TokenMetalId;
  className?: string;
}) {
  const fills: Record<TokenMetalId, [string, string]> = {
    wood: ['#92400e', '#d97706'],
    bronze: ['#9a3412', '#fb923c'],
    silver: ['#475569', '#e2e8f0'],
    gold: ['#b45309', '#fde047'],
  };
  const [dark, light] = fills[metal];
  const gradId = `dove-coin-${metal}`;
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={light} />
          <stop offset="100%" stopColor={dark} />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill={`url(#${gradId})`} stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
      <path
        d="M11.5 11.2 H16.5 C19.8 11.2 22.1 13.3 22.1 16 C22.1 18.7 19.8 20.8 16.5 20.8 H11.5 Z"
        fill="rgba(255,255,255,0.92)"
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
  const metalStyle = METAL_STYLES[wallet.currentMetal.metal];

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#09090d');
    bg.addColorStop(0.55, '#12131c');
    bg.addColorStop(1, '#1a1525');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Glow accent
    const rad = ctx.createRadialGradient(w * 0.8, h * 0.2, 20, w * 0.8, h * 0.2, 340);
    rad.addColorStop(0, `${metalStyle.hex}44`);
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Outer border
    ctx.strokeStyle = `${metalStyle.hex}77`;
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Brand header
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
    ctx.fillText('DOVE · DISCIPLINE RANK CARD', 46, 72);

    ctx.fillStyle = metalStyle.hex;
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${wallet.currentMetal.name.toUpperCase()} (${wallet.currentMetal.multiplier}X POWER)`,
      46,
      106,
    );

    // User handle & crown
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px system-ui, -apple-system, sans-serif';
    const title = `${wallet.profile.hasCrown ? '👑 ' : ''}${wallet.profile.displayName}`;
    ctx.fillText(title, 46, 178);

    // League & Rank pill
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${leagueName} League  •  ${rankNum ? `Global Rank #${rankNum}` : 'Unranked (Opt-in active)'}`,
      46,
      218,
    );

    // 4 Stat boxes
    const stats = [
      { label: 'DOVE TOKENS', value: String(wallet.balances.totalTokensEarned) },
      { label: 'TOKEN POWER', value: `${wallet.balances.powerBalance} ⚡` },
      { label: 'TOTAL XP', value: `${wallet.xp.xpTotal} XP` },
      { label: 'FULL-DAY STREAK', value: `${wallet.xp.fullDayStreak}d 🔥` },
    ];
    const boxW = 196;
    const startX = 46;
    const boxY = 264;
    stats.forEach((s, idx) => {
      const x = startX + idx * (boxW + 14);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, boxY, boxW, 108);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, boxY, boxW, 108);

      ctx.fillStyle = '#a1a1aa';
      ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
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
  }, [open, wallet, leaderboard, leagueName, metalStyle.hex, rankNum]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-[#0d0e14] p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-400" />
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

        <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-black">
          <canvas ref={canvasRef} width={920} height={460} className="h-auto w-full" />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            <span>Code: <strong className="text-white">{wallet.profile.referralCode}</strong></span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={handleCopy}>
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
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
