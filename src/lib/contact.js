import { localizedSummary } from '@shared/translator-core.js';

/** Contact + share helpers for WhatsApp (wa.me) and email (mailto:) deep links. */

/** Normalizes a phone number to international format: "+" followed by 6–15 digits, or '' if invalid/empty. */
export function normalizeWhatsapp(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  let digits = raw.replace(/[^\d]/g, '');
  if (raw.startsWith('00')) digits = digits.slice(2);
  return digits.length >= 6 && digits.length <= 15 ? `+${digits}` : '';
}

export const isValidWhatsapp = (input) => !String(input || '').trim() || Boolean(normalizeWhatsapp(input));

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const normalizeEmail = (input) => String(input || '').trim().toLowerCase();
export const isValidEmail = (input) => !normalizeEmail(input) || (EMAIL_RE.test(normalizeEmail(input)) && normalizeEmail(input).length <= 120);

/** https://wa.me/{digits}?text=… — omit the phone to let the user pick a chat in WhatsApp. */
export function whatsappLink(phone, text) {
  const digits = normalizeWhatsapp(phone).replace('+', '');
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${query}`;
}

export function mailtoLink(email, subject, body) {
  const params = [];
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${normalizeEmail(email)}${params.length ? `?${params.join('&')}` : ''}`;
}

const appUrl = (path = '/') => (typeof window !== 'undefined' ? `${window.location.origin}${path}` : path);

/** Pre-formatted share message for a feed update. */
export function formatUpdateShare(update, workspaceName, lang = 'en') {
  const name = workspaceName || 'DevBrief';
  const summary = localizedSummary(update?.summary, update, lang);
  const headline = summary?.headline || update?.commits?.[0]?.message?.split('\n')[0] || 'New update';
  const bullets = (summary?.bullets || []).slice(0, 4).map((b) => `• ${b}`);
  const subject = `[${name}] ${headline}`;
  const body = [`${name} — project update`, '', headline, ...bullets, '', appUrl(`/#update-${update?.id || ''}`)].join('\n');
  return { subject, body };
}

/** Pre-formatted share message for a change request / suggestion. */
export function formatTicketShare(ticket, workspaceName) {
  const label = ticket?.kind === 'suggestion' ? 'Suggestion' : 'Change request';
  const subject = `[${workspaceName || 'DevBrief'}] ${label} #${ticket?.number ?? ''}: ${ticket?.title || ''}`;
  const body = [
    `${workspaceName || 'DevBrief'} — ${label} #${ticket?.number ?? ''}`,
    '',
    ticket?.title || '',
    ticket?.description ? `\n${ticket.description}` : '',
    '',
    `Status: ${ticket?.status || 'todo'} · Priority: ${ticket?.priority || 'medium'}`,
    appUrl('/requests'),
  ].join('\n');
  return { subject, body };
}
