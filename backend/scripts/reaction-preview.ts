/** Isolated review server: static frontend + synthetic envelope validation ONLY.
 * No database, auth, tools, provider client, secrets or production mutations. */
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { bodyLimit } from 'hono/body-limit';
import { parseReplyEnvelope } from '../src/integrations/ai/reply-envelope.js';
import { applyTurnJudgment } from '../src/integrations/ai/response-judgment.js';
import { buildTurnGuide } from '../src/integrations/ai/turn-guide.js';
import { createResponsePlan } from '../src/integrations/ai/persona.js';
const app=new Hono();
app.use('/__preview/*',bodyLimit({maxSize:40000}));
app.post('/__preview/reaction',async c=>{
 try{
  const body=await c.req.json();
  if(typeof body.user!=='string'||body.user.length>3000)return c.json({error:'Invalid preview turn'},400);
  const reply=parseReplyEnvelope(body.reply);if(!reply)return c.json({error:'Invalid model envelope'},400);
  const checked=applyTurnJudgment(reply,buildTurnGuide(body.user,[]));
  return c.json({synthetic:true,providerCalls:0,plan:createResponsePlan(checked)});
 }catch{return c.json({error:'Invalid preview payload'},400)}
});
app.all('/api/*',c=>c.json({error:'This isolated preview has no live API'},404));
app.get('/',c=>c.redirect('/reactions'));
app.use('*',serveStatic({root:'../frontend/dist'}));
app.get('*',serveStatic({path:'../frontend/dist/index.html'}));
serve({fetch:app.fetch,hostname:'0.0.0.0',port:5180});
console.log('Dove reaction atelier ready on port5180. Synthetic routing only; no provider or production access.');
