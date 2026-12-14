import {createServer, type Server} from 'node:http';
import {setTimeout as sleep} from 'node:timers/promises';
import {once} from 'node:events';
import type {Scenario} from './metrics.js';
export const STUB_KEY='synthetic-capacity-provider-not-a-real-key';
export type ProviderRow={scenario:string;status:number;elapsedMs:number;model:string;formatRequest:boolean;connectionClosedBeforeResponse:boolean};
export async function startStubProvider() {
  let phase:Scenario={name:'setup',requests:0,rps:0,clientCap:1,delayMs:0,fault:'none'};let active=0,peak=0;
  const rows:ProviderRow[]=[];const counts=new Map<string,number>();
  const server=createServer(async(req,res)=>{
    if(req.method!=='POST'||req.url!=='/v1/chat/completions'||req.headers.authorization!==`Bearer ${STUB_KEY}`){res.writeHead(403);res.end();return;}
    const selected={...phase};const started=performance.now();active++;peak=Math.max(peak,active);let status=500;let formatRequest=false;let connectionClosedBeforeResponse=false;
    try {
      let text='';for await(const chunk of req){text+=chunk;if(text.length>150000)throw Error('Stub payload too large');}
      const body=JSON.parse(text) as {model:string;messages:{content?:string}[];response_format?:unknown};
      await sleep(selected.delayMs);
      connectionClosedBeforeResponse=res.destroyed||res.closed;
      status=selected.fault==='outage'?503:selected.fault==='rate_limit'?429:200;
      if(status!==200){res.writeHead(status,{'Content-Type':'application/json','Retry-After':'1'});res.end(JSON.stringify({error:{message:'Synthetic injected fault; no real provider contacted',code:'synthetic_fault'}}));return;}
      const marker=body.messages.map(m=>m.content??'').join('\n').match(/capacity_case_\d{6}/)?.[0]??'missing-marker';
      const key=selected.name+':'+marker;const seen=(counts.get(key)??0)+1;counts.set(key,seen);
      formatRequest=Boolean(body.response_format);
      const invalid=selected.fault==='malformed'&&seen===1&&!body.response_format;
      const reply={bubble_mood:'focused',delivery:{mode:'conversational',expression:'neutral',laugh:'none',phrase_expressions:[]},cards:[{type:'dove_message',title:'Synthetic reply',body:`Synthetic checked answer ${marker}.`,items:null,video_query:null,action_label:null}],quick_replies:[]};
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({id:'synthetic-capacity-completion',object:'chat.completion',choices:[{index:0,finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(invalid?{not_a_reply:true}:reply)}}],usage:{prompt_tokens:12,completion_tokens:12,total_tokens:24}}));
    }catch{if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});res.end('{"error":{"message":"Synthetic stub failed"}}');}
    finally{rows.push({scenario:selected.name,status,elapsedMs:performance.now()-started,model:'synthetic-model',formatRequest,connectionClosedBeforeResponse});active--;}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();if(!address||typeof address==='string')throw Error('No stub address');
  return {server,port:address.port,rows,get active(){return active;},get peak(){return peak;},setScenario(next:Scenario){if(active)throw Error('Provider work did not drain before next phase');phase=next;}};
}
export async function closeServer(server:Server) {server.closeIdleConnections();await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
