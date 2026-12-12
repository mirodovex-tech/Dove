/**
 * Dove's expression vocabulary. Drawings are shared by the app face and rig.
 * IDs are stable candidates for the future API contract; no API selects them yet.
 * Negative pinch raises the inner brows (concern); positive reads as concentration.
 */
import type { FaceState } from './doveFaceState';

type Drawing = Readonly<Partial<FaceState>>;

export const SUPPORTIVE_DISAPPOINTMENT = {
  left: 0.73, right: 0.79, px: 0, py: 10, lid: 0.10,
  brow: 3, pinch: -19, asym: 2,
  mw: 45, curve: -7, open: 0, mx: 0, my: 4,
  slant: -3, tilt: -4, teeth: 0, tongue: 0,
} as const satisfies Drawing;

/** Mouth opening is a resting shape, not a substitute for lip-sync. */
export const EXPRESSION_DRAWINGS = {
  neutral: {},
  happy: {
    left: 0.90, right: 0.90, py: 6, brow: 5, pinch: -5,
    mw: 53, curve: 17, open: 0, mx: 0, tilt: -1,
  },
  celebrating: {
    left: 0.78, right: 0.78, py: 12, brow: 7, pinch: -19,
    mw: 51, curve: 24, open: 1, my: 5, tilt: -2,
  },
  encouraging: {
    left: 0.67, right: 0.78, px: -8, py: 11, brow: -4, pinch: -11,
    asym: 5, mw: 46, curve: 19, open: 1, mx: -5, slant: 4, tilt: 3,
  },
  focused: {
    // Attentive, not angry: nearly level brows and only a light upper lid.
    eye: 47, left: 0.91, right: 0.93, px: 0, py: 1, pupil: 7,
    lid: 0.10, brow: 1, pinch: 5, asym: 0,
    mw: 47, curve: 3, open: 0, mx: 0, my: 1, tilt: -1,
  },
  curious: {
    left: 0.94, right: 1.03, px: 8, py: -5, brow: 7, pinch: -3,
    asym: -21, mw: 39, curve: 3, open: 1, mx: 0, tilt: 7,
  },
  confused: {
    left: 0.72, right: 1.02, px: -7, py: 2, brow: 3, pinch: 4,
    asym: -28, mw: 43, curve: -5, mx: 5, slant: -11, tilt: -7,
  },
  surprised: {
    eye: 53, left: 1.08, right: 1.08, py: -4, pupil: 5, brow: 23,
    mw: 24, curve: 0, open: 25, mx: 0, my: 4,
  },
  concerned: {
    left: 0.97, right: 1, px: 0, py: -2, brow: 10, pinch: -18,
    mw: 46, curve: -14, open: 0, mx: 0, tilt: 2,
  },
  disappointed: SUPPORTIVE_DISAPPOINTMENT,
  sleepy: {
    left: 0.43, right: 0.47, py: 12, lid: 0.40, brow: -12,
    mw: 34, curve: 0, open: 0, mx: 0, my: 8, tilt: 6,
  },
  playful: {
    left: 0.025, right: 0.90, px: 8, py: 3, brow: 5, pinch: -4,
    asym: -8, mw: 56, curve: 21, open: 1, mx: 5, slant: -6, tilt: -6,
  },
  thinking: {
    left: 0.80, right: 0.88, px: 16, py: -17, lid: 0.12,
    brow: 3, asym: 10, mw: 30, curve: 0, mx: -9, my: 3, slant: 3, tilt: -3,
  },
  relieved: {
    left: 0.56, right: 0.59, px: 0, py: 8, lid: 0.16, brow: -3, pinch: -7,
    mw: 49, curve: 15, open: 0, mx: 0, my: 5, tilt: 1,
  },
  apologetic: {
    left: 0.83, right: 0.87, px: -9, py: 20, brow: 4, pinch: -13,
    asym: 4, mw: 33, curve: -10, open: 0, mx: -4, my: 7, tilt: 7,
  },
  reminding: {
    left: 0.91, right: 0.85, px: 0, py: 2, brow: 5, pinch: -2,
    asym: 17, mw: 45, curve: 10, open: 0, mx: 0, slant: 1, tilt: -2,
  },
} as const satisfies Record<string, Drawing>;

export type DoveExpression = keyof typeof EXPRESSION_DRAWINGS;

export const EXPRESSION_DETAILS: Record<DoveExpression, {
  label: string;
  use: string;
  line: string;
}> = {
  neutral: { label: 'Neutral', use: 'At rest, ready to listen.', line: 'I’m here. What would you like to work on?' },
  happy: { label: 'Happy', use: 'An everyday positive moment, not a big celebration.', line: 'That’s lovely to hear. I’m glad that worked for you.' },
  celebrating: { label: 'Celebrating', use: 'A completed habit or meaningful milestone.', line: 'You did it! Take a moment to enjoy that progress.' },
  encouraging: { label: 'Encouraging', use: 'Help someone get started without pressure.', line: 'You don’t have to do it all. Let’s start with one small step.' },
  focused: { label: 'Focused', use: 'Concentration during a task or focus session.', line: 'Let’s give this one thing our attention, one step at a time.' },
  curious: { label: 'Curious', use: 'An open question; listening for more.', line: 'What would make this feel easier for you today?' },
  confused: { label: 'Confused', use: 'Dove needs clarification, not a judgment of the user.', line: 'I might have misunderstood. Could you tell me a little more?' },
  surprised: { label: 'Surprised', use: 'An unexpected development, briefly.', line: 'Oh! I wasn’t expecting that. Tell me what happened.' },
  concerned: { label: 'Concerned', use: 'Acknowledge difficulty and check what support is needed.', line: 'That sounds difficult. Would you like to talk, or make a smaller plan?' },
  disappointed: { label: 'Disappointed · supportive', use: 'A shared setback, never blame or punishment.', line: 'That didn’t go how we hoped. It’s okay — we can take one small step together.' },
  sleepy: { label: 'Sleepy', use: 'Winding down or discussing rest, not while listening to a problem.', line: 'It’s been a long day. We can leave some things for tomorrow.' },
  playful: { label: 'Playful', use: 'A lighthearted exchange, never a sensitive moment.', line: 'A tiny step still counts. Even a very tiny one.' },
  thinking: { label: 'Thinking', use: 'Considering a response or assembling a plan.', line: 'Let me think about a plan that fits the time you have.' },
  relieved: { label: 'Relieved', use: 'Tension has passed or a difficult task is finished.', line: 'That part is behind you now. You can take a breath.' },
  apologetic: { label: 'Apologetic', use: 'Dove made an error and takes responsibility.', line: 'Sorry, I got that wrong. Let me put it right.' },
  reminding: { label: 'Gently reminding', use: 'An invitation to return, without guilt.', line: 'A gentle reminder: your plan is here whenever you’re ready.' },
};

export const EXPRESSION_IDS = Object.keys(EXPRESSION_DRAWINGS) as DoveExpression[];
