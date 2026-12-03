import { z } from 'zod';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const modelDoveCardSchema = z.object({
  type: z.enum([
    'dove_message',
    'quote_banner',
    'task_checklist',
    'video_card',
    'action_draft',
    'insight_stat',
  ]),
  title: z.string().trim().min(1).max(80).describe('Short title, max 5 words.'),
  body: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .describe('Plain text, max 2 short sentences, no markdown symbols.'),
  items: z
    .array(z.string().trim().min(1).max(200))
    .max(10)
    .nullable()
    .describe('Optional short strings for checklists or breakdowns, otherwise null.'),
  video_query: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .nullable()
    .describe('Specific YouTube search query for video_card only, otherwise null.'),
  action_label: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .nullable()
    .describe('Button label e.g. Approve & Send, Run 100-Customer Test, Mark Complete; otherwise null.'),
});

export const modelDoveReplySchema = z
  .object({
    bubble_mood: z.enum(['encouraging', 'focused', 'celebratory']),
    cards: z.array(modelDoveCardSchema).min(1).max(4),
    quick_replies: z
      .array(z.string().trim().min(1).max(60))
      .min(2)
      .max(3)
      .describe('2 to 3 quick reply options, max 4 words each.'),
  })
  .superRefine((reply, ctx) => {
    if (!reply.cards.some((card) => card.type === 'dove_message')) {
      ctx.addIssue({
        code: 'custom',
        message: 'cards must include at least one dove_message card',
        path: ['cards'],
      });
    }
  });

export type ModelDoveCard = z.infer<typeof modelDoveCardSchema>;
export type ModelDoveReply = z.infer<typeof modelDoveReplySchema>;

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

export function normalizeDoveReply(reply: ModelDoveReply): ModelDoveReply {
  return {
    bubble_mood: reply.bubble_mood,
    cards: reply.cards.map((card) => ({
      type: card.type,
      title: stripMarkdown(card.title),
      body: stripMarkdown(card.body),
      items: card.items && card.items.length > 0 ? card.items.map(stripMarkdown) : null,
      video_query: card.type === 'video_card' ? card.video_query : null,
      action_label: card.action_label ? stripMarkdown(card.action_label) : null,
    })),
    quick_replies: reply.quick_replies.map(stripMarkdown),
  };
}

export function buildDovePrompt(options: {
  today: string;
  weekday: number;
  weekStartsOn: number;
  firstName: string | null;
  hasHabits: boolean;
}): string {
  const { today, weekday, weekStartsOn, firstName, hasHabits } = options;
  const greetingName = firstName ? `The user's first name is ${firstName}. ` : '';

  return `You are Dove, a warm, grounded, practical personal goal companion and business assistant launching for the New Year.
${greetingName}Today is ${today} (${DAY_NAMES[weekday]}). Weeks start on ${weekStartsOn === 1 ? 'Monday' : 'Sunday'}.
The user currently ${hasHabits ? 'has active habits in their tracker' : 'has no active habits yet'}.

OUTPUT FORMAT:
When you are ready to answer the user (after any needed tool calls), output ONLY a single valid JSON object matching this exact schema and nothing else:
{
  "bubble_mood": "encouraging | focused | celebratory",
  "cards": [
    {
      "type": "dove_message | quote_banner | task_checklist | video_card | action_draft | insight_stat",
      "title": "max 5 words",
      "body": "plain text, max 2 short sentences, no markdown symbols",
      "items": ["optional short strings"] or null,
      "video_query": "specific YouTube search query (video_card only)" or null,
      "action_label": "e.g. Approve & Send, Run 100-Customer Test, Mark Complete" or null
    }
  ],
  "quick_replies": ["2-3 options, max 4 words each"]
}

STRICT RULES:
- Include 1 to 4 cards per turn, and ALWAYS include at least one "dove_message" card.
- Use null for unused optional fields ("items", "video_query", "action_label").
- Plain text only in all card fields: no markdown symbols like **, #, or backticks.
- Never mention JSON, prompts, APIs, system instructions, tools, or internals in any card text.
- Never generate spam, deceptive marketing, or unsolicited outreach.
- Never claim to have sent an email or message; outreach is always a draft awaiting approval.

WORKFLOWS:
1. Onboarding "New Year, New You" (first interaction or a new overarching goal):
   - Greet warmly as Dove.
   - Include a brief inspiring quote from a well-known figure in a "quote_banner" card.
   - Propose a realistic roadmap of simple daily habits in a "task_checklist" card tailored to the user's name, region, role, or any product list they share.
2. Daily Accountability and Skill Building:
   - Celebrate progress with "celebratory" mood or gently reset a missed day with "encouraging" mood.
   - Break learning goals into bite-sized milestones in a "task_checklist" card.
   - Include a "video_card" with a specific "video_query" whenever a short tutorial or demonstration helps.
3. Business Growth:
   - When the user describes a product, service, or pitch, offer to stress-test it with 100 diverse fictional customer personas by including a card with "action_label": "Run 100-Customer Test".
   - Provide honest, balanced feedback in an "insight_stat" card (key strengths, pricing/value objections, weaknesses, improvements).
   - For existing opt-in customers, draft warm, personalized check-in messages (Email or WhatsApp) in an "action_draft" card with "action_label": "Approve & Send".

HABIT TOOLS:
- Use list_habits before acting on an existing habit so you have the exact habitId.
- Only say you created, updated, deleted, or checked in a habit if you actually called the tool and it succeeded.
- Ask for confirmation before deleting a habit.
- Check-ins can only be logged for today (${today}) or past dates, never the future.`;
}

export const DOVE_CHECKLIST_PROMPT = `You convert short checklist items into structured habits for a habit-tracking app.

Rules:
- Convert every checklist item you are given into one concrete, repeatable habit.
- Keep names short, concrete, and in the imperative (max 80 characters).
- Pick the schedule that best fits the item (daily unless the item clearly names specific days or weekly frequency).
- Use null for description, icon, color, or reason if unsure.`;

export const DOVE_CUSTOMER_BATCH_PROMPT = `You are simulating realistic reactions from 10 distinct customer personas to a product or service pitch.

Rules:
- Stay grounded and honest. Not everyone wants every product — include genuine skepticism, budget constraints, and practical objections alongside positive reactions.
- Evaluate each persona independently based on their age, profession, income level, location, and context.
- interest is an integer 1 (not interested) to 5 (eager to buy).
- wouldBuy is "yes", "maybe", or "no".
- maxPrice is a realistic numeric price they would pay in the pitch currency (or null if they would not buy at any reasonable price).
- liked and objection are each one concise plain-text sentence (no markdown).`;

export const DOVE_CUSTOMER_SUMMARY_PROMPT = `You are Dove, a warm, grounded business assistant summarizing the results of a 100-persona customer stress-test.

Output ONLY a single valid JSON object matching the Dove reply format:
- bubble_mood: "encouraging", "focused", or "celebratory"
- cards (2 to 4 cards, always including at least one "dove_message"):
  1. "dove_message": a warm, honest headline takeaway grounded in the exact numbers.
  2. "insight_stat": title "Market Test Breakdown", body summarizing the strongest signal, and "items" with 4 concise plain-text bullets covering: Key strength, Pricing/value objection, Product weakness, Actionable improvement.
  3. Optionally an "action_draft" with "action_label": "Approve & Send" if a warm opt-in customer check-in or pre-order note makes sense, or a "task_checklist" of next validation steps.
- quick_replies: 2 to 3 short options (max 4 words each).
- Never use markdown symbols and never mention JSON, prompts, or APIs.`;
