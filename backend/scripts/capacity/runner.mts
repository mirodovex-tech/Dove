import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {setTimeout as sleep} from 'node:timers/promises';
import {cpus,platform,arch} from 'node:os';
import type {Server} from 'node:http';
import {installNetworkFence} from './network-fence.js';
import {startStubProvider,STUB_KEY,closeServer} from './stub-provider.js';
import {classify,summarise,scenarios,distribution,type Sample,type Scenario} from './metrics.js';
import {renderReport} from './report.js';
if(process.env.CAPACITY_HARNESS_CHILD!=='isolated-v1'||process.env.NODE_ENV!=='test'||process.env.DATABASE_URL||process.env.AI_API_KEY)throw Error('Use npm run capacity: isolated bootstrap is mandatory');
const profile=(process.argv[3]??'quick') as 'quick'|'standard';if(!['quick','standard'].includes(profile))throw Error('Invalid profile');
const fence=installNetworkFence();
const log=console.log.bind(console),errorLog=console.error.bind(console);let applicationLogLines=0;
console.log=console.info=console.warn=console.error=()=>{applicationLogLines++;};
const setupStarted=performance.now();
const directory=`capacity-results/${new Date().toISOString().replace(/[:.]/g,'-')}-${profile}`;await mkdir(directory,{recursive:true});
const report:any={schemaVersion:2,protectionRevision:'origin-credential-circuit-v1',kind:'isolated-loopback-http-capacity-harness',status:'RUNNING',profile,startedAt:new Date().toISOString(),syntheticOnly:true,externalProviderCalls:0,productionTargetSupported:false,database:'fresh in-memory PGlite with application migrations',generator:'open-loop scheduled arrivals, bounded in-flight client requests, same process as local servers',runtime:{node:process.version,platform:platform(),arch:arch(),cpuCount:cpus().length},limits:{actors:64,maxClientInFlight:64,clientTimeoutMs:3000,parentWallTimeLimitMs:180000},phases:[],limitations:['Not production PostgreSQL pooling/TLS/lock or replica performance.','Synthetic stub checks response contract and marker isolation, not model intelligence.','No real STT, TTS, audio, external actions or provider capacity tested.','Stub provider status means attempted response status, not delivery; closed connections are counted separately.','Driver and servers share one process; dispatch lag and local event-loop contention are reported.','Fast overload errors are excluded from useful-answer latency and goodput.','No 50k monthly/concurrent-user capacity certification or production SLO.','Circuit/cooldown test clock advances and a healthy preflight runs between independent scenarios; within scenarios request timing is real. This is not measured wall-clock recovery after a production cooldown.']};
const save=async()=>{await writeFile(directory+'/report.json',JSON.stringify(report,null,2));await writeFile(directory+'/report.html',renderReport(report));};await save();
let apiServer:Server|undefined,stub:Awaited<ReturnType<typeof startStubProvider>>|undefined,db:{close?:()=>Promise<void>}|undefined;
const histogram=monitorEventLoopDelay({resolution:10});let sampleTimer:ReturnType<typeof setInterval>|undefined;
const samples:Sample[]=[];let rssPeak=process.memoryUsage().rss,heapPeak=process.memoryUsage().heapUsed;
try {
  // Config is first evaluated only after bootstrap environment isolation and network fencing.
  const [{createDatabase},{runMigrations},{createApp},{createConfiguredAiClient},{users},{signAccessToken},{serve},{sql}] = await Promise.all([
    import('../../src/db/client.js'),import('../../src/db/migrate.js'),import('../../src/app.js'),import('../../src/integrations/ai/index.js'),import('../../src/db/schema.js'),import('../../src/lib/tokens.js'),import('@hono/node-server'),import('drizzle-orm'),
  ]);
  const database=createDatabase(':memory:');db=database;await runMigrations(database);
  const now=new Date().toISOString();const actors=Array.from({length:64},(_,i)=>({id:randomUUID(),email:`capacity-${i}@example.invalid`,name:`Synthetic ${i}`,subscriptionTier:'plus',primaryMode:'chat',createdAt:now,updatedAt:now}));
  await database.insert(users).values(actors);const tokens=await Promise.all(actors.map(a=>signAccessToken(a.id)));
  stub=await startStubProvider();fence.allow(stub.port,['/v1/chat/completions']);
  let circuitClockAdvance=0;
  const ai=createConfiguredAiClient(Array.from({length:3},(_,i)=>({slot:i+1,name:`capacity-slot-${i+1}`,provider:'openai' as const,apiKey:STUB_KEY,baseUrl:`http://127.0.0.1:${stub!.port}/v1`,model:`synthetic-model-${i+1}`,complexity:'low' as const,minTier:'free' as const,supportsTools:true,supportsJson:true,timeoutMs:1000})),{now:()=>performance.now()+circuitClockAdvance});
  if(!ai)throw Error('Stub AI client failed');
  const app=createApp({db:database,ai,aiLimits:{perMinute:1000,perDay:100000},ttsConfig:{provider:null},videoLookup:async()=>{throw Error('Video lookup not allowed in capacity harness');}});
  const server=serve({fetch:app.fetch,hostname:'127.0.0.1',port:0});apiServer=server as Server;await once(server,'listening');const address=server.address();if(!address||typeof address==='string')throw Error('No API listener');
  const origin=`http://127.0.0.1:${address.port}`;fence.allow(address.port,['/health','/api/v1/ai/chat']);
  report.ownedLoopbackPorts={api:address.port,stub:stub.port};report.setupMs=Math.round(performance.now()-setupStarted);
  // Warm DB/auth/application modules using a separately labelled synthetic request.
  const warm=await fetch(origin+'/api/v1/ai/chat',{method:'POST',headers:{Authorization:`Bearer ${tokens[0]}`,'Content-Type':'application/json'},body:JSON.stringify({message:'Explain capacity_case_999999 briefly. No tools.',history:[],thinkingMode:'fast'}),signal:AbortSignal.timeout(3000)});
  const warmBody=await warm.json();if(classify(warm.status,warmBody,'capacity_case_999999','chat')!=='useful')throw Error('Warmup application path failed');
  report.warmup={httpRequests:1,providerRequests:stub.rows.length,excludedFromPhaseMetrics:true};
  histogram.enable();const cpuStart=process.cpuUsage();sampleTimer=setInterval(()=>{const memory=process.memoryUsage();rssPeak=Math.max(rssPeak,memory.rss);heapPeak=Math.max(heapPeak,memory.heapUsed);},50);
  let ordinal=0;
  for(const scenario of scenarios(profile)) {
    circuitClockAdvance+=600001; // Do not wait real cooldowns in this isolated test.
    // An expired circuit is half-open, not healthy. Explicitly verify one good
    // probe before injecting the next independent fault; exclude preflight load.
    stub.setScenario({...scenario,name:'preflight-'+scenario.name,delayMs:0,fault:'none'});
    const preflightMarker='capacity_case_'+String(900000+report.phases.length);
    const preflight=await fetch(origin+'/api/v1/ai/chat',{method:'POST',headers:{Authorization:`Bearer ${tokens[0]}`,'Content-Type':'application/json'},body:JSON.stringify({message:`Explain ${preflightMarker} briefly. No tools.`,history:[],thinkingMode:'fast'}),signal:AbortSignal.timeout(3000)});
    if(classify(preflight.status,await preflight.json(),preflightMarker,'chat')!=='useful'||ai.getUpstreamHealth().closed!==ai.getUpstreamHealth().groups)throw Error('Healthy phase preflight failed');
    report.warmup.preflightRequests=(report.warmup.preflightRequests??0)+1;
    stub.setScenario(scenario);const providerOffset=stub.rows.length;const before=performance.now();const phaseRows:Sample[]=[];let inFlight=0,clientPeak=0;
    const phaseProvider=stub;
    await Promise.all(Array.from({length:scenario.requests},async(_,i)=>{
      const scheduled=before+(scenario.rps?i*1000/scenario.rps:0);while(performance.now()<scheduled)await sleep(Math.max(1,scheduled-performance.now()));
      const dispatched=performance.now();const actor=scenario.sameUser?0:i%actors.length;const endpoint=scenario.healthEvery&&i%scenario.healthEvery===0?'health':'chat';const index=++ordinal;
      const row:Sample={scenario:scenario.name,index,actor,endpoint,outcome:'generator_dropped',status:null,elapsedMs:0,scheduledToCompleteMs:0,dispatchLagMs:dispatched-scheduled,responseBytes:0};
      if(inFlight>=scenario.clientCap){row.scheduledToCompleteMs=performance.now()-scheduled;phaseRows.push(row);return;}
      inFlight++;clientPeak=Math.max(clientPeak,inFlight);const marker=`capacity_case_${String(index).padStart(6,'0')}`;
      try {
        const response=await fetch(origin+(endpoint==='health'?'/health':'/api/v1/ai/chat'),endpoint==='health'?{signal:AbortSignal.timeout(3000)}:{method:'POST',headers:{Authorization:`Bearer ${tokens[actor]}`,'Content-Type':'application/json'},body:JSON.stringify({message:`Explain ${marker} briefly. No tools.`,history:[],thinkingMode:'fast'}),signal:AbortSignal.timeout(3000)});
        const body=await response.text();row.status=response.status;row.responseBytes=Buffer.byteLength(body);let parsed:unknown;try{parsed=JSON.parse(body);}catch{parsed=null;}
        row.outcome=classify(response.status,parsed,marker,endpoint);
      }catch{row.outcome='transport_error';}
      finally{row.elapsedMs=performance.now()-dispatched;row.scheduledToCompleteMs=performance.now()-scheduled;inFlight--;phaseRows.push(row);}
    }));
    // A browser timeout is not worker completion. Do not change faults until the
    // stub has actually drained; retain all remaining costs in phase duration.
    const drainDeadline=performance.now()+5000;while(phaseProvider.active&&performance.now()<drainDeadline)await sleep(10);if(phaseProvider.active)throw Error('Provider work did not drain');
    samples.push(...phaseRows);const providerRows=stub.rows.slice(providerOffset);const duration=performance.now()-before;
    const phase={...scenario,clientPeak,upstreamHealth:ai.getUpstreamHealth(),...summarise(phaseRows,duration),provider:{requests:providerRows.length,statuses:providerRows.reduce<Record<string,number>>((a,r)=>{a[r.status]=(a[r.status]??0)+1;return a;},{}),latency:distribution(providerRows.map(r=>r.elapsedMs)),formatRequests:providerRows.filter(r=>r.formatRequest).length,connectionClosedBeforeResponse:providerRows.filter(r=>r.connectionClosedBeforeResponse).length}};
    report.phases.push(phase);await save();log(JSON.stringify({phase:scenario.name,planned:phase.planned,outcomes:phase.outcomes,usefulP95Ms:phase.usefulLatency.p95Ms,providerRequests:providerRows.length}));
  }
  // Real TCP client disconnect: observe that aborting the browser request does
  // not admit a second workflow while its original provider work is running.
  const disconnectScenario:Scenario={name:'client-disconnect-probe',requests:1,rps:0,clientCap:1,delayMs:400,fault:'none'};
  stub.setScenario(disconnectScenario);
  const disconnectStart=stub.rows.length;
  const postProbe=(signal?:AbortSignal)=>fetch(origin+'/api/v1/ai/chat',{method:'POST',headers:{Authorization:`Bearer ${tokens[63]}`,'Content-Type':'application/json'},body:JSON.stringify({message:'Explain capacity_case_888888 briefly. No tools.',history:[],thinkingMode:'fast'}),signal:signal??AbortSignal.timeout(3000)});
  const abort=new AbortController();const abandoned=postProbe(abort.signal).then(async r=>{await r.text();return 'completed';},()=> 'aborted');
  const enterDeadline=performance.now()+1000;while(!stub.active&&performance.now()<enterDeadline)await sleep(5);if(!stub.active)throw Error('Disconnect probe never entered provider');
  abort.abort();const clientOutcome=await abandoned;
  const duplicate=await postProbe();const duplicateBody=await duplicate.json();const blocked=classify(duplicate.status,duplicateBody,'capacity_case_888888','chat')==='user_busy';
  const drainDeadline=performance.now()+3000;while(stub.active&&performance.now()<drainDeadline)await sleep(10);if(stub.active)throw Error('Disconnect probe failed to drain');
  let recovered=false;
  for(let retry=0;retry<10;retry++){const response=await postProbe();const body=await response.json();if(classify(response.status,body,'capacity_case_888888','chat')==='useful'){recovered=true;break;}if(response.status!==429)break;await sleep(20);}
  report.disconnectProbe={clientOutcome,duplicateStatus:duplicate.status,blockedWhileActualWorkRunning:blocked,recoveredAfterCompletion:recovered,providerRequests:stub.rows.length-disconnectStart};
  histogram.disable();report.resources={cpu:process.cpuUsage(cpuStart),rssPeakBytes:rssPeak,heapPeakBytes:heapPeak,eventLoopDelayMs:{p50:histogram.percentile(50)/1e6,p95:histogram.percentile(95)/1e6,p99:histogram.percentile(99)/1e6,max:histogram.max/1e6}};
  const counts=(await database.execute(sql`select (select count(*) from users) as users, (select count(*) from habits) as habits`) as {rows:{users:number|string;habits:number|string}[]}).rows[0];
  const find=(name:string)=>report.phases.find((p:Scenario)=>p.name===name);
  report.checks=[
    {name:'No non-owned network attempted',pass:fence.denied.length===0},
    {name:'Synthetic database actor count and no habit writes',pass:Number(counts.users)===64&&Number(counts.habits)===0},
    {name:'Real HTTP disconnect retains lease then recovers',pass:report.disconnectProbe.clientOutcome==='aborted'&&report.disconnectProbe.blockedWhileActualWorkRunning&&report.disconnectProbe.recoveredAfterCompletion&&report.disconnectProbe.providerRequests===2},
    {name:'No invalid/cross-marker successful replies',pass:!samples.some(s=>s.outcome==='invalid_reply')},
    {name:'Steady and recovery traffic actually exercised',pass:(find('steady').outcomes.useful??0)>0&&(find('recovery').outcomes.useful??0)>0},
    {name:'Burst overload observed rather than hidden',pass:(find('burst').outcomes.admission_rejected??0)>0},
    {name:'Duplicate-user guard observed',pass:(find('duplicate-user').outcomes.user_busy??0)>0},
    {name:'Both injected upstream faults observable',pass:(find('provider-429').outcomes.provider_failure??0)>0&&(find('provider-outage').outcomes.provider_failure??0)>0},
    {name:'Provider deadlines fail boundedly, without client timeout',pass:(find('provider-deadline').outcomes.provider_failure??0)>0&&!samples.some(s=>s.scenario==='provider-deadline'&&s.outcome==='transport_error')},
    {name:'Shared-domain faults suppress redundant upstream attempts',pass:['provider-429','provider-outage'].every(name=>find(name).provider.requests<find(name).requests-(find(name).outcomes.health_ok??0)&&(find(name).outcomes.circuit_rejected??0)>0)},
    {name:'Formatting-repair path exercised',pass:find('format-repair').provider.formatRequests>0},
    {name:'Recovery useful replies without unexpected failure',pass:(find('recovery').outcomes.useful??0)>0&&!samples.some(s=>s.scenario==='recovery'&&!['useful','health_ok'].includes(s.outcome))},
    {name:'No client timeout / unexpected HTTP failure',pass:!samples.some(s=>['transport_error','http_error'].includes(s.outcome))},
  ];
  report.stub={requests:stub.rows.length,maxActive:stub.peak,reportedTokensPerCall:24,notRealModelTokens:true};report.network={denied:fence.denied,externalProviderCalls:0};report.status=report.checks.every((c:{pass:boolean})=>c.pass)?'CHECKS_PASSED_NOT_CAPACITY_CERTIFIED':'CHECKS_FAILED';report.finishedAt=new Date().toISOString();report.applicationLogLines=applicationLogLines;report.samples=samples;await save();log(`Report: ${directory}/report.html`);log(JSON.stringify({status:report.status,checks:report.checks}));if(report.status==='CHECKS_FAILED')process.exitCode=1;
}catch(error){report.status='HARNESS_FAILED';report.error=error instanceof Error?error.message:'Harness failed';report.network={denied:fence.denied};await save();errorLog(report.error);process.exitCode=1;}
finally{if(sampleTimer)clearInterval(sampleTimer);histogram.disable();if(apiServer)await closeServer(apiServer).catch(()=>{});if(stub)await closeServer(stub.server).catch(()=>{});await db?.close?.();fence.restore();}
