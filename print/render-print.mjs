import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {once} from 'node:events';
const args=process.argv.slice(2), opts=Object.fromEntries(args.slice(2).map((v,i,a)=>v.startsWith('--')?[v.slice(2),a[i+1]]:[]).filter(v=>v.length));
if(args.length<2){console.log('node render-print.mjs project.json output.png --width 7000 --tile 256 --cache 24 --dpi 300');process.exit(0)}
const project=JSON.parse(fs.readFileSync(args[0],'utf8'));
if(project.format!=='gesture-lab-project'||project.version!==1||!Array.isArray(project.events))throw Error('Formato progetto non valido');
const LW=project.logicalWidth,LH=project.logicalHeight,W=Number(opts.width||3000),Q=W/LW,H=Math.round(LH*Q),N=W*H,T=Number(opts.tile||256),CACHE=Number(opts.cache||24),dpi=Number(opts.dpi||300);
if(!Number.isInteger(W)||W<100||W>15000||!Number.isFinite(Q)||LH<=0||H>15000||!Number.isInteger(T)||T<32||T>512||!Number.isInteger(CACHE)||CACHE<4||CACHE>128||!Number.isFinite(dpi)||dpi<=0)throw Error('Dimensioni o parametri non validi');
const TX=Math.ceil(W/T),TY=Math.ceil(H/T),CELLS=T*T,F=51,tmp=fs.mkdtempSync(path.join(opts.scratch||os.tmpdir(),'gesture-print-'));
let dataDir=path.join(tmp,'state');fs.mkdirSync(dataDir);const cache=new Map(),existing=new Set();let paperConfig=project.initialPaper,terrainConfig=paperConfig,terrainCache=new Map(),overlay=null,phaseWrite=false,activePaperSeed=paperConfig.seed,activeGrain=paperConfig.grain;
const file=(dir,k)=>path.join(dir,`${k}.bin`);
function blank(){let a=new Float64Array(CELLS*F);for(let i=0;i<a.length;i+=F){a[i]=a[i+1]=a[i+2]=1;a[i+14]=a[i+15]=a[i+16]=1;}return a}
function flush(k,v){if(v.dirty){fs.writeFileSync(file(dataDir,k),Buffer.from(v.a.buffer));existing.add(k);v.dirty=false}}
function getTile(k,create=false){let v=cache.get(k);if(v){cache.delete(k);cache.set(k,v);return v}if(!existing.has(k)&&!create)return null;let a;if(existing.has(k)){let b=fs.readFileSync(file(dataDir,k));a=new Float64Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength))}else a=blank();v={a,dirty:false};cache.set(k,v);if(cache.size>CACHE){let [key,old]=cache.entries().next().value;flush(key,old);cache.delete(key)}return v}
function xy(i){let y=Math.floor(i/W),x=i-y*W;return [x,y]}
function tileKey(x,y){return Math.floor(y/T)*TX+Math.floor(x/T)}
function indexTile(x,y){return ((y%T)*T+x%T)*F}
function readCell(x,y,c){if(overlay&&x>=overlay.x0&&x<overlay.x1&&y>=overlay.y0&&y<overlay.y1)return overlay.a[((y-overlay.y0)*overlay.w+x-overlay.x0)*F+c];let v=getTile(tileKey(x,y));return v?v.a[indexTile(x,y)+c]:(c<3||c>=14&&c<17)?1:0}
function writeCell(x,y,c,value){if(overlay){if(x<overlay.x0||x>=overlay.x1||y<overlay.y0||y>=overlay.y1)throw Error('Scrittura oltre halo');overlay.a[((y-overlay.y0)*overlay.w+x-overlay.x0)*F+c]=value;return}let v=getTile(tileKey(x,y),true);v.a[indexTile(x,y)+c]=value;v.dirty=true}
function field(offset,stride,fp32=false){return new Proxy({}, {get(_,k){if(typeof k!=='string'||!/^\d+$/.test(k))return undefined;let n=+k,i=Math.floor(n/stride),[x,y]=xy(i);return readCell(x,y,offset+n%stride)},set(_,k,v){let n=+k,i=Math.floor(n/stride),[x,y]=xy(i);writeCell(x,y,offset+n%stride,fp32?Math.fround(v):v);return true}})}
const trans=field(0,3,true),add=field(3,3,true),wet=field(6,1,true),mass=field(7,1),mobile=field(8,1),moments=field(9,5);
function getTerrain(k){let a=terrainCache.get(k);if(a){terrainCache.delete(k);terrainCache.set(k,a);return a}a=new Float32Array(CELLS*4);let p=terrainConfig,s=p.seed,scale=(1.5+p.grain*.11)*Q,dir=p.fiberDirection*Math.PI/180,ca=Math.cos(dir),sa=Math.sin(dir),coh=p.fiberCoherence/100,ox=k%TX*T,oy=Math.floor(k/TX)*T;
for(let y=oy;y<Math.min(H,oy+T);y++)for(let x=ox;x<Math.min(W,ox+T);x++){let i=((y-oy)*T+x-ox)*4,n=.46*noise(x,y,scale,s)+.27*noise(x,y,scale*2.9,s+7)+.17*noise(x,y,scale*.37,s+31)+.10*hash(x,y,s+98);a[i]=clamp((n-.5)*1.8+.5);a[i+1]=clamp(.65*noise(x*1.7,y,scale*.85,s+53)+.35*hash(x,y,s+8));let u=x*ca+y*sa,v=-x*sa+y*ca,strand=noise(u/(2+coh*8),v,Math.max(1.1*Q,scale*.28),s+501),mesh=noise(x,y,scale*.55,s+722);a[i+2]=clamp((.69*strand+.31*mesh-.28)*1.75);a[i+3]=dir+(noise(x,y,scale*2,s+621)-.5)*Math.PI*(1.15-.95*coh)}terrainCache.set(k,a);if(terrainCache.size>CACHE)terrainCache.delete(terrainCache.keys().next().value);return a}
function terrainField(c){return new Proxy({}, {get(_,k){let [x,y]=xy(+k);return getTerrain(tileKey(x,y))[((y%T)*T+x%T)*4+c]}})}
const height=terrainField(0),pores=terrainField(1),fiberStrength=terrainField(2),fiberAngle=terrainField(3);
function setPaper(p,regenerate=false){paperConfig=p;activePaperSeed=p.seed;if(regenerate){terrainConfig=p;terrainCache.clear()}}
let settings={},compareMode=false,charge=0,loadedColor=null,chargeInitial=0,releaseTotal=0,mobileTotal=0,bounds=null,simTime=0,simTick=0,lastGPUDrift=0,gpuFailure='',DT=1/12;
const BUNDLES=97,reservoirs=new Float64Array(BUNDLES),surface=new Float64Array(BUNDLES),internal=new Float64Array(BUNDLES),initial=new Float64Array(BUNDLES),tipInitial=new Float64Array(BUNDLES),retired=new Uint8Array(BUNDLES);
const sum=a=>a.reduce((x,y)=>x+y,0),$=k=>({value:settings[k]??paperConfig[k]??0,textContent:''});
function brush(){return {}}function render(){}function temporalStats(){}function tracePoint(s,used=0,step=0){s.used+=used}function touchBounds(x0,y0,x1,y1){bounds=bounds?[Math.min(bounds[0],x0),Math.min(bounds[1],y0),Math.max(bounds[2],x1),Math.max(bounds[3],y1)]:[x0,y0,x1,y1]}
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), mix=(a,b,t)=>a+(b-a)*t, smooth=t=>t*t*(3-2*t);
function hash(x,y,s){let n=Math.imul(x+12345,374761393)^Math.imul(y+6789,668265263)^Math.imul(s,1274126177);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295}
function noise(x,y,scale,s){x/=scale;y/=scale;let ix=Math.floor(x),iy=Math.floor(y),u=smooth(x-ix),v=smooth(y-iy);return mix(mix(hash(ix,iy,s),hash(ix+1,iy,s),u),mix(hash(ix,iy+1,s),hash(ix+1,iy+1,s),u),v)}
const brushDefs=[['size','Larghezza',2,180,76,'px'],['pressure','Pressione',1,100,55],['stiffness','Rigidità setole',0,100,58],['spread','Apertura setole',0,100,55],['tilt','Inclinazione',0,100,35],['speed','Velocità nominale',1,100,45],['load','Carica iniziale',1,100,78],['depletion','Esaurimento',0,100,48],['reserve','Riserva addizionale',0,100,0],['edgeSharpness','Nitidezza bordo',0,100,0],['stickSlip','Stick-slip',0,100,75],['bundleVariance','Differenza fra setole',0,100,65],['inertia','Inerzia elastica',0,100,45],['flyWhite','Fly White longitudinale',0,100,65],['interaction','Interazione con pigmento',0,100,65],['rewet','Riattivazione strato secco',0,100,0],['imprint','Impronta materica',0,100,0],['plate','Monotipo / rilievo matrice',0,100,0]];
const pigmentDefs=[['wetness','Diluizione / acqua',0,100,17],['viscosity','Viscosità',0,100,62],['concentration','Concentrazione',0,100,87],['opacity','Potere coprente',0,100,85],['granulation','Granulazione',0,100,72],['adhesion','Adesione',0,100,65],['feed','Migrazione interna',0,100,35]];
const paperDefs=[['roughness','Rugosità',0,100,65],['grain','Scala grana',1,100,42],['friction','Attrito',0,100,62],['porosity','Porosità',0,100,58],['absorb','Assorbenza',0,100,61],['moisture','Umidità iniziale',0,100,0],['fiberResistance','Resistenza fibre',0,100,72],['fiberDirection','Orientamento fibre',0,180,35,'°'],['fiberCoherence','Allineamento fibre',0,100,65]];

