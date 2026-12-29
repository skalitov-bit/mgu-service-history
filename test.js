'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert');
const base='./dist/tobook/source/javascript/';
const {Link,parse,now}=require(base+'bmw'),R=require(base+'record'),{View,draw,draft}=require(base+'screen');
const {Canvas}=require(base+'kit/canvas');
const x=Object.assign(draft(),{day:'20240305',km:120000,shop:'A007',entries:[[1,1,0,0],[3,1,0,0]]});
const old=Object.assign({},x,{km:109000,day:'20230408',type:1,shop:'00415',entries:[[1,1,50,9]]});
const clone=o=>JSON.parse(JSON.stringify(o));
const buf=R.encode(x,[old]);
assert.strictEqual(buf.toString('hex'),'050307e8000001d4c00041303037000000010201010000000000000301000000000000');
for(const bad of [{day:'20230229'},{day:'20390101'},{shop:'12345678'},{type:1},{shop:'- -'},{km:1000},{km:1.5},{entries:[]},{entries:[[1,1,0,0],[1,1,0,0]]},{entries:[[3,3,0,0]]}])assert.throws(()=>R.encode(Object.assign({},x,bad),[old]));
assert.throws(()=>R.encode(x,[x]));assert(R.added([old],[x,old],x));assert(!R.added([old],[x,x],x));
function raw(list){
 return {statusOperation:'E_OK',numberOfDataSets:list.length,dataSets:list.map(v=>({
  dateOfService:{yearOfService:+v.day.slice(0,4),monthOfService:+v.day.slice(4,6),dayOfService:+v.day.slice(6)},
  mileage:v.km,correctionNumber:v.cor,dealerInfo:{whichDealer:v.type,dealerNumber:v.shop},serviceStatus:v.state,
  numberOfServiceEntries:v.entries.length,serviceEntries:v.entries.map(e=>({serviceText:e[0],serviceStatusPos:e[1],remainingDistance:e[2],remainingTime:e[3]}))
 }))};
}
assert.deepStrictEqual(R.decode(raw([old,x])),[old,x]);
for(const h of [{statusOperation:3},{statusOperation:1},{numberOfDataSets:1},{dataSets:null}])assert.throws(()=>R.decode(Object.assign(raw([]),h)));
assert.deepStrictEqual(R.decode({statusOperation:'E_FILE_IS_EMPTY',numberOfDataSets:0,dataSets:[]}),[]);
function frame(h){
 const b=Buffer.from('f0f271000000630000'+h,'hex');b.writeUInt16BE(b.length-9,7);
 return {udsResponse:b,errorCode:0,udsResponseLength:b.length};
}
assert.strictEqual(parse(frame('7101a08100'),true),'OK');assert(!parse(frame('7101a08100'),false));
assert(!parse(frame('7f3178'),true));assert(parse(frame('7f3131'),true).includes('NRC'));
assert(!parse(frame('7101a08000'),true));assert(!parse(frame('7101a0810000'),true));
assert(!parse(frame('62f150ffffff'),false));
const wrong=frame('7101a08100');wrong.udsResponse[6]=0x40;assert(!parse(wrong,true));
function screenshot(v,n){
 const g=new Canvas(1600,520);draw(g,v);fs.writeFileSync(n+'.png',g.png());
}
let ctr=0;
function rig(){
 const dir=fs.mkdtempSync(path.resolve('test-data-')),calls=[],sub={};
 const car={list:[old],speed:0,reply:'7101a08100',apply:true,free:0,dir,calls,sub};
 const ctx={dataDir:dir,signals:{watch:async(iface,inst,handlers)=>{
  Object.assign(sub,handlers);
  return {available:true,shutdown:()=>{},refresh:()=>{},proxy:{isAvailable:()=>true,callMethod:async(m,p)=>{
   if(m==='readServiceHistory')return raw(car.list);
   assert.strictEqual(m,'sendTasuRequest');assert.strictEqual(p.targetAddress,99);calls.push(p);
   if(p.serviceID===34){assert.strictEqual(p.udsData.toString('hex'),'f150');sub.sendTasuResponse(frame('62f150123456'));}
   else{
    assert.strictEqual(p.serviceID,49);assert.strictEqual(p.subroutineID,1);
    assert.strictEqual(p.udsData.toString('hex'),'a081'+buf.toString('hex'));
    assert(fs.existsSync(path.join(dir,'pending.json')));
    if(car.apply)car.list.unshift(x);
    sub.sendTasuResponse(frame(car.reply));
   }
   return {TasuErrorEnum:0};
  }}};
 }}};
 const link=car.link=new Link(ctx,()=>true);car.v=new View(link);
 car.ready=()=>{sub.statusCarSpeed2({speedVehicleCentreOfGravity:0});link.samples=5;link.zero=now()-2500;sub.tasuModeStatus('NO_RESTRICTION');};
 return car;
}
async function run(){
 const c=rig(),v=c.v,l=c.link;
 await l.open();await v.read();assert.deepStrictEqual(v.list,[old]);
 await assert.rejects(l.prepare(x,v.list));assert.strictEqual(c.calls.length,0);
 c.ready();screenshot(v,'home');v.press('NEXT');v.press('NEXT');v.press('PICK');assert.strictEqual(v.mode,'edit');
 v.press('NEXT');v.press('PICK');v.press('NEXT');for(let i=0;i<8;i++)v.press('PICK');
 assert.strictEqual(v.x.km,1000000);assert.strictEqual(v.pick,2);
 v.x=clone(x);v.page('jobs',1);v.press('PICK');assert.strictEqual(v.x.state,2);screenshot(v,'jobs');
 v.press('PICK');v.press('PICK');assert.strictEqual(v.x.entries.length,1);
 v.x=clone(x);v.page('edit',4);screenshot(v,'editor');
 await v.press('PICK');assert.strictEqual(v.mode,'confirm');screenshot(v,'confirm');
 assert.strictEqual(c.calls.length,1);v.press('BACK');await assert.rejects(l.send(x));assert.strictEqual(c.calls.length,1);
 c.ready();await l.prepare(x,v.list);c.list=[Object.assign({},old,{km:109001})];
 await assert.rejects(l.send(x));c.list=[old];
 c.ready();await l.prepare(x,v.list);c.sub.statusCarSpeed2({speedVehicleCentreOfGravity:1});
 await assert.rejects(l.send(x));
 c.ready();await l.prepare(x,v.list);await assert.rejects(l.send(Object.assign({},x,{shop:'XXX'})));
 c.ready();v.page('edit',4);await v.press('PICK');v.press('PREV');assert.strictEqual(v.pick,0);
 for(let i=0;i<3;i++)v.press('NEXT');
 await v.press('PICK');assert.strictEqual(c.calls.filter(p=>p.serviceID===49).length,0);
 v.focusSince=now()-2000;
 await Promise.all([v.press('PICK'),v.press('PICK')]);
 assert.strictEqual(v.mode,'done',v.note);assert.strictEqual(c.calls.filter(p=>p.serviceID===49).length,1);
 assert(!fs.existsSync(l.lock));assert(fs.readdirSync(c.dir).some(s=>s.startsWith('before-')));
 screenshot(v,'verified');l.close();
 const fail=rig();await fail.link.open();fail.ready();fail.apply=false;fail.reply='7f3131';
 await fail.link.probe();assert.deepStrictEqual(fail.calls.map(p=>p.serviceID),[34]);assert(!fail.link.armed);
 await fail.link.prepare(x,[old]);await assert.rejects(fail.link.send(x),/NRC 31/);
 assert(fs.existsSync(fail.link.lock));fail.link.close();
 const reopened=new Link(fail.link.ctx,()=>true);await reopened.open();
 assert(!reopened.resolveLock([old]));assert(fs.existsSync(reopened.lock));
 assert(reopened.resolveLock([old,x]));assert(!fs.existsSync(reopened.lock));reopened.close();
 console.log('PASS format, guard, before/after, UI, rejected request, pending restart and duplicate prevention');
}
run().catch(e=>{console.error(e);process.exit(1);});
