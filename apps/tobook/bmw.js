'use strict';
const fs=require('fs'),path=require('path'),R=require('./record'),ensure=R.ensure;
const H='com.harman.infotainment.systemfunctions.servicehistory.ServiceHistory';
const A='com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu';
const V='de.bmw.infotainment.vehicle.Vehicle2';
const now=()=>Math.floor(process.uptime()*1000);
const delay=n=>new Promise(r=>setTimeout(r,n));
function limit(p,n){
 return new Promise((ok,no)=>{
  const t=setTimeout(()=>no(Error('Время ожидания истекло')),n);
  Promise.resolve(p).then(v=>{clearTimeout(t);ok(v);},e=>{clearTimeout(t);no(e);});
 });
}
function store(file,v){
 const tmp=file+'.tmp',s=JSON.stringify(v);
 const f=fs.openSync(tmp,'w',0o600);
 try{fs.writeFileSync(f,s,'utf8');fs.fsyncSync(f);}finally{fs.closeSync(f);}
 fs.renameSync(tmp,file);
 ensure(fs.readFileSync(file,'utf8')===s,'Проверка файла не прошла');
}
const good=c=>c===0||c==='NO_ERROR';
const pending=c=>c===1||c==='REQUEST_PENDING';
function parse(event,write){
 const e=event&&event.sendTasuResponse||event;
 if(!e||pending(e.errorCode))return;
 if(e.errorCode!==undefined&&!good(e.errorCode))return 'Ошибка TASU '+String(e.errorCode).slice(0,32);
 const b=e.udsResponse&&e.udsResponse.data||e.udsResponse;
 if(!b||(!Buffer.isBuffer(b)&&!Array.isArray(b)&&!(b instanceof Uint8Array))||b.length<12||b.length>256)return;
 if(Array.from(b).some(n=>!Number.isInteger(n)||n<0||n>255))return;
 if(b[1]!==242||b[2]!==0x71||b[6]!==0x63||(b[7]*256+b[8])!==b.length-9)return;
 if(e.udsResponseLength!==undefined&&![b.length,b.length-9].includes(e.udsResponseLength))return;
 const u=Buffer.from(b).slice(9);
 if(u[0]===127&&u[1]===(write?49:34)&&u.length===3)return u[2]===120?undefined:'Отказ BMW · NRC '+R.pad(u[2].toString(16),2).toUpperCase();
 if(!write&&u.length===6&&u.readUIntBE(0,3)===0x62f150&&![0,0xffffff].includes(u.readUIntBE(3,3)))return 'OK';
 if(write&&u.length===5&&u.readUInt32BE(0)===0x7101a081)return u[4]===0?'OK':'Ответ BMW · код '+u[4];
}
class Link{
 constructor(ctx,focus){
  this.ctx=ctx;this.focus=focus;this.closed=false;this.h={};this.lock=path.join(ctx.dataDir,'pending.json');
  this.tx=false;this.free=false;this.samples=0;this.ticket=0;this.feedback='';this.bad=false;
 }
 async open(){
  const attach=async(k,iface,inst,handlers)=>{
   const reset=()=>{if(k==='v')this.samples=0;if(k==='a')this.free=false;};
   const h=await this.ctx.signals.watch(iface,inst,handlers,this.ctx.log,{active:()=>!this.closed,
    availability:on=>{if(!on)reset();},readError:reset,failure:f=>{if(f==='sendTasuResponse')this.bad=true;reset();}});
   if(this.closed)return h.shutdown();
   this.h[k]=h;
  };
  await Promise.all([attach('h',H,'SystemFunctionsServiceHistoryInst1',{}),
   attach('v',V,'1',{statusCarSpeed2:value=>{
    const v=value&&value.statusCarSpeed2||value,t=now();
    if(!v||v.speedVehicleCentreOfGravity!==0){this.samples=0;return;}
    if(!this.samples||t-this.last>1450){this.zero=t;this.samples=0;}
    this.samples++;this.last=t;
   }}),attach('a',A,'SystemFunctionsInternalTasuInst1',{
    tasuModeStatus:v=>{v=v&&v.tasuModeStatus!==undefined?v.tasuModeStatus:v;this.free=v===0||v==='NO_RESTRICTION';this.modeAt=now();},
    sendTasuResponse:v=>{if(this.reply)this.reply(v);}
   })]);
  if(!this.closed)this.timer=setInterval(()=>{['v','a'].forEach(k=>{const s=this.h[k];if(s&&s.refresh)try{s.refresh();}catch(e){if(k==='v')this.samples=0;else this.free=false;}});},500);
 }
 close(){this.closed=true;clearInterval(this.timer);this.cancel();Object.keys(this.h).forEach(k=>this.h[k].shutdown());}
 cancel(){this.ticket++;this.armed=null;}
 online(k){let h=this.h[k];return !!(h&&!h.error&&h.proxy&&(h.proxy.isAvailable?h.proxy.isAvailable():h.available));}
 stopped(){return this.online('v')&&this.samples>=3&&now()-this.zero>=2000&&now()-this.last<1450;}
 guard(probe){
  ensure(!this.closed&&this.focus(),'Откройте приложение');
  ensure(this.stopped(),'Нужна скорость 0 в течение 2 секунд');
  ensure(this.online('a')&&this.free&&!this.bad&&now()-this.modeAt<2400,'Диагностика TASU недоступна');
  if(!probe)ensure(!this.tx&&!fs.existsSync(this.lock),'Проверьте прошлую попытку в истории');
 }
 async read(){
  ensure(!this.closed&&this.online('h'),'Нет связи с историей BMW · '+(this.h.h&&this.h.h.error||'OFFLINE'));
  let r;
  try{r=await limit(this.h.h.proxy.callMethod('readServiceHistory',{},4000),5200);}
  catch(e){throw Error('BMW не ответила на чтение');}
  const list=R.decode(r);
  return {list,raw:r};
 }
 async request(record){
  const write=!!record;
  // Fixed identification or one independent workshop visit. No erasure or reset.
  const data=write?Buffer.concat([Buffer.from([0xa0,0x81]),record]):Buffer.from([0xf1,0x50]);
  const args={sourceAddress:242,targetAddress:99,serviceID:write?49:34,subroutineID:write?1:0,
   udsDataLength:data.length,udsData:data,deadlockTime:0};
  const reply=new Promise(resolve=>{this.reply=e=>{const v=parse(e,write);if(v)resolve(v);};});
  try{
   const r=await limit(this.h.a.proxy.callMethod('sendTasuRequest',args,2500),3500);
   const c=r&&r.TasuErrorEnum!==undefined?r.TasuErrorEnum:r;
   ensure(good(c)||pending(c),'TASU · '+String(c).slice(0,40));
   const answer=await limit(reply,5000);
   ensure(answer==='OK',answer);
   return answer;
  }finally{this.reply=null;}
 }
 async probe(){
  this.cancel();const token=this.ticket;
  this.guard(true);
  const b=await this.read();this.guard(true);
  ensure(token===this.ticket,'Проверка отменена');
  await this.request(null);
  this.guard(true);ensure(token===this.ticket,'Проверка отменена');
  return b.list;
 }
 async prepare(x,shown){
  this.cancel();const token=this.ticket;
  R.validate(x,shown);this.guard();
  const b=await this.read();this.guard();
  ensure(token===this.ticket&&R.fingerprint(shown)===R.fingerprint(b.list),'Обновите историю BMW');
  await this.request(null);this.guard();
  ensure(token===this.ticket,'Проверка отменена');
  this.armed={token,until:now()+45000,record:JSON.stringify(x),before:R.fingerprint(b.list)};
 }
 async send(x){
  const a=this.armed;this.armed=null;
  const check=()=>{
   this.guard();
   ensure(a&&a.token===this.ticket&&now()<a.until&&a.record===JSON.stringify(x),'Повторите проверку');
  };
  check();const b=await this.read();check();
  ensure(R.fingerprint(b.list)===a.before,'История изменилась');
  const bytes=R.encode(x,b.list),at=Date.now();
  const report={at,before:b.list,visit:x,source:b.raw};
  const file=path.join(this.ctx.dataDir,'before-'+at+'.json');
  try{store(file,report);}catch(e){throw Error('Не удалось сохранить копию');}
  check();
  // Exclusive file survives a restart and prevents blind retries after an ambiguous response.
  let f;
  try{
   f=fs.openSync(this.lock,'wx',0o600);
   fs.writeFileSync(f,JSON.stringify({at}));fs.fsyncSync(f);
  }catch(e){throw Error('Запись заблокирована · проверьте историю');}
  finally{if(f!==undefined)fs.closeSync(f);}
  this.tx=true;
  let reply='OK';
  try{await this.request(bytes);}catch(e){reply=e.message||'Нет ответа';}
  this.feedback=reply;
  for(const ms of [500,1400,3000]){
   await delay(ms);if(this.closed)break;
   try{
    const r=await this.read();
    if(R.added(b.list,r.list,x)){this.resolveLock(r.list);return r.list;}
   }catch(e){/* an absent or partial read is never a success */}
  }
  throw Error('Запись не подтверждена · '+(reply==='OK'?'проверьте меню BMW':reply));
 }
 resolveLock(list){
  if(!fs.existsSync(this.lock))return false;
  try{
   const at=JSON.parse(fs.readFileSync(this.lock,'utf8')).at;
   if(!Number.isSafeInteger(at))return false;
   const b=JSON.parse(fs.readFileSync(path.join(this.ctx.dataDir,'before-'+at+'.json'),'utf8'));
   if(b.at!==at||!R.added(b.before,list,b.visit))return false;
   fs.unlinkSync(this.lock);return true;
  }catch(e){return false;}
 }
}
module.exports={Link,parse,now};
