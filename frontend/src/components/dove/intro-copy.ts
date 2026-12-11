/**
 * What Dove says when he introduces himself.
 *
 * The copy is deliberately short and a little rude — the character that already
 * exists in this app ("Oh — you actually installed me. Bold.") and not a
 * feature list. Everything claimed here is a real screen in the product: today,
 * habits, the coach, the market test, the calendar.
 */

export const INTRO_LINES: { text: string; ms: number }[] = [
  { text: "Right. This screen is mine now.", ms: 2400 },
  { text: "I live here — same yellow, same face, every time you open the app.", ms: 4200 },
  { text: "Which means I'm going to be seeing a lot of you.", ms: 3000 },
];

export const ABILITIES_LEAD = 'Small things I can do.';

/**
 * The One Card scene's own fields. It was authored for a note-taking app, so
 * every string is replaced through `params` — the scene file is untouched.
 *
 * The "problem" slot is really "what this is about", the three steps are the
 * three abilities worth naming, and the quote slot is used for his sign-off,
 * because that is the last thing that lands on screen.
 */
export const CARD_COPY = {
  problem: 'You do not need another app that watches you do nothing.',
  promise: 'I turn intentions into receipts.',
  // Labels are one line and short: the scene sizes the step heading at ~0.95x
  // the headline, so anything longer wraps and collides with the detail line.
  step1: 'Start up',
  step1Detail: 'Your day, in one list.',
  step2: 'Stay honest',
  step2Detail: 'I notice the skipped days.',
  step3: 'Go deeper',
  step3Detail: 'Coach, workouts, calendar.',
  quote: 'Everything you keep meaning to do. Handled.',
  quoteBy: 'DOVE',
  productName: 'Dove',
  url: 'small things, handled',
} as const;

export const CLOSING_LINE = { text: "Alright. Let's set up your account.", ms: 2800 };

/**
 * Total time before the closing line, roughly. Used to schedule him coming
 * back rather than guessing in the component.
 */
export const CARD_DURATION_MS = 22_000;
