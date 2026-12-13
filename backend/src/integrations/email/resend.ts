import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { config } from '../../config.js';
import type { AppDatabase } from '../../db/client.js';
import { auditEmailLog } from '../../db/schema.js';
import { signUnsubscribeToken } from '../../lib/tokens.js';

export type SendEmailInput = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
};

export function buildUnsubscribeUrl(email: string): string {
  const base = config.appPublicUrl ?? 'https://dove-vqpqz.sevalla.app';
  const token = signUnsubscribeToken(email);
  return `${base}/api/v1/auth/unsubscribe?token=${encodeURIComponent(token)}`;
}

export async function isEmailUnsubscribed(db: AppDatabase, email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const [row] = await db
    .select({ id: auditEmailLog.id })
    .from(auditEmailLog)
    .where(
      and(
        eq(auditEmailLog.recipientEmail, normalized),
        eq(auditEmailLog.eventType, 'marketing_unsubscribed'),
      ),
    )
    .limit(1);
  return Boolean(row);
}

export type SendEmailResult = {
  sent: boolean;
  id?: string;
  error?: string;
};

function isSuppressedTestRecipient(recipient: string): boolean {
  const lower = recipient.trim().toLowerCase();
  return (
    lower.endsWith('@example.com') ||
    lower.endsWith('@example.org') ||
    lower.endsWith('@example.net') ||
    lower.endsWith('.test') ||
    lower.endsWith('.invalid') ||
    lower.endsWith('.localhost')
  );
}

/**
 * Sends transactional emails using Resend's REST API (`fetch`-based so it
 * works natively in Cloudflare Workers as well as Node).
 */
export async function sendEmail(
  input: SendEmailInput,
  overrides?: { apiKey?: string; fromEmail?: string },
): Promise<SendEmailResult> {
  const apiKey = overrides?.apiKey ?? config.resend.apiKey;
  const from = overrides?.fromEmail ?? config.resend.fromEmail;

  if (!apiKey) {
    return { sent: false, error: 'RESEND_API_KEY is not configured' };
  }

  const recipients = Array.isArray(input.to) ? input.to : [input.to];
  if (process.env.NODE_ENV === 'test' && !overrides?.apiKey) {
    return { sent: false, error: 'Suppressed live email delivery during automated tests' };
  }
  if (recipients.every(isSuppressedTestRecipient) && !overrides?.apiKey) {
    return { sent: false, error: 'Suppressed delivery to reserved test/example email domain' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: Array.isArray(input.to) ? input.to : [input.to],
        subject: input.subject,
        html: input.html,
        ...(input.text ? { text: input.text } : {}),
        ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        ...(input.headers ? { headers: input.headers } : {}),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      error?: string;
    };

    if (!response.ok) {
      return {
        sent: false,
        error: data.message || data.error || `Resend returned HTTP ${response.status}`,
      };
    }

    return { sent: true, id: data.id };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'Unable to reach Resend API',
    };
  }
}

export async function sendWelcomeEmail(
  to: string,
  name: string,
  overrides?: { apiKey?: string; fromEmail?: string },
): Promise<SendEmailResult> {
  const firstName = name.trim().split(/\s+/)[0] || 'there';
  const unsubUrl = buildUnsubscribeUrl(to);
  return sendEmail(
    {
      to,
      subject: 'Welcome to Dove OS',
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
      text: `Hi ${firstName},\n\nWelcome to Dove OS — your AI habit coach, daily scheduler, fitness companion, and business validation workspace.\n\nOpen Dove anytime to set your daily rhythm and start your first streak.\n\n— Team Dove\nMirodove / Dove OS · support@mirodove.app\nUnsubscribe from non-essential emails: ${unsubUrl}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
          <h2 style="margin: 0 0 12px; color: #0f172a;">Welcome to Dove OS, ${escapeHtml(firstName)}</h2>
          <p style="line-height: 1.6; color: #334155;">
            Your account is ready. Dove brings together your daily habit rhythm, adaptive calendar scheduling, guided workouts, and AI coaching in one calm workspace.
          </p>
          <p style="line-height: 1.6; color: #334155;">
            Start by setting your wake &amp; sleep window and checking off your first habit today.
          </p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
          <p style="font-size: 12px; color: #64748b; line-height: 1.5;">
            Dove OS · Mirodove Compliance (support@mirodove.app)<br />
            Don&rsquo;t want product updates or welcome tips?
            <a href="${escapeHtml(unsubUrl)}" style="color: #0f172a; text-decoration: underline;">Unsubscribe in one click</a>.
          </p>
        </div>
      `,
    },
    overrides,
  );
}

