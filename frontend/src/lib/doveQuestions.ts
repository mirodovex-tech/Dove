/**
 * What Dove asks after sign-in, and how he reacts to the answer.
 *
 * Each question has a mood it is asked in, and two follow-ups: one for an
 * answer that sounds like the person is struggling, one for everything else.
 * `focus` tags are what actually get stored on the account, so the questions
 * change what Dove knows about the person rather than being decoration.
 */
import type { DoveMood } from '@/components/dove/DoveFace';

export type FocusTag =
  | 'health'
  | 'focus'
  | 'money'
  | 'relationships'
  | 'learning'
  | 'career'
  | 'rest'
  | 'clarity';

export type Question = {
  id: string;
  /** Asked in this mood. */
  mood: DoveMood;
  /** The question itself, in his voice. */
  text: string;
  /** Short label for the progress dots. */
  topic: string;
  /** What the person taps, each tagged with what it tells us. */
  options: { label: string; tag: FocusTag }[];
  /** He says this back once they answer. */
  reply: string;
  /** If their answer is the hard one, he says this instead of `reply`. */
  hardReply?: string;
  /** Which option counts as the hard answer. */
  hardOption?: number;
};

export const DOVE_QUESTIONS: Question[] = [
  {
    id: 'why-here',
    topic: 'Why now',
    mood: 'inquisitive',
    text: "Right — you're in. Before I start handing you a to-do list, I want to know who I'm working with. What made you open this today?",
    options: [
      { label: 'I keep starting and stopping', tag: 'clarity' },
      { label: 'My days run me, not the other way round', tag: 'focus' },
      { label: 'I want one part of my life fixed properly', tag: 'career' },
      { label: 'Honestly? I am not sure yet', tag: 'clarity' },
    ],
    reply: 'Good. That is an honest answer, and honest is easier to work with than impressive.',
    hardReply:
      'Not knowing is a fine place to start. We will find out by doing, not by thinking about it.',
    hardOption: 3,
  },
  {
    id: 'what-matters',
    topic: 'What matters',
    mood: 'focused',
    text: 'If the next ninety days went exactly right, which one of these would have moved?',
    options: [
      { label: 'My body and my energy', tag: 'health' },
      { label: 'My work and what I am building', tag: 'career' },
      { label: 'My people', tag: 'relationships' },
      { label: 'My head — less noise, more clarity', tag: 'clarity' },
    ],
    reply: 'Noted. That is the one I will hold you to.',
    hardReply:
      'So the ninety days have been going somewhere you did not choose. We will fix that first.',
  },
  {
    id: 'hardest-time',
    topic: 'Hard part',
    mood: 'empathetic',
    text: 'When does it usually fall apart for you — morning, the middle of the day, or late at night?',
    options: [
      { label: 'Mornings. I start behind.', tag: 'rest' },
      { label: 'Afternoon. I lose the thread.', tag: 'focus' },
      { label: 'Night. I stay up and regret it.', tag: 'rest' },
      { label: 'It is not a time. It is when I am overwhelmed.', tag: 'clarity' },
    ],
    reply:
      'That is the weak point, then. We build around it instead of pretending it is not there.',
    hardReply:
      'Overwhelm is not a character flaw, it is a list that got too long. We will shorten it.',
    hardOption: 3,
  },
  {
    id: 'honesty-level',
    topic: 'Honesty',
    mood: 'encouraging',
    text: 'One thing I will not do is pretend you did something you did not. How honest do you want me?',
    options: [
      { label: 'Tell me straight, every time', tag: 'focus' },
      { label: 'Firm, but give me some grace', tag: 'clarity' },
      { label: 'Go easy — I am rebuilding', tag: 'rest' },
      { label: 'Push me harder than I would push myself', tag: 'career' },
    ],
    reply: 'Then that is how I will talk to you. You can change it any time.',
    hardReply:
      'Then I will be gentle about it, but I will still be honest. Those are not opposites.',
    hardOption: 2,
  },
  {
    id: 'first-win',
    topic: 'First win',
    mood: 'celebratory',
    text: 'Last one. When you close this and go do something today — what counts as a win?',
    options: [
      { label: 'Moving my body at all', tag: 'health' },
      { label: 'One real hour of deep work', tag: 'focus' },
      { label: 'One conversation I have been avoiding', tag: 'relationships' },
      { label: 'Getting to bed at a decent hour', tag: 'rest' },
    ],
    reply: 'Small and specific. That is exactly what I can work with.',
    hardReply: 'Then that is the whole target for today. Nothing else counts. And that is fine.',
  },
];

/** The line he uses to close the sequence. */
export const DOVE_CLOSING =
  "That's everything I need. Your day is ready — let's go and do one thing.";

/** How he introduces the sequence. */
export const DOVE_OPENING =
  "You're in. Before the to-do list, give me two minutes and five honest answers.";
