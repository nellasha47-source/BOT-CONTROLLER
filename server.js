'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);
const RUNNER_URL = (process.env.RUNNER_URL || '').replace(/\/+$/, '');
const RUNNER_SECRET = process.env.RUNNER_SHARED_SECRET || '';
const WEB_PASSWORD = process.env.WEB_PASSWORD || '';
const COOKIE_NAME = 'ariyan_web_session';
const MAX_BODY = 12 * 1024 * 1024;
const MIME = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
function sign(value){return crypto.createHmac('sha256', WEB_PASSWORD).update(value).digest('hex');}
function parseCookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),decodeURIComponent(x.slice(i+1))]}));}
function authed(req){if(!WEB_PASSWORD)return false;const c=parseCookies(req)[COOKIE_NAME]||'';const [v,s]=c.split('.');return v==='v1' && s===sign('ariyan-web-v1');}
function send(res,status,obj,headers={}){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers});res.end(JSON.stringify(obj));}
function readBody(req){return new Promise((resolve,reject)=>{let b=[];let n=0;req.on('data',c=>{n+=c.length;if(n>MAX_BODY){reject(new Error('Request too large'));req.destroy();}else b.push(c)});req.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(b).toString('utf8')||'{}'))}catch{reject(new Error('Invalid JSON'))}});req.on('error',reject)});}
const ALLOWED = new Set(['/health','/setup','/setup/status','/session/start','/session/logs','/session/stdin','/session/stop','/session/route']);
async function proxy(req,res,url){if(!RUNNER_URL||!RUNNER_SECRET)return send(res,503,{ok:false,error:'Server setup incomplete: RUNNER_URL and RUNNER_SHARED_SECRET are required.'});
 const runnerPath=url.pathname.startsWith('/api/')?url.pathname.slice(4):''; const targetPath=runnerPath+(url.search||''); if(!runnerPath||!ALLOWED.has(runnerPath))return send(res,404,{ok:false,error:'Endpoint not allowed'});
 let body; if(!['GET','HEAD'].includes(req.method)){try{body=await readBody(req)}catch(e){return send(res,400,{ok:false,error:e.message})}}
 try{const upstream=await fetch(RUNNER_URL+targetPath,{method:req.method,headers:{'authorization':'Bearer '+RUNNER_SECRET,...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(120000)});const text=await upstream.text();res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')||'application/json','cache-control':'no-store'});res.end(text)}catch(e){send(res,502,{ok:false,error:'Runner connection failed: '+e.message})}}
const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/api/login'&&req.method==='POST'){try{const b=await readBody(req);if(!WEB_PASSWORD)return send(res,503,{ok:false,error:'WEB_PASSWORD is not configured'});const supplied=Buffer.from(String(b.password||''));const expected=Buffer.from(WEB_PASSWORD);if(supplied.length!==expected.length||!crypto.timingSafeEqual(supplied,expected)){return send(res,401,{ok:false,error:'Incorrect password'});}return send(res,200,{ok:true},{'set-cookie':`${COOKIE_NAME}=v1.${sign('ariyan-web-v1')}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800`})}catch(e){return send(res,400,{ok:false,error:e.message})}}
 if(url.pathname==='/api/logout'&&req.method==='POST')return send(res,200,{ok:true},{'set-cookie':`${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`});
 if(url.pathname.startsWith('/api/')){if(!authed(req))return send(res,401,{ok:false,error:'Please sign in'});return proxy(req,res,url)}
 let p=path.normalize(path.join(ROOT,decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname)));if(!p.startsWith(ROOT))return send(res,403,{ok:false,error:'Forbidden'});fs.readFile(p,(err,data)=>{if(err)return send(res,404,{ok:false,error:'Not found'});res.writeHead(200,{'content-type':MIME[path.extname(p)]||'application/octet-stream','x-content-type-options':'nosniff','x-frame-options':'DENY','referrer-policy':'no-referrer'});res.end(data)});
});
server.listen(PORT,'0.0.0.0',()=>console.log(`ARIYAN web panel listening on ${PORT}`));
