'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert');
const {headUnit}=require('./kit/tools/hu-stub');
let frames=0,reads=0;
const hu=headUnit(path.resolve('dist/tobook'),{
 live:true,dataDir:fs.mkdtempSync(path.resolve('stub-')),image:async(n,cv)=>{
  assert.strictEqual(n,'VIEW');frames++;fs.writeFileSync('stub.png',cv.png());
 }
});
hu.ctx.signals.watch=async(iface,inst,handlers)=>({
 available:true,shutdown:async()=>{},refresh:()=>{},
 proxy:{isAvailable:()=>true,callMethod:async(name)=>{
  assert.strictEqual(name,'readServiceHistory');reads++;
  return {statusOperation:0,dataSets:[],numberOfDataSets:0};
 }}
});
hu.start();
const click=n=>hu.ctx.ui.comp(n).emit('action',{});
setTimeout(()=>click('PICK'),450);
setTimeout(()=>click('NEXT'),800);
setTimeout(()=>click('NEXT'),1100);
setTimeout(()=>click('PICK'),1450);
setTimeout(()=>{assert.strictEqual(reads,1);assert(frames>=4,'frames '+frames);
 console.log('PASS loaded packaged app and opened editor on RHMI stub, frames',frames);process.exit(0);},2000);
