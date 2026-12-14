#!/usr/bin/env node
// Static diagnostic only. Does not load Dove config, .env, database or AI code.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const page=await readFile(new URL('./edge-speech-diagnostic.html',import.meta.url));
const server=createServer((request,response)=>{
  if(request.method!=='GET'||request.url!=='/'||!/^127\.0\.0\.1:\d+$/.test(request.headers.host??'')){response.writeHead(404);response.end();return;}
  response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; media-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'Permissions-Policy':'microphone=(self), camera=(), geolocation=()'});response.end(page);
});
server.listen(0,'127.0.0.1',()=>{const a=server.address();console.log(`Open this address in a normal Microsoft Edge tab: http://127.0.0.1:${a.port}/\nNo microphone starts automatically. Ctrl+C stops this local page server.`);});
