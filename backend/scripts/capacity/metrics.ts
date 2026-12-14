export type Sample = {
  scenario:string; index:number; endpoint:'chat'|'health'; actor:number;
  outcome:'useful'|'health_ok'|'admission_rejected'|'user_busy'|'provider_failure'|'circuit_rejected'|'upstream_rejected'|'invalid_reply'|'http_error'|'transport_error'|'generator_dropped';
  status:number|null; elapsedMs:number; scheduledToCompleteMs:number; dispatchLagMs:number; responseBytes:number;
};
export function percentile(values:number[], q:number):number|null {
  if(!values.length)return null;
  const sorted=[...values].sort((a,b)=>a-b);return Math.round(sorted[Math.max(0,Math.min(sorted.length-1,Math.ceil(q*sorted.length)-1))]*100)/100;
}
export function distribution(values:number[]) {return {count:values.length,p50Ms:percentile(values,.5),p95Ms:percentile(values,.95),p99Ms:percentile(values,.99),maxMs:values.length?Math.round(Math.max(...values)*100)/100:null};}
export function summarise(samples:Sample[], durationMs:number) {
  const useful=samples.filter(s=>s.outcome==='useful');const health=samples.filter(s=>s.endpoint==='health');const attempted=samples.filter(s=>s.status!==null||s.outcome==='transport_error');
  const outcomes:Record<string,number>={};const statuses:Record<string,number>={};
  for(const s of samples){outcomes[s.outcome]=(outcomes[s.outcome]??0)+1;if(s.status!==null)statuses[String(s.status)]=(statuses[String(s.status)]??0)+1;}
  return {planned:samples.length,httpAttempted:attempted.length,outcomes,statuses,durationMs:Math.round(durationMs),usefulReplyFraction:samples.filter(s=>s.endpoint==='chat').length?useful.length/samples.filter(s=>s.endpoint==='chat').length:0,
    usefulRepliesPerSecond:durationMs>0?Math.round(useful.length*100000/durationMs)/100:0,
    // Fast rejections must never make successful-answer p95 appear better.
    usefulLatency:distribution(useful.map(s=>s.elapsedMs)),allResponseLatency:distribution(attempted.map(s=>s.elapsedMs)),healthLatency:distribution(health.filter(s=>s.outcome==='health_ok').map(s=>s.elapsedMs)),
    scheduledToUsefulReply:distribution(useful.map(s=>s.scheduledToCompleteMs)),dispatchLag:distribution(samples.map(s=>s.dispatchLagMs))};
}
export function classify(status:number, body:unknown, marker:string, endpoint:'chat'|'health'):Sample['outcome'] {
  const b=body as {status?:string;error?:{code?:string};cards?:{body?:string}[];actions?:unknown[]};
  if(endpoint==='health')return status===200&&b?.status==='ok'?'health_ok':'http_error';
  if(status===503&&b?.error?.code==='AI_BUSY')return 'admission_rejected';
  if(status===429&&b?.error?.code==='AI_RATE_LIMITED')return 'user_busy';
  if(status===503&&b?.error?.code==='AI_UPSTREAM_BUSY')return 'upstream_rejected';
  if(status===503&&b?.error?.code==='AI_CIRCUIT_OPEN')return 'circuit_rejected';
  if(status>=500&&['AI_RATE_LIMITED','AI_UNAVAILABLE','AI_PROVIDER_ERROR'].includes(b?.error?.code??''))return 'provider_failure';
  if(status===200)return Array.isArray(b?.cards)&&b.cards.some(c=>c.body===`Synthetic checked answer ${marker}.`)&&Array.isArray(b.actions)&&b.actions.length===0?'useful':'invalid_reply';
  return 'http_error';
}
export type Scenario={name:string; requests:number; rps:number; clientCap:number; delayMs:number; fault:'none'|'rate_limit'|'outage'|'malformed'|'timeout'; sameUser?:boolean; healthEvery?:number};
export function scenarios(profile:'quick'|'standard'):Scenario[] {
  const scale=profile==='standard'?3:1;
  return [
    {name:'steady',requests:24*scale,rps:12,clientCap:32,delayMs:40,fault:'none',healthEvery:6},
    {name:'burst',requests:64*scale,rps:0,clientCap:64,delayMs:250,fault:'none',healthEvery:8},
    {name:'slow-provider',requests:32*scale,rps:32,clientCap:48,delayMs:400,fault:'none',healthEvery:8},
    {name:'duplicate-user',requests:16*scale,rps:0,clientCap:64,delayMs:200,fault:'none',sameUser:true},
    {name:'provider-429',requests:16*scale,rps:16,clientCap:32,delayMs:30,fault:'rate_limit',healthEvery:8},
    {name:'provider-outage',requests:16*scale,rps:16,clientCap:32,delayMs:30,fault:'outage',healthEvery:8},
    {name:'provider-deadline',requests:8,rps:4,clientCap:16,delayMs:1300,fault:'timeout',healthEvery:4},
    {name:'format-repair',requests:12*scale,rps:8,clientCap:24,delayMs:30,fault:'malformed',healthEvery:6},
    {name:'recovery',requests:16*scale,rps:12,clientCap:32,delayMs:40,fault:'none',healthEvery:8},
  ] as Scenario[];
}
