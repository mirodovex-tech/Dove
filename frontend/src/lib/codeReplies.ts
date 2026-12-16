/** Pure allowlisted replies. No network, clock, storage, tools or model calls.
 * Kept byte-identical with backend/src/lib/codeReplies.ts (parity tested).
 * Match whole standalone turns only; never discard an attached question/action.
 */
export type CodeReply = { kind: 'greeting' | 'thanks' | 'goodbye' | 'planning_help'; text: string };
export function codeReply(message: string): CodeReply | null {
  const text = message.trim().replace(/\s+/g, ' ');
  if (text.length > 120) return null;
  if (/^(?:(?:hi|hello|hey|good morning|good afternoon|good evening)(?:[,!]?\s+dove)?|dove[,!]?\s+(?:hi|hello|hey))[.!?]*$/i.test(text))
    return { kind: 'greeting', text: 'Hi. I’m here with you. What is on your mind?' };
  if (/^(?:thanks|thank you|thanks dove|thank you dove)[.!]*$/i.test(text))
    return { kind: 'thanks', text: 'You’re welcome. One small step at a time.' };
  if (/^(?:bye|goodbye|bye dove|goodbye dove)[.!]*$/i.test(text))
    return { kind: 'goodbye', text: 'Take care. Your saved plan will be in Today when you come back.' };
  if (/^(?:how do i plan my day|how does daily planning work)[?!.]*$/i.test(text))
    return { kind: 'planning_help', text: 'In Talk, send “Dove, help me plan my day”. I’ll ask your available minutes and next steps, then open an editable proposal. Nothing saves until you review and select Confirm & save plan. Reading and saving your real plan needs a connection; these instructions don’t.' };
  return null;
}