function opticalDeposit(i,m,r,g,b,op){if(m<=0)return;let j=i*3,a=1-Math.exp(-m*op*10);for(let c=0;c<3;c++){let col=c===0?r:c===1?g:b;let t=Math.exp(-m*(1-op)*(-Math.log(Math.max(.008,col)))*2.1)*(1-a);trans[j+c]*=t;add[j+c]=add[j+c]*t+col*a;}}
// Living Matter: three independent mobile pigment populations, sharing water.
// Channels: mass, linear RGB mass moments, opacity, mobility, spread, drying,
// direction cosine and sine. No pigment is created during transport.
const LC=10, LM=3;
let livingEnabled=false,activeLivingProfile=null;
const defaultLivingProfile={mode:'flow',spread:0.65,dry:0.30,angle:32};
function cleanLivingProfile(p){let a=p||defaultLivingProfile;return {mode:['slow','flow','ghost'].includes(a.mode)?a.mode:'flow',spread:Number.isFinite(a.spread)?clamp(a.spread):.65,dry:Number.isFinite(a.dry)?clamp(a.dry):.30,angle:Number.isFinite(a.angle)?clamp(a.angle,0,359):32};}
function livingIndex(p){return p.mode==='slow'?0:p.mode==='ghost'?2:1;}
function livingVector(m,col,op,mob,p){let t=p.angle*Math.PI/180;return [m,m*col[0],m*col[1],m*col[2],m*op,m*mob,m*p.spread,m*p.dry,m*Math.cos(t),m*Math.sin(t)];}
function livingAdd(i,m,col,op,mob){if(!livingEnabled||m<=0)return;let p=activeLivingProfile||defaultLivingProfile,k=livingIndex(p),a=livingArray(k,true),v=livingVector(m,col,op,mob,p),j=i*LC;for(let c=0;c<LC;c++)a[j+c]+=v[c];}
function livingExtract(i,f){if(!livingEnabled)return null;let packet=new Float64Array(LC*LM),j=i*LC;for(let k=0;k<LM;k++){let a=livingArray(k,false);if(!a||a[j]<=0)continue;for(let c=0;c<LC;c++){let v=a[j+c]*f;a[j+c]-=v;packet[k*LC+c]=v;}}return packet;}
function livingLift(packet,m,col){if(!packet||m<=0)return;let p=activeLivingProfile||defaultLivingProfile,k=livingIndex(p),v=livingVector(m,col,.65,.75,p);for(let c=0;c<LC;c++)packet[k*LC+c]+=v[c];}
function livingSplat(i,packet,w){if(!packet)return;let j=i*LC;for(let k=0;k<LM;k++){if(packet[k*LC]<=0)continue;let a=livingArray(k,true);for(let c=0;c<LC;c++)a[j+c]+=packet[k*LC+c]*w;}}
function livingStartRaw(){if(livingEnabled)return;if(mobileTotal>1e-8)throw Error('Living Matter richiede un foglio senza pigmento mobile preesistente');livingEnabled=true;}
function livingPad(){return Math.ceil(8*Math.max(1,Q))+4;}
// Finite-volume water exchange; pigment transport is a normalized directional
// scatter per population, followed by local drying. All reads use one snapshot.
function livingStep(selective=true){if(!bounds||compareMode)return;let pad=livingPad(),[x0,y0,x1,y1]=bounds;x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(W,x1+pad);y1=Math.min(H,y1+pad);let w=x1-x0,h=y1-y0,n=w*h;
 const abs=+$('absorb').value/100,oldW=new Float64Array(n),newW=new Float64Array(n),por=new Float32Array(n),rel=new Float32Array(n),ang=new Float32Array(n),glob=new Float64Array(n),oldMobile=new Float64Array(n);let old=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let j=y*w+x,i=(y+y0)*W+x+x0;glob[j]=i;oldW[j]=wet[i];newW[j]=wet[i];por[j]=pores[i];rel[j]=height[i];ang[j]=fiberAngle[i];oldMobile[j]=mobile[i];old+=mobile[i];}
 function exchangeWater(a,b){let q=(oldW[a]-oldW[b])*(.045+.08*(por[a]+por[b])*.5);newW[a]-=q;newW[b]+=q;}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let j=y*w+x;if(x+1<w)exchangeWater(j,j+1);if(y+1<h)exchangeWater(j,j+w);}
 for(let j=0;j<n;j++){newW[j]=Math.max(0,newW[j]-(.0016+.0045*abs*(.3+.7*por[j])));if(newW[j]<1e-5)newW[j]=0;let i=glob[j];wet[i]=newW[j];mass[i]=Math.max(0,mass[i]-oldMobile[j]);mobile[i]=0;for(let c=0;c<5;c++)moments[i*5+c]=0;}
 let nextBounds=null,total=0,totalFixed=0;
 for(let k=0;k<LM;k++){let a=livingArray(k,false);if(!a)continue;let out=new Float64Array(n*LC),has=false;
 function tap(x,y,src,weight){if(weight<=0)return;x=clamp(x,0,w-1);y=clamp(y,0,h-1);let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;let i00=(iy*w+ix)*LC,i10=(iy*w+Math.min(w-1,ix+1))*LC,i01=(Math.min(h-1,iy+1)*w+ix)*LC,i11=(Math.min(h-1,iy+1)*w+Math.min(w-1,ix+1))*LC;let f00=weight*(1-fx)*(1-fy),f10=weight*fx*(1-fy),f01=weight*(1-fx)*fy,f11=weight*fx*fy;for(let c=0;c<LC;c++){let z=a[src+c];out[i00+c]+=z*f00;out[i10+c]+=z*f10;out[i01+c]+=z*f01;out[i11+c]+=z*f11;}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let j=y*w+x,src=glob[j]*LC,m=a[src];if(m<=0)continue;has=true;let spread=clamp(a[src+6]/m),mob=clamp(a[src+5]/m),water=clamp(oldW[j]*5),activity=spread*water*(.28+.72*mob)*(.42+.58*por[j]),ca=a[src+8]/m,sa=a[src+9]/m,theta=ang[j],dx=0,dy=0,r=1,side=1,q;
  if(k===0){r=Math.max(1,Q*.9);side=r;q=.045*activity;ca=Math.cos(theta);sa=Math.sin(theta);}
  else if(k===1){r=Math.max(1,Q*1.65);side=r*.7;q=.14*activity;let t=simTime*.35,xx=(x+x0)/Q,yy=(y+y0)/Q;dx=Q*activity*(.48*Math.sin(yy*.061+t)+.28*Math.cos(theta));dy=Q*activity*(.48*Math.cos(xx*.053-t)+.28*Math.sin(theta));ca=Math.cos(theta);sa=Math.sin(theta);}
  else {r=Math.max(1,Q*(1.5+3.0*activity));side=r*.63;q=.21*activity;dx=Q*.55*activity*ca;dy=Q*.55*activity*sa;}
  tap(x+dx,y+dy,src,1-4*q);tap(x+dx+ca*r,y+dy+sa*r,src,q);tap(x+dx-ca*r,y+dy-sa*r,src,q);tap(x+dx-sa*side,y+dy+ca*side,src,q);tap(x+dx+sa*side,y+dy-ca*side,src,q);
 }
 if(!has)continue;
 for(let j=0;j<n;j++){let i=glob[j],src=j*LC,z=i*LC,m=out[src];if(m<=0&&a[z]<=0)continue;if(m<=0){for(let c=0;c<LC;c++)a[z+c]=0;continue;}let dry=selective?clamp(out[src+7]/m):.30;let f=newW[j]===0||m<1e-10?1:1-Math.exp(-DT*(.10+dry*.95)*(.25+.75*abs)*(.25+.75*(1-clamp(newW[j])))*(selective?(.7+.6*por[j]):1));let fixed=m*f,remain=m-fixed;
 if(fixed>0)opticalDeposit(i,fixed,clamp(out[src+1]/m),clamp(out[src+2]/m),clamp(out[src+3]/m),clamp(out[src+4]/m));mass[i]+=m;mobile[i]+=remain;total+=remain;totalFixed+=fixed;for(let c=0;c<LC;c++)a[z+c]=out[src+c]*(1-f);for(let c=0;c<5;c++)moments[i*5+c]+=a[z+c+1];}
 }
 for(let j=0;j<n;j++)if(newW[j]>0||mobile[glob[j]]>0){let x=j%w+x0,y=Math.floor(j/w)+y0;nextBounds=nextBounds?[Math.min(nextBounds[0],x),Math.min(nextBounds[1],y),Math.max(nextBounds[2],x+1),Math.max(nextBounds[3],y+1)]:[x,y,x+1,y+1];}
 bounds=nextBounds;mobileTotal=total;simTime+=DT;simTick++;lastGPUDrift=total+totalFixed-old;render();temporalStats();
}

