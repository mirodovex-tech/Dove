import { validateDayPlan, type DayPlanDraft } from './dayPlans';
import { parseToday, localDate, type TodayResponse } from './todayProgress';

/** Deliberately narrow opt-in to a local, non-generative planning lane.
 * Never scan reply text, treat a quoted mention as consent, or extract actions
 * from an arbitrary conversation. All other chat routing stays unchanged. */
export function startsDayPlanning(text: string): boolean {
  return /^(?:hey\s+)?(?:dove[,!]?\s+)?(?:please\s+)?(?:help me plan my day|plan my day|let[’']s plan my day|let[’']s make a manageable plan)[.!?]*$/i.test(text.trim());
}
/** Small explicit grammar, not guessed NLP. Ambiguous/ranged text is rejected. */
export function parsePlanningMinutes(text: string): number | null {
  const value = text.trim().toLowerCase().replace(/^(?:i have|i can spare|i have about)\s+/, '').replace(/[.!]$/, '');
  const words: Record<string, number> = { 'a quarter of an hour': 15, 'quarter of an hour': 15, 'half an hour': 30, 'half hour': 30, 'an hour': 60, 'one hour': 60, 'two hours': 120, 'three hours': 180 };
  let minutes = words[value];
  const plain = /^(\d{1,3})(?:\s*(?:minutes?|mins?|m))?$/.exec(value);
  const hours = /^(\d)(?:\s*(?:hours?|hrs?|h))(?:\s+(?:and\s+)?(\d{1,2})\s*(?:minutes?|mins?|m))?$/.exec(value);
  if (plain) minutes = Number(plain[1]);
  if (hours && (!hours[2] || Number(hours[2]) < 60)) minutes = Number(hours[1]) * 60 + Number(hours[2] ?? 0);
  return Number.isInteger(minutes) && minutes >= 10 && minutes <= 180 ? minutes : null;
}
export type PlanningSession = {
  today: TodayResponse;
  stage: 'minutes' | 'priorities' | 'ready';
  minutes: number | null;
  draft: DayPlanDraft | null;
};
export function beginPlanning(raw: unknown, now = new Date()): { session: PlanningSession; message: string } {
  const today = parseToday(raw);
  if (today.date !== localDate(today.timezone, now)) throw Error('The day changed. Check Today before starting a fresh plan.');
  const remaining = today.habits.filter((habit) => habit.status === 'pending' || habit.status === 'partial');
  const names = remaining.slice(0, 3).map((habit) => `“${habit.name}”`).join(', ');
  return {
    session: { today, stage: 'minutes', minutes: null, draft: null },
    message: `Boss, let’s keep it doable. ${remaining.length ? `Today shows ${remaining.length} unfinished habit${remaining.length === 1 ? '' : 's'}${names ? `, including ${names}` : ''}. ` : 'Today shows no unfinished habits. '}` +
      'This is a guided, text-only planning draft—not a model-generated plan. Nothing is saved yet. How many minutes can you realistically spare for NEW focus work, after those habits and other commitments? Enter 10–180 minutes (for example, 30 minutes). I cannot verify your calendar or free time. Type cancel to leave planning.',
  };
}
export function planningTurn(session: PlanningSession, text: string): { session: PlanningSession | null; message: string } {
  const input = text.trim();
  if (/^(?:cancel|stop planning|never mind|nevermind)$/i.test(input))
    return { session: null, message: 'Planning draft closed. This does not cancel a save already sent from the editor. Check Today for its status. Back to our conversation.' };
  if (session.stage === 'minutes') {
    const minutes = parsePlanningMinutes(input);
    if (minutes === null)
      return { session, message: 'Let’s use a clear budget: 10–180 minutes for new focus work, such as “30 minutes”. Or type cancel. I have not sent this to chat or saved anything.' };
    return { session: { ...session, stage: 'priorities', minutes }, message:
      `Got it—${minutes} minutes, and we’ll leave some breathing room. Name one to three small NEW next steps, separated by semicolons or one per line (for example: Finish application; Prepare notes). These will default to today-only tasks. Don’t repeat habits already in Today. I’ll suggest equal time slices, not estimate how long your work really takes. You can edit everything before saving.` };
  }
  if (session.stage === 'ready')
    return { session, message: 'Your draft is ready below. Open “Edit proposed plan” to adjust names, minutes or repeat choices, or cancel planning to start over. Saying yes here does not save it.' };
  const names = input.split(/[;\n]/).map((name) => name.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, ''));
  if (names.some((name) => session.today.habits.some((habit) => habit.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())))
    return { session, message: 'One of those names already appears in Today. Keep its progress there; name only new focus work here, or cancel. No existing habit will be copied into this plan.' };
  const minutes = Math.floor((session.minutes! * 0.8) / names.length);
  if (minutes < 5) return { session, message: 'That budget needs fewer steps to leave at least five minutes per step and some breathing room. Name fewer steps, or cancel to choose a new budget. No save was attempted.' };
  try {
    // No inferred routine, fixed time or external action. The person explicitly
    // supplies step names, and equal budget slices are labelled suggestions.
    const draft = validateDayPlan({ date: session.today.date, items: names.map((name) => ({ kind: 'task', name, startTime: null, durationMinutes: minutes })) });
    return { session: { ...session, stage: 'ready', draft }, message:
      `A small starting point: ${draft.items.map((item) => `“${item.name}” (${item.durationMinutes} min)`).join('; ')}. That’s ${minutes * names.length} of your ${session.minutes} minutes, leaving ${session.minutes! - minutes * names.length} minutes unallocated. These are suggested timeboxes, not completion promises. All steps are today-only and unsaved. Open the editor, make them realistic, then review and explicitly confirm.` };
  } catch (error) {
    return { session, message: `${error instanceof Error ? error.message : 'Check the step names.'} Use one to three plain-text steps separated by semicolons or new lines, or cancel. Nothing was saved.` };
  }
}
