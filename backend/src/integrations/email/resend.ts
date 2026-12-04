import { config } from '../../config.js';

export type SendEmailInput = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
};

export type SendEmailResult = {
  sent: boolean;
  id?: string;
  error?: string;
};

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
  return sendEmail(
    {
      to,
      subject: 'Welcome to Dove OS',
      text: `Hi ${firstName},\n\nWelcome to Dove OS — your AI habit coach, daily scheduler, fitness companion, and business validation workspace.\n\nOpen Dove anytime to set your daily rhythm and start your first streak.\n\n— Team Dove`,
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
          <p style="font-size: 12px; color: #64748b;">Dove OS · Sent via Resend</p>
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