const livingFields=Array.from({length:3},(_,k)=>field(21+k*10,10));function livingArray(k,create){return livingFields[k];}
function putPigment(i,m,col,op,mobility){let moving=m*mobility, fixed=m-moving;opticalDeposit(i,fixed,col[0],col[1],col[2],op);if(moving>0){livingAdd(i,moving,col,op,mobility);mobile[i]+=moving;mobileTotal+=moving;let j=i*5;for(let c=0;c<3;c++)moments[j+c]+=moving*col[c];moments[j+3]+=moving*op;moments[j+4]+=moving*mobility;}}
function transferPigment(a,b,q){let old=mobile[a];if(q<=0||old<=0)return; q=Math.min(old,q);let f=q/old, j=a*5,k=b*5;for(let c=0;c<5;c++){let v=moments[j+c]*f;moments[j+c]-=v;moments[k+c]+=v;}mobile[a]-=q;mobile[b]+=q;mass[a]-=q;mass[b]+=q;}
function fixPigment(i,q){let m=mobile[i];if(m<=0||q<=0)return;q=Math.min(q,m);if(livingEnabled)livingExtract(i,q/m);let j=i*5;opticalDeposit(i,q,moments[j]/m,moments[j+1]/m,moments[j+2]/m,clamp(moments[j+3]/m));let f=1-q/m;for(let c=0;c<5;c++)moments[j+c]*=f;mobile[i]-=q;mobileTotal-=q;}

const pools=()=>[sum(reservoirs),sum(surface),sum(internal)];
const brushMass=()=>pools().reduce((a,b)=>a+b,0);
function recharge(value=Number($('load').value)/100,seed=Number($('gestureSeed').value)||17,variance=Number($('bundleVariance').value)/100,recipe=brush()){
 const size=recipe.size,dep=recipe.depletion/100,water=recipe.wetness/100;
 // Absolute capacity per group, fixed until an explicit reload. No dependency on current friction.
 const capacity=Q*Q*(1+.07*(recipe.reserve||0))*Math.max(10,size*size)*(.18+1.65*Math.pow(1-dep,2))/BUNDLES;
 const accessible=.55+.23*water;
 for(let k=0;k<BUNDLES;k++){let m=capacity*clamp(value*(1+variance*.65*(2*hash(k,93,seed)-1)));initial[k]=m;reservoirs[k]=m*accessible;tipInitial[k]=reservoirs[k];surface[k]=m*(1-accessible)*.6;internal[k]=m-reservoirs[k]-surface[k];retired[k]=0;}
 loadedColor=recipe.color;chargeInitial=sum(initial);syncCharge();releaseTotal=0;
}
function syncCharge(){charge=chargeInitial>0?clamp(brushMass()/chargeInitial):0}
function migrate(s,step){const b=s.b; // transfer only, never create mass
 const mobility=b.feed*b.wetness*b.wetness*(1-.92*b.viscosity);
 if(mobility<=0)return;
 for(let k=0;k<BUNDLES;k++){
  let q=internal[k]*(1-Math.exp(-mobility*step*.045));internal[k]-=q;surface[k]+=q;
  q=Math.min(surface[k]*(1-Math.exp(-mobility*step*.085)),Math.max(0,tipInitial[k]-reservoirs[k]));surface[k]-=q;reservoirs[k]+=q;
  if(retired[k]&&reservoirs[k]>Math.max(.000001,tipInitial[k]*.055))retired[k]=0;
 }
}

const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);const lut=Array.from({length:4097},(_,i)=>{let x=i/4096;return Math.round(255*(x<=.0031308?12.92*x:1.055*Math.pow(x,1/2.4)-.055))});const base=[srgb(244/255),srgb(238/255),srgb(222/255)];const rgb=c=>[1,3,5].map(i=>srgb(parseInt(c.slice(i,i+2),16)/255));

function startStroke(b,p,seed,x,y,pressure){let B={...b};for(const d of [...brushDefs,...pigmentDefs])if(d[0]!=='size')B[d[0]]=(B[d[0]]??d[4])/100;let P={...p};for(const d of paperDefs)P[d[0]]/=100;let bristles=Array.from({length:97},(_,i)=>.35+.65*hash(i,0,seed));let s={b:B,p:P,recipe:{...b,color:loadedColor||b.color},initialState:{tip:Array.from(reservoirs),surface:Array.from(surface),internal:Array.from(internal),tipInitial:Array.from(tipInitial),retired:Array.from(retired)},paperRecipe:{...p},seed,x,y,rawX:x,rawY:y,vx:0,vy:0,angle:0,dist:0,lastPressure:pressure,bristles,points:[{x,y,pressure}],startMass:brushMass(),startPaper:0,used:0,trace:[],tension:new Float32Array(BUNDLES),offset:new Float32Array(BUNDLES),lateral:new Float32Array(BUNDLES),pulse:new Float32Array(BUNDLES),locked:new Uint8Array(BUNDLES),colors:rgb(loadedColor||b.color),dirty:null,drag:0,first:true};tracePoint(s);return s}

