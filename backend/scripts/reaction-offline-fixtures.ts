import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseReplyEnvelope} from '../src/integrations/ai/reply-envelope.js';
import {applyTurnJudgment} from '../src/integrations/ai/response-judgment.js';
import {buildTurnGuide} from '../src/integrations/ai/turn-guide.js';
import {createResponsePlan} from '../src/integrations/ai/persona.js';
const scenes=JSON.parse(await readFile('../frontend/src/data/doveMoments.json','utf8'));
const fixtures:Record<string,unknown>={};
for(const [id,reaction] of [['decision','smart_glasses'],['discovery','lightbulb'],['thinking','detective'],['first-sale','confetti'],['focus','boss'],['amused','knowing_wink'],['tabs','raised_brow'],['pun','playful_challenge']]){
 const scene=scenes.find((s:any)=>s.id===id);const delivery={...scene.delivery,reaction};
 const envelope=parseReplyEnvelope({bubble_mood:delivery.expression==='celebrating'?'celebratory':delivery.mode==='focused'?'focused':'encouraging',delivery,cards:[{type:'dove_message',title:'Dove',body:scene.body,items:null,video_query:null,action_label:null}],quick_replies:[]});
 if(!envelope)throw Error('Invalid rehearsal fixture');
 fixtures[reaction]={synthetic:true,providerCalls:0,plan:createResponsePlan(applyTurnJudgment(envelope,buildTurnGuide(scene.user,[])))};
}
await mkdir('/home/user/.cache/dove-reaction-preview',{recursive:true});await writeFile('/home/user/.cache/dove-reaction-preview/offline-fixtures.json',JSON.stringify(fixtures));
