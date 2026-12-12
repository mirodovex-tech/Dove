import { readFileSync, writeFileSync } from 'node:fs';
import { createResponsePlan, type Delivery } from '../src/integrations/ai/persona.js';
import { splitSentences } from '../src/integrations/ai/speech.js';
const scripts = JSON.parse(readFileSync('scripts/dove-moment-scripts.json', 'utf8')) as { id: string; category: string; title: string; user: string; body: string; note: string; delivery: Delivery; beats: { expression: Delivery['expression']; text: string }[] }[];
const fixtures = scripts.map(({beats, ...s}) => {
  const delivery = { ...s.delivery, phrase_expressions: beats.flatMap(b => splitSentences(b.text).map(() => b.expression)) };
  const plan = createResponsePlan({ bubble_mood: delivery.mode === 'focused' ? 'focused' : 'encouraging', delivery, cards: [{ type: 'dove_message', title: s.title, body: s.body, items: null, action_label: null, video_query: null }] });
  if (plan.utterances.length !== delivery.phrase_expressions.length) throw new Error(`Phrase mismatch: ${s.id}`);
  return { ...s, delivery, plan };
});
writeFileSync('../frontend/src/data/doveMomentScripts.json', JSON.stringify(fixtures, null, 2));
console.log(`Built ${fixtures.length} semantic moments.`);