// Reactive tools: local conservative pickup/transport. Fixed layers are an optical
// composite, so lifting the fixed component is an effective-layer approximation.
function reactiveStamp(s,x,y,angle,pr,step){
 const b=s.b,p=s.p,kind=b.type, scrape=kind==='scraper', strength=b.interaction;
 const radius=Math.max(1,b.size*.5*(.35+.65*Math.sqrt(pr)))*Q;
 const ca=Math.cos(angle),sa=Math.sin(angle),cx=x*Q,cy=y*Q;
 const reach=Math.ceil(radius*1.35+2), x0=Math.max(0,Math.floor(cx-reach)),y0=Math.max(0,Math.floor(cy-reach)),x1=Math.min(W,Math.ceil(cx+reach)),y1=Math.min(H,Math.ceil(cy+reach));
 const dx=ca*Math.min(radius*.28,Math.max(1,step*Q*1.8)),dy=sa*Math.min(radius*.28,Math.max(1,step*Q*1.8));
 let packets=[],removed=0,moved=0;
 let rate=1-Math.exp(-strength*pr*step/Math.max(1,b.size*.15)*(scrape?2.2:1.35));
 for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){
  let u=(xx+.5-cx)*ca+(yy+.5-cy)*sa,v=-(xx+.5-cx)*sa+(yy+.5-cy)*ca;
  let rr=scrape?Math.max(Math.abs(u)/(radius*.42),Math.abs(v)/radius):Math.hypot(u/(radius*.8),v/radius);
  if(rr>=1)continue;
  let i=yy*W+xx,texture=noise(xx,yy,Math.max(1.2,Q*3.1),s.seed+901),contact=smooth(clamp((1-rr)*5))*mix(1,.24+1.15*height[i],p.roughness)*mix(1,.24+1.3*texture,scrape?.8:.38);
  let f=clamp(rate*contact), old=mobile[i], fixed=Math.max(0,mass[i]-old-groundMassAt(i)),wetness=clamp(wet[i]+b.wetness);
  if(!scrape && b.wetness>0){wet[i]=clamp(wet[i]+f*b.wetness*(1-.6*p.absorb));}
  if(mass[i]<=1e-14)continue;
  let q=old*f*(scrape?1:.35+.65*wetness), lift=fixed*f*(scrape?1:b.rewet*wetness*.72);
  if(q+lift<=1e-14)continue;
  let packet=[0,0,0,0,0],j=i*5,k=i*3,classes=livingEnabled?livingExtract(i,old>0?q/old:0):null;let liftedCol=[0,0,0];
  if(q>0){let a=q/old;for(let c=0;c<5;c++){packet[c]=moments[j+c]*a;moments[j+c]-=packet[c];}mobile[i]-=q;mobileTotal-=q;}
  if(lift>0){let keep=clamp(1-lift/fixed);for(let c=0;c<3;c++){
    let t=clamp(trans[k+c]), a=add[k+c], effective=(1-t)>1e-8?clamp(a/(1-t)):1;
    // Transparent absorptive material has little additive component; use its
    // effective reflectance as the color of lifted material.
    let col=clamp(a+t);liftedCol[c]=col;packet[c]+=lift*col;
    let nt=keep===0?1:Math.pow(Math.max(1e-30,t),keep);
    trans[k+c]=nt;add[k+c]=effective*(1-nt);
   }packet[3]+=lift*.65;packet[4]+=lift*.75;livingLift(classes,lift,liftedCol);
  }
  let amount=q+lift;mass[i]-=amount;
  if(scrape){removed+=amount;continue;}
  packets.push([xx,yy,amount,packet,classes]);moved+=amount;
 }
 // Directional redistribution: a separate read/extract pass avoids feedback
 // from newly deposited pigment inside the same stamp. Bilinear splat.
 if(!scrape){for(const [xx,yy,amount,packet,classes] of packets){
  let tx=clamp(xx+dx,0,W-1),ty=clamp(yy+dy,0,H-1),ix=Math.floor(tx),iy=Math.floor(ty),fx=tx-ix,fy=ty-iy;
  for(const [a,c,w] of [[ix,iy,(1-fx)*(1-fy)],[Math.min(W-1,ix+1),iy,fx*(1-fy)],[ix,Math.min(H-1,iy+1),(1-fx)*fy],[Math.min(W-1,ix+1),Math.min(H-1,iy+1),fx*fy]]){
   if(w<=0)continue;let i=c*W+a,j=i*5,m=amount*w;mass[i]+=m;mobile[i]+=m;mobileTotal+=m;livingSplat(i,classes,w);for(let k=0;k<5;k++)moments[j+k]+=packet[k]*w;wet[i]=clamp(wet[i]+b.wetness*w*.025);
  }
 }}
 let pad=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)))+2,rect=[Math.max(0,x0-pad),Math.max(0,y0-pad),Math.min(W,x1+pad),Math.min(H,y1+pad)];
 if(!scrape&&(moved>0||b.wetness>0))touchBounds(...rect);
 s.dirty=s.dirty?[Math.min(s.dirty[0],rect[0]),Math.min(s.dirty[1],rect[1]),Math.max(s.dirty[2],rect[2]),Math.max(s.dirty[3],rect[3])]:rect;
 s.removed=(s.removed||0)+removed;s.moved=(s.moved||0)+moved;
}

