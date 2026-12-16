/**
 * Dove-authored email — the part that makes an email sound like Dove.
 *
 * What already existed: `sendEmail` (a thin Resend wrapper) and three fixed
 * transactional templates (welcome, security, password reset). What did NOT
 * exist: a way for Dove to draft a *real* email about *this* user's actual
 * situation — a habit reminder that mentions the habit by name, a nudge that
 * knows the streak is about to break, a weekly summary with real numbers.
 *
 * No model call. Everything here is composed from the user's own data, so a
 * reminder costs nothing and still says something specific. That is the whole
 * point: an email that says "you have not run since Tuesday" beats a pretty
 * one that says "remember your habits".
 *
 * Safety rules baked in, because email is the one place a bug is unrecoverable:
 *   - every non-essential email carries a working one-click unsubscribe
 *   - nothing sends twice (caller passes a dedupe key; see emailDedupeKey)
 *   - a plain-text part is always generated, never HTML-only
 *   - the subject is bounded and stripped of newlines (header injection)
 */

import { config } from '../../config.js';
import { buildUnsubscribeUrl } from './resend.js';

export type EmailKind =
  | 'habit_reminder'
  | 'streak_risk'
  | 'daily_summary'
  | 'weekly_review'
  | 'comeback';

export type EmailDraft = {
  kind: EmailKind;
  to: string;
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
  /** stable key so the same email cannot be sent twice for the same day */
  dedupeKey: string;
};

export type EmailUserContext = {
  email: string;
  firstName: string;
  timezone: string;
  habitNames: string[];
  completedToday: string[];
  openToday: string[];
  topStreak?: { name: string; streak: number } | null;
  consistency7d?: number | null;
  daysSinceLastCheckIn?: number | null;
  unsubscribeUrl?: string;
};

const MAX_SUBJECT = 78;

/** Subjects are single-line by definition; strip anything that could inject headers. */
function cleanSubject(s: string): string {
  return s
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, MAX_SUBJECT);
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Deterministic dedupe key: same kind, same user, same calendar day.
 * Pass this to your send log so a retry or a double-invocation cannot spam.
 */
export function emailDedupeKey(kind: EmailKind, email: string, day: string): string {
  return `${kind}:${email.trim().toLowerCase()}:${day}`;
}

