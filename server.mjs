import http from 'node:http';import fs from 'node:fs';import fsp from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawn} from 'node:child_process';import {pipeline} from 'node:stream/promises';
const root=path.dirname(fileURLToPath(import.meta.url)), port=Number(process.env.PORT||4173), host='127.0.0.1';
const publicDir=path.join(root,'public');const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.zip':'application/zip'};
let active=false;
const reply=(res,code,body,type='text/plain; charset=utf-8')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)};
function basicProject(p){return p?.format==='gesture-lab-project'&&p.version===1&&((p.logicalWidth===1000&&p.logicalHeight===720)||(p.logicalWidth===740&&p.logicalHeight===1000))&&p.initialPaper&&Array.isArray(p.events)&&p.events.length<=100000&&p.events.every(e=>['stroke','paper','reload','water','evolve','dry','ground','livingStart'].includes(e?.type))}
const server=http.createServer(async(req,res)=>{
 if(![`${host}:${port}`,`localhost:${port}`].includes(req.headers.host))return reply(res,403,'Host non consentito.');
 const pathname=new URL(req.url,`http://${host}:${port}`).pathname;
 if(pathname==='/api/health'&&req.method==='GET')return reply(res,200,JSON.stringify({gestureLabPrint:true}),'application/json');
 if(pathname==='/api/render'&&req.method==='POST'){
  if(![`http://${host}:${port}`,`http://localhost:${port}`].includes(req.headers.origin)||!req.headers['content-type']?.startsWith('application/json'))return reply(res,403,'Origine non consentita.');
  if(active)return reply(res,409,'Un rendering è già in corso.');active=true;let dir;let child;let aborted=false;const cancel=()=>{if(!res.writableEnded){aborted=true;child?.kill();}};res.on('close',cancel);
  try{let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>20*1024*1024)throw Error('Progetto oltre 20 MiB.');chunks.push(chunk);}let {project,width,dpi}=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!basicProject(project)||!Number.isInteger(width)||width<100||width>11100||!Number.isInteger(dpi)||dpi<72||dpi>1200)throw Error('Progetto o parametri non validi.');
   dir=await fsp.mkdtemp(path.join(os.tmpdir(),'gesture-web-'));const input=path.join(dir,'project.json'), output=path.join(dir,'opera.png');await fsp.writeFile(input,JSON.stringify(project));if(aborted)return;
   await new Promise((resolve,reject)=>{let tail='';child=spawn(process.execPath,[path.join(root,'print','render-print.mjs'),input,output,'--width',String(width),'--tile','256','--cache','12','--dpi',String(dpi),'--scratch',dir],{stdio:['ignore','pipe','pipe'],windowsHide:true});child.stdout.on('data',d=>process.stdout.write(d));child.stderr.on('data',d=>{tail=(tail+d).slice(-2000);});child.on('error',reject);child.on('close',c=>c===0?resolve():reject(Error('Renderer interrotto ('+c+'): '+tail)));});
   if(aborted)return;let stat=await fsp.stat(output);res.writeHead(200,{'Content-Type':'image/png','Content-Length':stat.size,'Content-Disposition':'attachment; filename="gesture-print.png"','Cache-Control':'no-store'});await pipeline(fs.createReadStream(output),res);
  }catch(e){if(!res.headersSent&&!res.destroyed)reply(res,400,String(e.message));}finally{active=false;res.off('close',cancel);if(dir)await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{});}return;
 }
 if(!['GET','HEAD'].includes(req.method))return reply(res,405,'Metodo non supportato.');
 const name=pathname==='/'?'index.html':pathname.slice(1);if(!/^[a-zA-Z0-9._-]+$/.test(name))return reply(res,404,'Non trovato.');let file=path.join(publicDir,name);try{const stat=await fsp.stat(file);if(!stat.isFile())throw Error();res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});if(req.method==='HEAD')res.end();else await pipeline(fs.createReadStream(file),res);}catch{if(!res.headersSent)reply(res,404,'Non trovato.');}
});server.listen(port,host,()=>console.log(`Gesture Lab: http://${host}:${port}`));