function stamp(s,x,y,angle,pr,velocity,step){
 activeLivingProfile=s.livingProfile||(s.livingProfile=cleanLivingProfile(s.recipe.livingProfile));let kind=s.b.type;
 if(['mix','smudge','scraper'].includes(kind)){
  reactiveStamp(s,x,y,angle,pr,step);
  if(kind!=='mix'){tracePoint(s,0,step);return;}
  s.b.type='round';try{paintStamp(s,x,y,angle,pr,velocity,step);}finally{s.b.type=kind;}return;
 }
 paintStamp(s,x,y,angle,pr,velocity,step);
}
function paintStamp(s,x,y,angle,pr,velocity,step){let b=s.b,p=s.p, water=b.wetness, stiff=b.stiffness, isFlat=b.type==='flat',isTransfer=b.type==='transfer',isGraph=b.type==='graphite',isWash=b.type==='wash';migrate(s,step);if(retired.every((v,k)=>v||reservoirs[k]<=0)){tracePoint(s,0,step);return;}
 let centerX=clamp(Math.floor(x*Q),0,W-1),centerY=clamp(Math.floor(y*Q),0,H-1),h0=height[(compareMode?centerY%(230*Q):centerY)*W+centerX];let drag=clamp(p.friction*(.25+.75*pr)*(.6+.4*b.viscosity)*(1-.55*water)+p.roughness*stiff*.24);s.drag=drag;
 let tipFraction=clamp(sum(reservoirs)/Math.max(1e-12,sum(tipInitial)));let flutter=(.82+.18*Math.sqrt(tipFraction))*(1+.07*(h0-.5)*p.roughness);let radius=Math.max(1,b.size*.5*(.31+.69*Math.sqrt(pr))*(.73+.45*b.spread)*flutter);if(isGraph)radius*=.57;
 let length=radius*(isFlat?.32:isTransfer?.67:isWash?.63:.60)*(1+.4*b.tilt);let spread=water*(.6+.4*p.porosity)*(1-.45*p.absorb)*radius*.16;let ca=Math.cos(angle),sa=Math.sin(angle);let rr=Math.ceil(radius+length+spread+radius*.65+2);let x0=Math.max(0,Math.floor((x-rr)*Q)),x1=Math.min(W,Math.ceil((x+rr)*Q)),y0=Math.max(0,Math.floor((y-rr)*Q)),y1=Math.min(H,Math.ceil((y+rr)*Q));let used=0;const strength=b.stickSlip*(isFlat||isGraph?1:isTransfer?.30:.12)*(1-water)*(.3+.7*stiff);const usedBy=new Float64Array(BUNDLES);const availability=reservoirs.map((v,k)=>retired[k]?0:Math.sqrt(clamp(v/Math.max(1e-12,tipInitial[k]))));
 // Each bundle is a spring-slider with a local static threshold and a lower kinetic threshold.
 let localDrag=0;for(let k=0;k<BUNDLES;k++){let q=k/48-1;let bx=clamp(Math.round(Q*(x-sa*q*radius-ca*s.offset[k])),0,W-1),by=clamp(Math.round(Q*(y+ca*q*radius-sa*s.offset[k])),0,H-1);let pi=(compareMode?by%(230*Q):by)*W+bx;let fiber=fiberStrength[pi]*p.fiberResistance;let crossing=Math.abs(Math.sin(angle-fiberAngle[pi]));let resistance=clamp(fiber*(.28+.72*crossing)*(.25+.75*p.friction)*(.35+.65*pr)*(1-.65*water));localDrag+=resistance;let limit=(.7+radius*.17)*strength*(.12+2.7*resistance)*(.72+.56*s.bristles[k]);let kinetic=limit*(.25+.28*(1-stiff));s.pulse[k]*=Math.exp(-step/Math.max(1,radius*.14));
 if(strength<.001){s.tension[k]=s.offset[k]=s.lateral[k]=s.pulse[k]=0;s.locked[k]=0;continue}
 let tension=s.tension[k]+step*strength*(.25+.75*resistance);if(tension>=limit){if(s.locked[k]&&limit>.16&&tension-kinetic>.12){releaseTotal++;s.pulse[k]=clamp((tension-kinetic)/Math.max(.7,radius*.13));}s.tension[k]=kinetic;s.locked[k]=0;}else{s.tension[k]=tension;s.locked[k]=1;}
 s.offset[k]=s.tension[k];let side=Math.sin(2*(fiberAngle[pi]-angle));s.lateral[k]=mix(s.lateral[k],side*s.tension[k]*.60,.40);}
 s.drag=clamp(drag+strength*localDrag/BUNDLES*.4);
 let actualWet=water*(.65+.35*charge);let flow=step/Math.max(3,2*length)*(.48+.92*pr)*(.45+.75*b.adhesion)*(1-.46*velocity)*(1+.28*drag);let color=s.colors, op=b.opacity;
 function footprint(pass,scaleBy){
 for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){let i=yy*W+xx,dx=(xx+.5)/Q-x,dy=(yy+.5)/Q-y;let along=(dx*ca+dy*sa)/Math.max(1,length),cross=(-dx*sa+dy*ca)/radius;let lane=clamp((cross+1)*48,0,96), base=Math.floor(lane), f=lane-base, g=1-f;
 let k0=clamp(base-1,0,96),k1=base,k2=clamp(base+1,0,96),k3=clamp(base+2,0,96);
 let w0=g*g*g/6,w1=(4-6*f*f+3*f*f*f)/6,w2=(4-6*g*g+3*g*g*g)/6,w3=f*f*f/6;
 let interp=a=>w0*a[k0]+w1*a[k1]+w2*a[k2]+w3*a[k3];
 along+=interp(s.offset)/Math.max(1,length);cross-=interp(s.lateral)/radius;let edgeNoise=(noise(xx,compareMode?yy%(230*Q):yy,7*Q,s.seed+89)-.5)*(.10+.35*p.roughness*(1-water));let shape=isFlat?Math.pow(Math.abs(along),4)+Math.pow(Math.abs(cross),6):along*along+cross*cross;if(isTransfer)shape+=.52*(noise(xx,yy,13*Q,s.seed+29)-.5);shape+=edgeNoise;if(b.imprint>0)shape+=b.imprint*((noise(xx,yy,11*Q,s.seed+370)-.5)*1.25+(noise(xx,yy,4*Q,s.seed+371)-.5)*.44);let fringe=actualWet*(1-p.absorb*.6)*(.11+.35*wet[i]);if(shape>1+fringe)continue;let envelope=clamp((1+fringe-shape)/(.19*(1-.70*b.edgeSharpness)+fringe));let pi=compareMode?(yy%(230*Q))*W+xx:i;let h=height[pi],po=pores[pi],localWet=clamp(wet[i]+p.moisture*(1-wet[i]));let effectiveWater=clamp(actualWet+localWet*.48);let micro=hash(xx,compareMode?yy%(230*Q):yy,p.seed+401);let contactHeight=.68*h+.32*micro;let relief=(contactHeight-.5)*p.roughness;let threshold=.56-.70*pr-.32*effectiveWater+.18*stiff+.11*velocity;let contact=smooth(clamp((.52+relief-threshold)/( .19+.20*(1-stiff))));contact=mix(1,contact,clamp(p.roughness*(1.12-.72*effectiveWater)));let dry=clamp((1-effectiveWater)*stiff*(.4+.6*p.roughness));let ridge=(contactHeight-.5)*(.7+.6*p.roughness)+.26*fiberStrength[pi]*p.fiberResistance;
 function laneContact(k){if(!(isFlat||isGraph))return 1;let track=s.bristles[k],streak=.50+.5*track,channel=smooth(clamp((track-.35)/.65));track=clamp(streak*mix(1,.08+.92*channel,b.flyWhite*(1-effectiveWater)));let gate=smooth(clamp((ridge+.68*pr-.22-.11*velocity+.11*s.pulse[k])/(.17+.15*(1-stiff))));return mix(track,1,effectiveWater*.82+pr*.13)*mix(1,gate,dry*.84)*clamp(1-strength*.60*s.locked[k]+1.2*strength*s.pulse[k],0,1.5);}if(isTransfer){let blot=noise(xx,compareMode?yy%(230*Q):yy,18*Q,s.seed+23)*.7+noise(xx,compareMode?yy%(230*Q):yy,4*Q,s.seed+46)*.3;contact*=smooth(clamp((blot-.25+.30*pr)*2.1))}
 let grain=clamp(1+b.granulation*(effectiveWater*(.5-h)*1.8+(1-effectiveWater)*(h-.5)*1.35+(po-.5)*.8),.25,1.8);let uptake=(.60+.56*p.absorb*(.45+.55*po))*(1-.18*localWet);if(b.imprint>0){let m=.60*noise(xx,yy,19*Q,s.seed+390)+.28*noise(xx,yy,6*Q,s.seed+391)+.12*noise(xx,yy,2.1*Q,s.seed+392);contact*=mix(1,smooth(clamp((m-.30)/.35)),b.imprint);}
 if(isTransfer&&b.plate>0){let a=noise(xx,yy,27*Q,s.seed+810),m=noise(xx,yy,9*Q,s.seed+811),f=noise(xx,yy,2.7*Q,s.seed+812);let reliefPlate=.54*a+.31*m+.15*f;let press=smooth(clamp((reliefPlate-.54+.17*pr)/.16));contact*=mix(1,press,b.plate);}let baseDeposit=flow*(isTransfer?1+2.6*b.plate:1)*b.concentration*(.85-.24*water)*contact*grain*uptake*envelope;
 function request(k,w){if(w<=0||retired[k])return;let deposited=baseDeposit*w*availability[k]*laneContact(k);if(deposited<=0)return;if(pass===0){usedBy[k]+=deposited;return}deposited*=scaleBy[k];if(deposited<=0)return;usedBy[k]+=deposited;let mobility=clamp((water-.12)/.76)*(1-.85*b.viscosity);if(compareMode)mobility=0;putPigment(i,deposited,color,op,mobility);mass[i]+=deposited;wet[i]=clamp(wet[i]+flow*actualWet*envelope*w*(.24+.55*po)*(1-.62*p.absorb));used+=deposited;}
 request(k0,w0);request(k1,w1);request(k2,w2);request(k3,w3);
 }
 }
 footprint(0,null);const scaleBy=usedBy.map((requested,k)=>requested>0?Math.min(1,reservoirs[k]/requested):0);usedBy.fill(0);footprint(1,scaleBy);
 for(let k=0;k<BUNDLES;k++){reservoirs[k]=Math.max(0,reservoirs[k]-usedBy[k]);if(reservoirs[k]<=Math.max(1e-8,tipInitial[k]*.012))retired[k]=1;}if(used>0&&water>.12&&!compareMode)touchBounds(x0,y0,x1,y1);syncCharge();tracePoint(s,used,step);s.dirty=s.dirty?[Math.min(s.dirty[0],x0),Math.min(s.dirty[1],y0),Math.max(s.dirty[2],x1),Math.max(s.dirty[3],y1)]:[x0,y0,x1,y1];
}
function moveStroke(s,x,y,pr,vel){let dx=x-s.rawX,dy=y-s.rawY;let d=Math.hypot(dx,dy);if(d<.1)return;s.points.push({x,y,pressure:pr,velocity:vel});let targetAngle=Math.atan2(dy,dx);if(s.first){s.angle=targetAngle;s.first=false}let oldP=s.lastPressure,rx=s.rawX,ry=s.rawY;let n=Math.max(1,Math.ceil(d/Math.max(1.5,Math.min(3,s.b.size*.065))));
 // Critically damped mass-spring update using a distance-based virtual time step.
 let tau=.6+7*s.b.inertia*(.45+.55*vel)*(1+.35*s.p.friction);let omega=1/tau;
 for(let k=1;k<=n;k++){let t=k/n,tx=mix(rx,x,t),ty=mix(ry,y,t),dt=d/n,e=Math.exp(-omega*dt),ox=s.x,oy=s.y;let ax=s.x-tx,bx=s.vx+omega*ax,ay=s.y-ty,by=s.vy+omega*ay;s.x=tx+(ax+bx*dt)*e;s.y=ty+(ay+by*dt)*e;s.vx=(s.vx-omega*bx*dt)*e;s.vy=(s.vy-omega*by*dt)*e;let ds=Math.hypot(s.x-ox,s.y-oy);if(ds<1e-5)continue;s.dist+=ds;let turn=Math.atan2(Math.sin(targetAngle-s.angle),Math.cos(targetAngle-s.angle));s.angle+=turn*(1-Math.exp(-ds/5));stamp(s,s.x,s.y,s.angle,mix(oldP,pr,t),vel,ds);}
 s.rawX=x;s.rawY=y;s.lastPressure=pr;
}

