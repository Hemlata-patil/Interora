/**
 * Friendly & Witty Error Formatter
 *
 * Ensures users NEVER see raw stack traces, Prisma/SQL messages, network error
 * codes, or intimidating technical jargon. Clean validation and credential
 * messages are preserved so users still know what to fix in forms.
 */

const FUNNY_MESSAGES = {
  network: [
    'Looks like our server went out for a quick chai break. Check your internet and try again in a sec!',
    'Our connection slipped on a banana peel. Give your network a quick check and retry!',
    'Houston, we lost signal! Please check your connection and try again.',
  ],
  timeout: [
    'Whoa, that took longer than expected! The hamsters powering our servers are sprinting as fast as they can. Please try again.',
    'Looks like the server hit traffic on the way back. Give it one more click!',
    'That request got lost in thought. Mind trying again in a moment?',
  ],
  database: [
    'Our database is taking a quick power nap. Give it a few seconds and try again!',
    'The database went to grab a coffee — it should be right back in a moment!',
    'Our data vault is temporarily stretching its legs. Please retry in a few seconds!',
  ],
  server: [
    'Oops! Something tripped over a cable behind the scenes. Our tech gremlins are already fixing it — try again in a moment!',
    'Well, that was unexpected! Even good apps have clumsy moments. Please try again shortly.',
    'Something went a bit sideways on our end. Give it another shot in a moment!',
  ],
  rateLimit: [
    'Whoa, slow down speedy! Take a quick breather and try again in a few seconds.',
    'Easy there, keyboard ninja! Wait a moment and give it another go.',
  ],
  notFound: [
    'We looked everywhere — even under the virtual couch — and could not find that!',
    'Looks like that page or record packed its bags and went on vacation.',
  ],
  forbidden: [
    'Hold up! This corner is VIP-only and your pass does not cover it.',
    'Nice try, explorer! You do not have permission to peek in here.',
  ],
  session: [
    'Your session wandered off for a snack. Please sign in again to continue!',
    'Time flew by and your session expired. Log back in and we will pick right up!',
  ],
  ai: [
    'Astra zoned out for a second while thinking too hard. Ask me that again!',
    'My AI brain had a tiny hiccup — give me one more try and I will get right on it!',
  ],
} as const;

const TECHNICAL_PATTERNS = [
  /prisma/i,
  /invalid\s+`?prisma/i,
  /unknown\s+field/i,
  /can't\s+reach\s+database/i,
  /connection\s+terminated/i,
  /econnrefused/i,
  /etimedout/i,
  /enotfound/i,
  /econnreset/i,
  /failed\s+to\s+fetch/i,
  /network\s*error/i,
  /network\s+request\s+failed/i,
  /load\s+failed/i,
  /unexpected\s+token/i,
  /json\.parse/i,
  /is\s+not\s+valid\s+json/i,
  /typeerror\s*:/i,
  /referenceerror\s*:/i,
  /syntaxerror\s*:/i,
  /aborterror/i,
  /timed\s*out/i,
  /postgresql:\/\//i,
  /\.neon\.tech/i,
  /\bep-[a-z0-9-]+/i,
  /node_modules/i,
  /\bat\s+[a-z0-9_$.]+\s*\(/i,
  /<!doctype/i,
  /<html[\s>]/i,
  /internal\s+server\s+error/i,
  /bad\s+gateway/i,
  /service\s+unavailable/i,
  /gateway\s+timeout/i,
  /route\s+not\s+found:/i,
  /sql/i,
  /p1\d{3}|p2\d{3}/i,
];

function pickMessage(list: readonly string[], seed = ''): string {
  if (list.length === 0) return 'Oops! Something went wrong. Please try again.';
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return list[hash % list.length];
}

export function looksTechnicalError(message?: string | null): boolean {
  if (!message || typeof message !== 'string') return false;
  const trimmed = message.trim();
  if (!trimmed) return false;
  if (trimmed.length > 260) return true; // Long multi-line dumps / stack traces
  return TECHNICAL_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function getFriendlyErrorMessage(
  errorOrMessage: unknown,
  options?: { statusCode?: number; context?: 'ai' | 'auth' | 'general' }
): string {
  const status =
    options?.statusCode ??
    (typeof errorOrMessage === 'object' && errorOrMessage !== null
      ? (errorOrMessage as any).statusCode ?? (errorOrMessage as any).status
      : undefined);

  const rawMsg =
    typeof errorOrMessage === 'string'
      ? errorOrMessage
      : errorOrMessage && typeof errorOrMessage === 'object'
      ? String((errorOrMessage as any).message || '')
      : '';

  const seed = `${status ?? ''}:${rawMsg.slice(0, 32)}`;

  if (options?.context === 'ai' && (!status || status >= 500 || status === 0 || status === 408 || looksTechnicalError(rawMsg))) {
    return pickMessage(FUNNY_MESSAGES.ai, seed);
  }

  if (status === 0 || /failed\s+to\s+fetch|network\s*error|network\s+request\s+failed|load\s+failed|econnrefused/i.test(rawMsg)) {
    return pickMessage(FUNNY_MESSAGES.network, seed);
  }

  if (status === 408 || /timed\s*out|aborterror/i.test(rawMsg)) {
    return pickMessage(FUNNY_MESSAGES.timeout, seed);
  }

  if (status === 503 || /database\s+service\s+is\s+temporarily|can't\s+reach\s+database|prisma/i.test(rawMsg)) {
    return pickMessage(FUNNY_MESSAGES.database, seed);
  }

  if (status === 429 || /too\s+many\s+requests|rate\s+limit/i.test(rawMsg)) {
    return pickMessage(FUNNY_MESSAGES.rateLimit, seed);
  }

  if (status === 403) {
    return looksTechnicalError(rawMsg) || !rawMsg ? pickMessage(FUNNY_MESSAGES.forbidden, seed) : rawMsg;
  }

  if (status === 404) {
    return !rawMsg || looksTechnicalError(rawMsg) || /^not\s+found$/i.test(rawMsg.trim())
      ? pickMessage(FUNNY_MESSAGES.notFound, seed)
      : rawMsg;
  }

  if (status === 401 && /expired|authentication\s+required|log\s+in\s+again|account\s+not\s+found/i.test(rawMsg)) {
    return pickMessage(FUNNY_MESSAGES.session, seed);
  }

  if (typeof status === 'number' && status >= 500) {
    return pickMessage(FUNNY_MESSAGES.server, seed);
  }

  if (!rawMsg.trim() || looksTechnicalError(rawMsg)) {
    return pickMessage(FUNNY_MESSAGES.server, seed);
  }

  return rawMsg.trim();
}