function shell(opts: {
  title: string;
  bodyHtml: string;
  cta?: { label: string; url: string };
  unsubscribeUrl: string;
  footerNote?: string;
}): string {
  const cta = opts.cta
    ? `<p style="margin: 28px 0 8px;">
         <a href="${esc(opts.cta.url)}" style="background:#0f172a;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">${esc(opts.cta.label)}</a>
       </p>`
    : '';
  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 14px;color:#0f172a;font-size:22px;">${esc(opts.title)}</h2>
      ${opts.bodyHtml}
      ${cta}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:26px 0;" />
      <p style="font-size:12px;color:#64748b;line-height:1.5;">
        ${opts.footerNote ? esc(opts.footerNote) + '<br />' : ''}
        Dove OS · Mirodove (support@mirodove.app)<br />
        <a href="${esc(opts.unsubscribeUrl)}" style="color:#64748b;">Unsubscribe in one click</a>
      </p>
    </div>
  `;
}

function para(t: string): string {
  return `<p style="line-height:1.65;color:#334155;margin:0 0 14px;">${esc(t)}</p>`;
}

function list(items: string[]): string {
  return `<ul style="padding-left:20px;color:#334155;line-height:1.7;margin:0 0 16px;">${items
    .map((i) => `<li>${esc(i)}</li>`)
    .join('')}</ul>`;
}

function appUrl(path = ''): string {
  const base = config.appPublicUrl ?? 'https://dove-vqpqz.sevalla.app';
  return `${base.replace(/\/$/, '')}${path}`;
}

/**
 * The main entry point. Returns a ready-to-send draft, or null when there is
 * genuinely nothing worth saying — silence is better than a hollow email.
 */
export function draftDoveEmail(kind: EmailKind, ctx: EmailUserContext): EmailDraft | null {
  const unsub = ctx.unsubscribeUrl ?? buildUnsubscribeUrl(ctx.email);
  const name = ctx.firstName || 'there';
  const headers = {
    'List-Unsubscribe': `<${unsub}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };

  switch (kind) {
    case 'habit_reminder': {
      if (ctx.openToday.length === 0) return null; // nothing open, say nothing
      const subject = cleanSubject(
        ctx.openToday.length === 1
          ? `Still open today: ${ctx.openToday[0]}`
          : `${ctx.openToday.length} habits still open today`,
      );
      const body = [
        para(
          `${name}, you are ${ctx.completedToday.length} of ${
            ctx.completedToday.length + ctx.openToday.length
          } through today's list.`,
        ),
        list(ctx.openToday.slice(0, 6)),
        ctx.topStreak
          ? para(
              `Your longest live streak is ${ctx.topStreak.name}, ${ctx.topStreak.streak} days. Worth protecting.`,
            )
          : '',
      ].join('');
      return {
        kind,
        to: ctx.email,
        subject,
        headers,
        html: shell({
          title: 'A few things left today',
          bodyHtml: body,
          cta: { label: 'Open Dove', url: appUrl('/today') },
          unsubscribeUrl: unsub,
          footerNote: 'You get these because you turned on daily reminders.',
        }),
        text: `${name}, ${ctx.openToday.length} still open today:\n${ctx.openToday
          .map((h) => `  - ${h}`)
          .join('\n')}\n\nOpen Dove: ${appUrl('/today')}\n\nUnsubscribe: ${unsub}`,
        dedupeKey: emailDedupeKey(kind, ctx.email, new Date().toISOString().slice(0, 10)),
      };
    }

    case 'streak_risk': {
      const s = ctx.topStreak;
      if (!s || s.streak < 3 || ctx.openToday.length === 0) return null;
      const subject = cleanSubject(`${s.streak} days of ${s.name} — don't drop it now`);
      return {
        kind,
        to: ctx.email,
        subject,
        headers,
        html: shell({
          title: `${s.streak} days and counting`,
          bodyHtml: [
            para(`${name}, you have kept ${s.name} going for ${s.streak} straight days.`),
            para(
              'It is not done yet today. That is the only thing standing between you and day ' +
                (s.streak + 1) +
                '.',
            ),
          ].join(''),
          cta: { label: `Check off ${s.name}`, url: appUrl('/today') },
          unsubscribeUrl: unsub,
        }),
        text: `${name}, ${s.name} is at ${s.streak} days but not checked off today.\n\nOpen Dove: ${appUrl('/today')}\n\nUnsubscribe: ${unsub}`,
        dedupeKey: emailDedupeKey(kind, ctx.email, new Date().toISOString().slice(0, 10)),
      };
    }

    case 'daily_summary': {
      const total = ctx.completedToday.length + ctx.openToday.length;
      if (total === 0) return null;
      const done = ctx.completedToday.length;
      const clean = done === total;
      const subject = cleanSubject(
        clean ? `Clean sheet: all ${total} done today` : `${done} of ${total} done today`,
      );
      return {
        kind,
        to: ctx.email,
        subject,
        headers,
        html: shell({
          title: clean ? 'Nothing left on the list' : 'Where today landed',
          bodyHtml: [
            para(
              clean
                ? `${name}, all ${total} habits are checked off. That is the whole list.`
                : `${name}, ${done} done and ${ctx.openToday.length} still open.`,
            ),
            ctx.completedToday.length
              ? list(ctx.completedToday.slice(0, 8).map((h) => `✓ ${h}`))
              : '',
            ctx.openToday.length
              ? para(`Still open: ${ctx.openToday.slice(0, 6).join(', ')}.`)
              : '',
            ctx.consistency7d != null ? para(`7-day consistency: ${ctx.consistency7d}%.`) : '',
          ].join(''),
          cta: { label: 'Open Dove', url: appUrl('/today') },
          unsubscribeUrl: unsub,
          footerNote: 'You get these because you turned on daily summaries.',
        }),
        text: `${name}, ${done} of ${total} done today.\n\nDone: ${
          ctx.completedToday.join(', ') || 'none'
        }\nOpen: ${ctx.openToday.join(', ') || 'none'}\n\nOpen Dove: ${appUrl('/today')}\n\nUnsubscribe: ${unsub}`,
        dedupeKey: emailDedupeKey(kind, ctx.email, new Date().toISOString().slice(0, 10)),
      };
    }

    case 'weekly_review': {
      if (ctx.consistency7d == null && !ctx.topStreak) return null;
      const subject = cleanSubject(
        ctx.consistency7d != null
          ? `Your week: ${ctx.consistency7d}% consistency`
          : 'Your week in habits',
      );
      const rows: string[] = [];
      if (ctx.consistency7d != null) rows.push(`7-day consistency ${ctx.consistency7d}%`);
      if (ctx.topStreak)
        rows.push(`Longest live streak: ${ctx.topStreak.name} (${ctx.topStreak.streak} days)`);
      if (ctx.habitNames.length) rows.push(`Tracking ${ctx.habitNames.length} habits`);
      return {
        kind,
        to: ctx.email,
        subject,
        headers,
        html: shell({
          title: 'The week behind you',
          bodyHtml: [para(`${name}, here is the honest version.`), list(rows)].join(''),
          cta: { label: 'See the full breakdown', url: appUrl('/overview') },
          unsubscribeUrl: unsub,
          footerNote: 'You get these because you turned on weekly reviews.',
        }),
        text: `${name}, your week:\n${rows.map((r) => `  - ${r}`).join('\n')}\n\nOpen Dove: ${appUrl('/overview')}\n\nUnsubscribe: ${unsub}`,
        dedupeKey: emailDedupeKey(kind, ctx.email, new Date().toISOString().slice(0, 10)),
      };
    }

    case 'comeback': {
      const d = ctx.daysSinceLastCheckIn;
      if (d == null || d < 3) return null; // never guilt someone after a day off
      const subject = cleanSubject(`${name}, it has been ${d} days`);
      return {
        kind,
        to: ctx.email,
        subject,
        headers,
        html: shell({
          title: 'Still here',
          bodyHtml: [
            para(`${name}, it has been ${d} days since your last check-in.`),
            para('No lecture. Pick one habit, do that one, and the rest usually follows.'),
            ctx.openToday.length ? para(`Easiest one to start with: ${ctx.openToday[0]}.`) : '',
          ].join(''),
          cta: { label: 'Start with one', url: appUrl('/today') },
          unsubscribeUrl: unsub,
        }),
        text: `${name}, it has been ${d} days.\n\nNo lecture — just pick one.\nOpen Dove: ${appUrl('/today')}\n\nUnsubscribe: ${unsub}`,
        dedupeKey: emailDedupeKey(kind, ctx.email, new Date().toISOString().slice(0, 10)),
      };
    }

    default:
      return null;
  }
}

/**
 * Guard rails, callable from tests and from the scheduler.
 */
export function validateDraft(draft: EmailDraft): string[] {
  const problems: string[] = [];
  if (!draft.subject || draft.subject.length > MAX_SUBJECT) problems.push('subject length');
  if (/[\r\n]/.test(draft.subject)) problems.push('subject has newline (header injection)');
  if (!draft.text || draft.text.trim().length < 20) problems.push('missing plain-text part');
  if (!draft.html.includes(draft.headers['List-Unsubscribe'].slice(1, -1))) {
    problems.push('unsubscribe link not present in html');
  }
  if (!draft.dedupeKey) problems.push('missing dedupe key');
  return problems;
}