function evolveReference(steps=1){if(!bounds||compareMode)return;const sub=3,passes=steps*sub,dt=DT/sub;let [x0,y0,x1,y1]=bounds,pad=passes+2;x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(W,x1+pad);y1=Math.min(H,y1+pad);const w=x1-x0,h=y1-y0,n=w*h;
 const diff=+$('diffusion').value/100,edge=+$('edge').value/100,evap=+$('evap').value/100,ani=+$('anisotropy').value/100,settle=+$('settle').value/100,absorb=+$('absorb').value/100,adv=+$('advection').value/100,vort=+$('vortex').value/100,cap=+$('capillary').value/100,phase=activePaperSeed*.113;
 let water=new Float64Array(n),m=new Float64Array(n),mom=new Float64Array(n*5),nw=new Float64Array(n),nm=new Float64Array(n),no=new Float64Array(n*5),fixed=new Float64Array(n),fm=new Float64Array(n*4),rel=new Float32Array(n),por=new Float32Array(n),theta=new Float32Array(n),channel=new Float32Array(n),gx=new Float32Array(n),gy=new Float32Array(n),cx=new Float32Array(n),cy=new Float32Array(n),sx=new Float32Array(n),sy=new Float32Array(n),vx=new Float32Array(n),vy=new Float32Array(n),old=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=(y+y0)*W+x+x0,j=y*w+x;water[j]=wet[i];m[j]=mobile[i];old+=m[j];for(let c=0;c<5;c++)mom[j*5+c]=moments[i*5+c];rel[j]=height[i];por[j]=pores[i];theta[j]=fiberAngle[i];channel[j]=clamp(.65*fiberStrength[i]+.35*pores[i]);cx[j]=Math.cos(theta[j]);cy[j]=Math.sin(theta[j]);}
 function conduct(a,b,axis){let al=axis===0?.5*(cx[a]**2+cx[b]**2):.5*(cy[a]**2+cy[b]**2),ch=.5*(channel[a]+channel[b]);return (.32+.68*.5*(por[a]+por[b]))*(1-ani*.78+ani*1.25*al)*(1-.25*Math.abs(rel[a]-rel[b]))*mix(1,.18+1.65*ch*ch,cap);}
 // Precompute static conductance and directional capillary drift; use the same midpoint velocity as GLSL.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=y*w+x;if(x+1<w){gx[a]=conduct(a,a+1,0);let t=.5*(theta[a]+theta[a+1]),fx=Math.cos(t),fy=Math.sin(t);sx[a]=.32*cap*fx*Math.sin(((x+x0+.5)*fx+(y+y0)*fy)*.037+phase);}if(y+1<h){gy[a]=conduct(a,a+w,1);let t=.5*(theta[a]+theta[a+w]),fx=Math.cos(t),fy=Math.sin(t);sy[a]=.32*cap*fy*Math.sin(((x+x0)*fx+(y+y0+.5)*fy)*.037+phase);}}
 function face(a,b,g,speed){let wa=water[a],wb=water[b],ma=m[a],mb=m[b];if(wa+wb+ma+mb===0)return;let wf=diff*g*(wa-wb)*.22+.18*speed*(speed>0?wa:wb);wf=clamp(wf,-.21*Math.min(wb,Math.max(0,1-wa)),.21*Math.min(wa,Math.max(0,1-wb)));nw[a]-=wf;nw[b]+=wf;let am=ma>0?clamp(mom[a*5+4]/ma):0,bm=mb>0?clamp(mom[b*5+4]/mb):0;let transport=wf>=0?ma*am*wf/Math.max(wa,1e-5)*(1+edge*1.8*(1-wb)):mb*bm*wf/Math.max(wb,1e-5)*(1+edge*1.8*(1-wa));let dd=(ma-mb)*diff*g*.12*Math.min(1,Math.max(wa,wb)*3)*(ma>=mb?am:bm),mf=clamp(transport+dd,-.22*mb,.22*ma);if(!mf)return;nm[a]-=mf;nm[b]+=mf;let src=mf>0?a:b,r=mf/m[src];for(let c=0;c<5;c++){let q=mom[src*5+c]*r;no[a*5+c]-=q;no[b*5+c]+=q;}}
 for(let pass=0;pass<passes;pass++){nw.set(water);nm.set(m);no.set(mom);let t=(simTime+pass*dt)*.35;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=y*w+x,xx=x+x0,yy=y+y0;if(x+1<w&&(water[a]+water[a+1]+m[a]+m[a+1]>0)){let curl=.65*Math.cos(yy*.065+t+phase)*Math.sin((xx+.5)*.043-phase)+.35*Math.cos((xx+.5+yy)*.16-t);face(a,a+1,gx[a],adv*(vort*curl+sx[a]));}if(y+1<h&&(water[a]+water[a+w]+m[a]+m[a+w]>0)){let curl=-.43*Math.cos(xx*.043-phase)*Math.sin((yy+.5)*.065+t+phase)-.35*Math.cos((xx+yy+.5)*.16-t);face(a,a+w,gy[a],adv*(vort*curl+sy[a]));}}
 for(let a=0;a<n;a++){let wa=nw[a],ma=nm[a];if(wa<=0&&ma<=0)continue;wa=Math.max(0,wa-evap*(.035+.14*absorb*(.3+.7*por[a])+.045*(1-Math.min(wa,1)))*dt);if(wa<.0001)wa=0;nw[a]=wa;if(ma>0){let rate=evap*(.015+.25*absorb*(.25+.75*por[a])+.28*settle*(1-rel[a]))*(1-Math.min(wa,1))*(1+edge*(1-Math.min(wa,1))),f=wa===0||ma<1e-10?1:1-Math.exp(-rate*dt);fixed[a]+=ma*f;nm[a]*=1-f;for(let c=0;c<5;c++){if(c<4)fm[a*4+c]+=no[a*5+c]*f;no[a*5+c]*=1-f;}}}
 [water,nw]=[nw,water];[m,nm]=[nm,m];[mom,no]=[no,mom];}
 let nx0=W,ny0=H,nx1=0,ny1=0,total=0,totalFixed=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=(y+y0)*W+x+x0,a=y*w+x,f=fixed[a];mass[i]=Math.max(0,mass[i]-mobile[i])+m[a]+f;mobile[i]=m[a];total+=m[a];totalFixed+=f;wet[i]=water[a];for(let c=0;c<5;c++)moments[i*5+c]=mom[a*5+c];if(f>0)opticalDeposit(i,f,clamp(fm[a*4]/f),clamp(fm[a*4+1]/f),clamp(fm[a*4+2]/f),clamp(fm[a*4+3]/f));if(m[a]>0||wet[i]>0){nx0=Math.min(nx0,x+x0);ny0=Math.min(ny0,y+y0);nx1=Math.max(nx1,x+x0+1);ny1=Math.max(ny1,y+y0+1);}}
 mobileTotal+=total-old;bounds=nx1>nx0?[nx0,ny0,nx1,ny1]:null;simTick+=steps;simTime+=steps*DT;if(!bounds)mobileTotal=0;lastGPUDrift=total+totalFixed-old;render();temporalStats();$('gpuInfo').textContent='CPU Flow Field · Δ massa '+lastGPUDrift.toExponential(2)+' u.m.'+(gpuFailure?' · GPU non disponibile':'');
}


