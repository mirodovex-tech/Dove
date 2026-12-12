import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import scripts from '../src/data/doveMoments.json';
const plan = scripts[0].plan;
// Synthetic waveform with three alternating sound/silence intervals: tests real
// decodeAudioData, HTMLAudio playback and face timing, not the external TTS provider.
const rate=16000,seconds=3;
const wav=Buffer.alloc(44+rate*seconds*2);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
for(let i=0;i<rate*seconds;i++){const t=i/rate;const active=(t>.2&&t<.7)||(t>1&&t<1.5)||(t>1.8&&t<2.6);wav.writeInt16LE(active?Math.round(9500*Math.sin(2*Math.PI*220*t)):0,44+i*2);}
await mkdir('/home/user/.cache/dove-live-smoke',{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const report: unknown[]=[];
for(const width of [374,390,768,1280]){
 const context=await browser.newContext({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500});
 const page=await context.newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 let voiceCalls=0,failVoice=false,voiceDelay=0; let chatPlan=plan;
 await page.addInitScript(()=>{localStorage.setItem('dove.token','isolated-browser-test');localStorage.setItem('dove.questions.v1','1');localStorage.setItem('dove.welcome.v2','1');});
 await page.route('**/api/v1/**',async route=>{
  const p=new URL(route.request().url()).pathname;
  if(p.endsWith('/auth/me'))return route.fulfill({json:{user:{id:'test-user',name:'Test',email:'test@example.com',subscriptionTier:'free'}}});
  if(p.endsWith('/today'))return route.fulfill({json:{date:'2026-12-03',timezone:'Africa/Lusaka',habits:[],summary:{total:0,completed:0,remaining:0}}});
  if(p.endsWith('/ai/chat'))return route.fulfill({json:{response_plan:chatPlan,cards:[{title:'Test',body:'A browser test reply.',items:null}],history:[],actions:[],quick_replies:['Another thought']}});
  if(p.endsWith('/voice/speak')){voiceCalls++;if(voiceDelay)await new Promise(r=>setTimeout(r,voiceDelay));return route.fulfill(failVoice?{status:503,json:{error:{message:'Unavailable'}}}:{status:200,contentType:'audio/wav',body:wav}).catch(()=>{});}
  return route.fulfill({json:{}});
 });
 await page.goto('http://127.0.0.1:5173/talk');
 const floating=page.getByTestId('floating-dove');await floating.waitFor();
 assert.equal(voiceCalls,0,'No unsolicited voice request before tapping');
 await page.getByRole('button',{name:'Enable sound',exact:true}).first().click();
 await page.getByRole('textbox',{name:'Message Dove'}).fill('Hi Dove');await page.getByRole('button',{name:'Send',exact:true}).click();
 await page.getByText('A browser test reply.',{exact:true}).waitFor();
 await page.waitForFunction(()=>{const a=document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement;return a&&!a.paused&&a.src.startsWith('blob:')});
 const result=await page.evaluate(async()=>{
  const audio=document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement;
  const face=document.querySelector('[data-testid="floating-dove-face"]')!;
  let voiced=0,open=0,silent=0,closed=0;
  const start=performance.now();
  while(performance.now()-start<2400){
   const t=audio.currentTime,mouth=Number(face.getAttribute('data-mouth'));
   if((t>.3&&t<.6)||(t>1.1&&t<1.4)||(t>1.9&&t<2.4)){voiced++;if(mouth>.05)open++;}
   if((t>.8&&t<.9)||(t>1.6&&t<1.7)){silent++;if(mouth===0)closed++;}
   await new Promise(requestAnimationFrame);
  }
  return {voiced,open,silent,closed};
 });
  if(width===374) await page.screenshot({path:'/home/user/.cache/dove-live-smoke/mobile.png'});
 assert.ok(result.open>0,'Mouth moves with real decoded audio');
 assert.ok(result.silent>0&&result.closed/result.silent>.8,'Mouth closes in audio silence');
 await page.getByRole('button',{name:'Stop voice',exact:true}).first().click();
 assert.equal(await page.getByTestId('floating-dove-face').getAttribute('data-mouth'),'0');
 const handle=page.getByRole('button',{name:'Move Dove. Drag or use arrow keys.'});
 await handle.focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowDown');
 await page.getByRole('button',{name:'Minimize Dove',exact:true}).click();await page.getByRole('button',{name:'Expand Dove',exact:true}).click();
 await page.getByRole('button',{name:'Voice settings',exact:true}).click();
 await page.getByRole('button',{name:'Female voice',exact:true}).click();
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('link',{name:'Today',exact:true}).click();await floating.waitFor();
 await page.getByRole('button',{name:'Talk to Dove ↗',exact:true}).click();
 await page.getByRole('textbox',{name:'Message Dove'}).waitFor();
 if(width===374){
  // Mobile browsers may reject async autoplay: keep a direct-tap retry available.
  await page.evaluate(()=>{
   const original=HTMLMediaElement.prototype.play;
   let once=true;
   HTMLMediaElement.prototype.play=function(){if(once&&this.src.startsWith('blob:')){once=false;return Promise.reject(new DOMException('Tap required','NotAllowedError'));}return original.call(this);};
  });
  await page.getByRole('textbox',{name:'Message Dove'}).fill('Blocked autoplay test');await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByText(/Playback blocked/).waitFor();
  await page.getByRole('button',{name:'Replay reply',exact:true}).first().click();
  await page.waitForFunction(()=>!(document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement).paused);
  await floating.getByRole('button',{name:'Stop voice',exact:true}).click();
  // A long reply keeps its ending and advances to the next real clip.
  chatPlan={...plan,utterances:[{...plan.utterances[0],text:'A longer spoken sentence. '.repeat(70).trim()}]};
  const before=voiceCalls;
  await page.getByRole('textbox',{name:'Message Dove'}).fill('Long reply test');await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.waitForFunction(()=>!(document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement).paused);
  const firstSrc=await page.getByTestId('dove-live-audio').getAttribute('src');
  await page.waitForFunction(old=>{const a=document.querySelector('[data-testid="dove-live-audio"]') as HTMLAudioElement;return a.src!==old&&a.src.startsWith('blob:')&&!a.paused;},firstSrc,{timeout:15000});
  assert.equal(voiceCalls-before,2,'Long reply played both chunks');
  await floating.getByRole('button',{name:'Stop voice',exact:true}).click();
  chatPlan=plan;
 }
 // A synthesis failure is visible and offers explicit fallback, never silent success.
 failVoice=true;
 await page.getByRole('textbox',{name:'Message Dove'}).fill('Another reply');await page.getByRole('button',{name:'Send',exact:true}).click();
 await page.getByRole('button',{name:'Use phone voice',exact:true}).first().waitFor();
 await page.getByRole('button',{name:'Open Dove voice controls',exact:true}).click();
 await page.getByRole('dialog').getByText(/Voice service returned 503/).waitFor();await page.getByRole('button',{name:'Close',exact:true}).click();
 failVoice=false;voiceDelay=650;
 await page.getByRole('textbox',{name:'Message Dove'}).fill('Cancel this voice');await page.getByRole('button',{name:'Send',exact:true}).click();
 await page.getByText('Finding my voice…',{exact:true}).waitFor();
 await floating.getByRole('button',{name:'Stop voice',exact:true}).click();
 await page.waitForTimeout(900);
 assert.equal(await page.getByTestId('dove-live-audio').evaluate((a:HTMLAudioElement)=>a.paused),true,'A cancelled delayed request cannot speak later');
 const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dimensions.scroll<=dimensions.width,'No horizontal overflow');
 const box=await floating.boundingBox();assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=850,'Dove remains visible');
 assert.deepEqual(errors,[]);
 report.push({width,result,voiceCalls,errors,dimensions});await context.close();
}
await browser.close();
await writeFile('/home/user/dove-check/live-mobile-browser-report.json',JSON.stringify({mockApi:true,realAudioDecodeAndPlayback:true,report},null,2));
console.log(JSON.stringify(report,null,2));