export type SecurityEmailEvent =
  | 'google_linked'
  | 'password_changed'
  | 'email_changed'
  | 'billing_updated'
  | 'subscription_cancelled'
  | 'account_deleted';

/**
 * Sends an automated confirmation email whenever a user changes their password,
 * email address, or billing details (and logs every dispatch in `audit_email_log`).
 */
export async function sendAccountSecurityEmail(
  db: AppDatabase,
  params: {
    userId: string | null;
    to: string;
    name: string;
    event: SecurityEmailEvent;
    summary: string;
  },
  overrides?: { apiKey?: string; fromEmail?: string },
): Promise<SendEmailResult> {
  const firstName = params.name.trim().split(/\s+/)[0] || 'there';
  const titles: Record<SecurityEmailEvent, string> = {
    google_linked: 'Security alert: Google sign-in was linked to your Dove account',
    password_changed: 'Security alert: Your Dove password was changed',
    email_changed: 'Security alert: Your Dove email address was updated',
    billing_updated: 'Confirmation: Your Dove subscription & billing plan changed',
    subscription_cancelled: 'Confirmation: Your Dove subscription has been cancelled',
    account_deleted: 'Confirmation: Your Dove account and data have been deleted',
  };
  const subject = titles[params.event];
  const timestamp = new Date().toISOString();

  const result = await sendEmail(
    {
      to: params.to,
      subject,
      text: `Hi ${firstName},\n\n${params.summary}\n\nTimestamp (UTC): ${timestamp}\n\nIf you did not authorize this change, please contact security@mirodove.app immediately.\n\n— Dove Security & Billing`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
          <h2 style="margin: 0 0 12px; color: #0f172a;">${escapeHtml(subject)}</h2>
          <p style="line-height: 1.6; color: #334155;">Hi ${escapeHtml(firstName)},</p>
          <p style="line-height: 1.6; color: #334155;">${escapeHtml(params.summary)}</p>
          <p style="font-size: 12px; color: #475569;">Timestamp (UTC): ${escapeHtml(timestamp)}</p>
          <p style="font-size: 13px; color: #334155;">
            If you did not make this change, contact our security team immediately.
          </p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
          <p style="font-size: 12px; color: #64748b;">Dove Account Security &amp; Billing</p>
        </div>
      `,
    },
    overrides,
  );

  try {
    await db.insert(auditEmailLog).values({
      id: randomUUID(),
      userId: params.userId,
      eventType: params.event,
      recipientEmail: params.to,
      subject,
      delivered: result.sent,
      createdAt: timestamp,
    });
  } catch {
    // Never fail an auth/billing request if audit logging hits a transient error.
  }

  return result;
}

export async function sendPasswordResetEmail(
  to: string,
  name: string,
  resetToken: string,
  overrides?: { apiKey?: string; fromEmail?: string },
): Promise<SendEmailResult> {
  const firstName = name.trim().split(/\s+/)[0] || 'there';
  const base = (config.appPublicUrl ?? 'https://dove-vqpqz.sevalla.app').replace(/\/+$/, '');
  const resetUrl = `${base}/reset-password#token=${encodeURIComponent(resetToken)}`;

  return sendEmail(
    {
      to,
      subject: 'Reset your Dove OS password (expires in 30 minutes)',
      text: `Hi ${firstName},\n\nWe received a request to reset your Dove OS password. This single-use link expires in 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email — your password will not change.\n\n— Dove Security`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
          <h2 style="margin: 0 0 12px; color: #0f172a;">Reset your Dove OS password</h2>
          <p style="line-height: 1.6; color: #334155;">Hi ${escapeHtml(firstName)},</p>
          <p style="line-height: 1.6; color: #334155;">
            Use the button below to choose a new password. For your security, this link works once and expires in <strong>30 minutes</strong>.
          </p>
          <p style="margin: 24px 0;">
            <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background: #0C0C0C; color: #FFFFF4; text-decoration: none; padding: 12px 20px; border-radius: 10px; font-weight: 600;">Reset Password</a>
          </p>
          <p style="font-size: 12px; color: #64748b; line-height: 1.5;">
            If you didn&rsquo;t request a password reset, you can ignore this email safely.
          </p>
        </div>
      `,
    },
    overrides,
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