function evolveGhost(steps=1){
 if(!bounds||compareMode)return;
 const spread=+$('ghostSpread').value/100, drift=+$('ghostDrift').value/100, bands=+$('ghostBands').value/100, angle=+$('ghostAngle').value*Math.PI/180, ca=Math.cos(angle),sa=Math.sin(angle), evap=+$('evap').value/100, absorb=+$('absorb').value/100;
 const [bx0,by0,bx1,by1]=bounds, pad=Math.ceil(Q*steps*(8+3*drift))+2, x0=Math.max(0,bx0-pad), y0=Math.max(0,by0-pad), x1=Math.min(W,bx1+pad),y1=Math.min(H,by1+pad),w=x1-x0,h=y1-y0,n=w*h;
 // Packed water, mass, five pigment moments. No RGB framebuffer feedback.
 let a=new Float64Array(n*7), b=new Float64Array(n*7), old=0;
 let lx=bx0-x0,ly=by0-y0,hx=bx1-x0,hy=by1-y0;
 for(let y=ly;y<hy;y++)for(let x=lx;x<hx;x++){let i=(y+y0)*W+x+x0,j=(y*w+x)*7;a[j]=wet[i];a[j+1]=mobile[i];old+=mobile[i];for(let c=0;c<5;c++)a[j+2+c]=moments[i*5+c];}
 function tap(x,y,j,weight){if(weight<=0)return;x=clamp(x,0,w-1);y=clamp(y,0,h-1);let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  let k=(iy*w+ix)*7, kx=ix+1<w?k+7:k, ky=iy+1<h?k+w*7:k, kxy=iy+1<h?kx+w*7:kx;
  let f00=weight*(1-fx)*(1-fy),f10=weight*fx*(1-fy),f01=weight*(1-fx)*fy,f11=weight*fx*fy;
  for(let c=0;c<7;c++){let z=a[j+c];b[k+c]+=z*f00;b[kx+c]+=z*f10;b[ky+c]+=z*f01;b[kxy+c]+=z*f11;}}
 let fixedSum=0;
 for(let step=0;step<steps;step++){
  b.fill(0);let t=simTime+step*DT;
  for(let y=ly;y<hy;y++)for(let x=lx;x<hx;x++){
   let j=(y*w+x)*7,wa=a[j],m=a[j+1];if(wa<=0&&m<=0)continue;
   const yy=y+y0,xx=x+x0, i=yy*W+xx;
   // Broad smooth variation of the directional flow creates lobes, not random holes.
   let wave=.6*Math.sin(yy/Q*.045+xx/Q*.009-t*.13)+.4*Math.sin(yy/Q*.093-t*.21);
   let hydration=clamp(wa*5), mobility=m>0?clamp(a[j+6]/m):1, activity=m>0?hydration*mobility:hydration;
   let strength=spread*(.75+.25*pores[i])*activity;
   let radius=Q*(1.1+5.0*strength), lateral=radius*(.68+.12*bands);
   let dx=Q*ca*drift*activity*(.85+.85*bands*wave),dy=Q*sa*drift*activity*(.85+.85*bands*wave);
   let ax=x+dx,ay=y+dy, q=.18*strength;
   tap(ax,ay,j,1-4*q);tap(ax+ca*radius,ay+sa*radius,j,q);tap(ax-ca*radius,ay-sa*radius,j,q);tap(ax-sa*lateral,ay+ca*lateral,j,q);tap(ax+sa*lateral,ay-ca*lateral,j,q);
  }
  let ex=Math.max(0,lx-Math.ceil(10*Q)),ey=Math.max(0,ly-Math.ceil(10*Q)),fx=Math.min(w,hx+Math.ceil(10*Q)),fy=Math.min(h,hy+Math.ceil(10*Q));
  // Conservative nearest-neighbour mixing removes directional lattice artefacts.
  // Reflecting edges preserve the sum; smoothing applies to material only.
  for(let y=ey;y<fy;y++)for(let x=ex;x<fx;x++){let j=(y*w+x)*7,l=x>0?j-7:j,r=x+1<w?j+7:j,u=y>0?j-w*7:j,d=y+1<h?j+w*7:j;let q=.16*spread;for(let c=0;c<7;c++)a[j+c]=(1-4*q)*b[j+c]+q*(b[l+c]+b[r+c]+b[u+c]+b[d+c]);}
  [a,b]=[b,a];lx=w;ly=h;hx=0;hy=0;
  for(let y=ey;y<fy;y++)for(let x=ex;x<fx;x++){
   let j=(y*w+x)*7,wa=b[j],m=b[j+1];if(wa<=0&&m<=0)continue;let i=(y+y0)*W+x+x0;
   wa=Math.max(0,wa-evap*(.018+.065*absorb)*DT);b[j]=wa<1e-8?0:wa;
   if(m>0){let f=wa<=1e-8||m<1e-12?1:1-Math.exp(-evap*(.012+.085*absorb)*(1-.65*clamp(wa))*DT), q=m*f;
    if(q>0){opticalDeposit(i,q,clamp(b[j+2]/m),clamp(b[j+3]/m),clamp(b[j+4]/m),clamp(b[j+5]/m));mass[i]+=q;fixedSum+=q;b[j+1]-=q;for(let c=2;c<7;c++)b[j+c]*=1-f;}}
   if(b[j]>0||b[j+1]>0){lx=Math.min(lx,x);ly=Math.min(ly,y);hx=Math.max(hx,x+1);hy=Math.max(hy,y+1);}
  }
  [a,b]=[b,a];if(hx<=lx)break;
 }
 let total=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=(y+y0)*W+x+x0,j=(y*w+x)*7;mass[i]=Math.max(0,mass[i]-mobile[i])+a[j+1];mobile[i]=a[j+1];total+=a[j+1];wet[i]=a[j];for(let c=0;c<5;c++)moments[i*5+c]=a[j+2+c];}
 mobileTotal+=total-old;bounds=hx>lx?[lx+x0,ly+y0,hx+x0,hy+y0]:null;if(!bounds)mobileTotal=0;simTick+=steps;simTime+=steps*DT;lastGPUDrift=total+fixedSum-old;render();temporalStats();$('gpuInfo').textContent='CPU Ghost Bleed · Δ massa '+lastGPUDrift.toExponential(2)+' u.m.';
}

