/**
 * Input sanitization utilities to mitigate XSS and dangerous markup injection
 * on user-submitted strings while preserving safe punctuation and parameterized SQL safety.
 */

const SCRIPT_BLOCK_RE = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const STYLE_BLOCK_RE = /<style\b[^>]*>[\s\S]*?<\/style>/gi;
const DANGEROUS_TAG_RE =
  /<\/?(?:script|iframe|object|embed|applet|meta|link|base|form|svg|math|style)\b[^>]*>/gi;
const HTML_TAG_RE = /<\/?[a-z][a-z0-9-]*(?:\s+[^>]*)?>/gi;
const EVENT_HANDLER_RE = /\bon[a-z]{2,20}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const JS_PROTO_RE = /(?:javascript|vbscript|data:text\/html)\s*:/gi;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Strips executable HTML/script payloads, inline event handlers, dangerous URI schemes,
 * and NUL/control characters from plain-text inputs.
 */
export function sanitizeText(value: string): string {
  return value
    .replace(CONTROL_CHARS_RE, '')
    .replace(SCRIPT_BLOCK_RE, '')
    .replace(STYLE_BLOCK_RE, '')
    .replace(DANGEROUS_TAG_RE, '')
    .replace(HTML_TAG_RE, '')
    .replace(EVENT_HANDLER_RE, '')
    .replace(JS_PROTO_RE, '')
    .trim();
}

export function sanitizeOptionalText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return sanitizeText(value);
}

/**
 * Validates that an external URL is strictly HTTP(S) and free of javascript:/data: schemes.
 */
export function sanitizeHttpUrl(value: string): string | null {
  const cleaned = value.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned) return null;
  try {
    const url = new URL(cleaned);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}