function waterStamp(x,y,r,amount){x*=Q;y*=Q;r*=Q;let x0=Math.max(0,Math.floor(x-r)),y0=Math.max(0,Math.floor(y-r)),x1=Math.min(W,Math.ceil(x+r+1)),y1=Math.min(H,Math.ceil(y+r+1));for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){let i=yy*W+xx,q=Math.hypot(xx-x,yy-y)/r;if(q<1)wet[i]=clamp(wet[i]+amount*Math.pow(1-q*q,1.3)*(.5+.5*pores[i]));}touchBounds(x0,y0,x1,y1);render([x0,y0,x1,y1]);}
// Each temporal step reads the same immutable global state; writes are staged, then committed.
// A halo wider than the stencil's maximum reach makes the cropped core independent of artificial borders.
function flushAll(){for(const [k,v] of cache)flush(k,v);cache.clear()}
function copyRegion(x0,y0,x1,y1){let w=x1-x0,a=new Float64Array(w*(y1-y0)*F);for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let k=tileKey(x,y),v=getTile(k),j=((y-y0)*w+x-x0)*F;if(v){let off=indexTile(x,y);for(let c=0;c<F;c++)a[j+c]=v.a[off+c]}else {a[j]=a[j+1]=a[j+2]=1;a[j+14]=a[j+15]=a[j+16]=1;}}return {x0,y0,x1,y1,w,a}}
function stepTiles(backend){if(!bounds)return;let oldBounds=bounds.slice(),time=simTime,tick=simTick,halo=backend==='living'?livingPad()+4:backend==='ghost'?Math.ceil(Q*15)+8:8,pad=backend==='living'?livingPad():backend==='ghost'?Math.ceil(Q*11)+2:5;
let region=[Math.max(0,oldBounds[0]-halo),Math.max(0,oldBounds[1]-halo),Math.min(W,oldBounds[2]+halo),Math.min(H,oldBounds[3]+halo)];flushAll();let next=path.join(tmp,'next');fs.mkdirSync(next,{recursive:true});let changed=[],nb=null;
for(let ty=Math.floor(region[1]/T);ty<Math.ceil(region[3]/T);ty++)for(let tx=Math.floor(region[0]/T);tx<Math.ceil(region[2]/T);tx++){
 let x0=tx*T,y0=ty*T,x1=Math.min(W,x0+T),y1=Math.min(H,y0+T),k=ty*TX+tx;
 let b=[Math.max(0,x0-halo),Math.max(0,y0-halo),Math.min(W,x1+halo),Math.min(H,y1+halo)];
 let o=copyRegion(Math.max(0,b[0]-pad),Math.max(0,b[1]-pad),Math.min(W,b[2]+pad),Math.min(H,b[3]+pad));
 // Skip tiles with no mobile pigment or water in their halo.
 let active=false;for(let j=0;j<o.a.length;j+=F)if(o.a[j+6]>0||o.a[j+8]>0){active=true;break}if(!active)continue;
 overlay=o;bounds=b;simTime=time;simTick=tick;mobileTotal=0;
 if(backend==='living')livingStep(settings.selective!==false);else if(backend==='ghost')evolveGhost(1);else evolveReference(1);
 let result=blank();for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let j=((y-o.y0)*o.w+x-o.x0)*F,l=indexTile(x,y);for(let c=0;c<F;c++)result[l+c]=o.a[j+c];if(result[l+6]>0||result[l+8]>0)nb=nb?[Math.min(nb[0],x),Math.min(nb[1],y),Math.max(nb[2],x+1),Math.max(nb[3],y+1)]:[x,y,x+1,y+1]}
 overlay=null;fs.writeFileSync(file(next,k),Buffer.from(result.buffer));changed.push(k);
}
 cache.clear();for(const k of changed){fs.renameSync(file(next,k),file(dataDir,k));existing.add(k)}bounds=nb;simTime=time+DT;simTick=tick+1;
}
function dry(){flushAll();for(const k of existing){let v=getTile(k);for(let y=0;y<T&&Math.floor(k/TX)*T+y<H;y++)for(let x=0;x<T&&k%TX*T+x<W;x++){let j=(y*T+x)*F,m=v.a[j+8];if(m>0){let i=(Math.floor(k/TX)*T+y)*W+k%TX*T+x;fixPigment(i,m)}v.a[j+6]=0;v.dirty=true}}bounds=null}
let hasGround=false;function groundMassAt(i){if(!hasGround)return 0;let [x,y]=xy(i);return readCell(x,y,20);}function lockGround(){if(hasGround)throw Error('Fondo già fissato');dry();flushAll();for(const k of existing){let v=getTile(k);for(let j=0;j<v.a.length;j+=F){for(let c=0;c<3;c++){v.a[j+14+c]=v.a[j+c];v.a[j+17+c]=v.a[j+3+c];v.a[j+c]=1;v.a[j+3+c]=0;}v.a[j+20]=v.a[j+7];}v.dirty=true;}hasGround=true;}function totalMass(){flushAll();let m=0;for(const k of existing){let v=getTile(k);for(let j=7;j<v.a.length;j+=F)m+=v.a[j]}return m}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function chunk(fd,type,data){let t=Buffer.from(type),b=Buffer.alloc(8);b.writeUInt32BE(data.length);t.copy(b,4);let crc=0xffffffff;for(let v of t)crc=crcTable[(crc^v)&255]^(crc>>>8);for(let v of data)crc=crcTable[(crc^v)&255]^(crc>>>8);let z=Buffer.alloc(4);z.writeUInt32BE((crc^0xffffffff)>>>0);fs.writeSync(fd,b);fs.writeSync(fd,data);fs.writeSync(fd,z)}
async function png(){let fd=fs.openSync(args[1],'w');try{fs.writeSync(fd,Buffer.from([137,80,78,71,13,10,26,10]));let ih=Buffer.alloc(13);ih.writeUInt32BE(W);ih.writeUInt32BE(H,4);ih[8]=8;ih[9]=2;chunk(fd,'IHDR',ih);let phys=Buffer.alloc(9);phys.writeUInt32BE(Math.round(dpi/.0254));phys.writeUInt32BE(Math.round(dpi/.0254),4);phys[8]=1;chunk(fd,'pHYs',phys);chunk(fd,'sRGB',Buffer.from([0]));let def=zlib.createDeflate({level:6});def.on('data',v=>chunk(fd,'IDAT',v));
 for(let ty=0;ty<TY;ty++){let h=Math.min(T,H-ty*T),band=Buffer.alloc((W*3+1)*h);for(let tx=0;tx<TX;tx++){let k=ty*TX+tx,v=getTile(k),terrain=getTerrain(k),w=Math.min(T,W-tx*T);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let i=y*T+x,j=i*F,m=v?.a[j+8]||0,op=m>0?clamp(v.a[j+12]/m):0,a=1-Math.exp(-m*op*10),relief=(terrain[i*4]-.5)*paperConfig.roughness/100*.095;for(let c=0;c<3;c++){let under=(base[c]+relief)*(v?.a[j+14+c]??1)+(v?.a[j+17+c]??0);let value=under*(v?.a[j+c]??1)+(v?.a[j+3+c]??0);if(m>0){let col=clamp(v.a[j+9+c]/m),t=Math.exp(-m*(1-op)*(-Math.log(Math.max(.008,col)))*2.1)*(1-a);value=value*t+col*a;value*=1-.06*v.a[j+6]*(1-Math.exp(-m*5))}band[y*(W*3+1)+1+(tx*T+x)*3+c]=lut[Math.round(clamp(value)*4096)]}}}if(!def.write(band))await once(def,'drain');console.log(`PNG fascia ${ty+1}/${TY}`)}def.end();await once(def,'end');chunk(fd,'IEND',Buffer.alloc(0))}finally{fs.closeSync(fd)}}
let strokes=0,deposited=0,removed=0,redistributed=0,drift=0;
try{for(const e of project.events){switch(e.type){case 'paper':setPaper(e.paper,true);break;case 'reload':recharge(e.value,e.seed,e.variance,e.brush);break;case 'livingStart':livingEnabled=true;break;case 'stroke':{setPaper(e.paper);let [a,...rest]=e.points;let s=startStroke(e.brush,e.paper,e.seed,a.x,a.y,a.pressure);for(let i=0;i<rest.length;i++){let q=rest[i];moveStroke(s,q.x,q.y,q.pressure,q.velocity??e.brush.speed/100);for(const ev of (e.temporalEvents||[]).filter(v=>v.afterPoint===i+1)){settings={backend:"living",selective:ev.selective};simTime=ev.time;for(let t=0;t<ev.steps&&bounds;t++)stepTiles("living");}}if(s.first)stamp(s,s.x,s.y,0,s.lastPressure,s.b.speed,Math.max(2,s.b.size*.14));deposited+=s.used;removed+=s.removed||0;redistributed+=s.moved||0;console.log(`Gesto ${++strokes}: ${s.used.toFixed(3)} u.m.`);break}case 'water':waterStamp(e.x,e.y,e.r,e.amount);break;case 'evolve':{settings=e.temporal;setPaper(e.paper);simTime=e.time;let before=totalMass();for(let i=0;i<e.steps&&bounds;i++){stepTiles(settings.backend);if(i%12===11)console.log(`Evoluzione ${i+1}/${e.steps}`)}let after=totalMass();drift=Math.max(drift,Math.abs(after-before));break}case 'dry':dry();break;case 'ground':lockGround();break;default:throw Error(`Evento sconosciuto: ${e.type}`)}}
setPaper(project.finalPaper||paperConfig);let actual=totalMass();await png();let stats={width:W,height:H,tile:T,cache:CACHE,strokes,deposited,removed,redistributed,mass:actual,massError:actual-deposited+removed,maxTemporalDrift:drift,tiles:existing.size,peakRSSMiB:process.resourceUsage().maxRSS/1024,output:args[1]};fs.writeFileSync(args[1]+'.json',JSON.stringify(stats,null,2));console.log(stats)}finally{fs.rmSync(tmp,{recursive:true,force:true})}
