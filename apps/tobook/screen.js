'use strict';
const fs=require('fs'),R=require('./record'),BMW=require('./bmw');
const white='#f3f8ff',muted='#a3b8cd',mint='#55e5c1',amber='#ffbf73',blue='#69bfff';
function draft(){return {day:R.today(),km:0,shop:'',type:0,cor:0,state:1,entries:[]};}
function metric(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' км';}
const row=(label,value,act)=>({label,value,act});
const label=s=>R.jobs[s]||'Код работы '+s;
class View{
 constructor(link){
  this.link=link;this.x=draft();this.note='';this.pick=0;this.mode='home';this.list=null;this.item=null;this.dirty=true;
 }
 page(mode,pick){
  this.pick=pick||0;this.mode=mode;this.note='';this.dirty=true;
  if(mode!=='confirm')this.link.cancel();
 }
 async task(title,fn){
  if(this.busy)return;
  this.busy=title;this.note='';this.dirty=true;
  try{await fn();}catch(e){this.note=String(e.message||'Ошибка связи').slice(0,100);}
  this.busy='';this.dirty=true;
 }
 async read(){
  await this.task('Читаю историю BMW',async()=>{
   const r=await this.link.read();this.list=r.list;
   this.page('home');
   this.note=this.link.resolveLock(this.list)?'Добавление подтверждено чтением BMW':fs.existsSync(this.link.lock)?'Прошлая запись не подтверждена. Проверьте BMW.':'История получена из BMW';
  });
 }
 number(k){
  this.field=k;this.pos=0;
  this.chars=k==='shop'?'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ- ':'0123456789';
  this.edit=k==='day'?this.x.day:k==='km'?R.pad(this.x.km,7):(this.x.shop+'       ').slice(0,7);
  this.page('digits');
 }
 finish(){
  const k=this.field,v=this.edit.trim();
  if(k==='day'&&(!R.validDay(v)||v>R.today()||v<'19900101'))return this.note='Проверьте дату';
  if(k==='km'&&!+v)return this.note='Укажите пробег';
  if(k==='shop'&&(!/^[A-Z0-9-]+$/.test(v)||!/[A-Z0-9]/.test(v)))return this.note='Введите от 1 до 7 знаков без пробелов внутри';
  this.x[k]=k==='km'?+v:v;
  this.page('edit',['day','km','shop'].indexOf(k)+1);
 }
 jobs(id){
  const x=this.x,e=x.entries.find(v=>v[0]===id);
  if(!e)x.entries.push([id,1,0,0]);else if(++e[1]>3)x.entries.splice(x.entries.indexOf(e),1);
  x.state=Math.max.apply(null,[1].concat(x.entries.map(v=>v[1])));
 }
 rows(){
  const x=this.x,l=this.list,nav=(m,p)=>()=>this.page(m,p);
  switch(this.mode){
   case 'home':return [
    row('Прочитать из BMW',l?'Обновить':'Подключиться',()=>this.read()),
    row('Штатная история',l?String(l.length):'Нет данных',()=>{if(l&&l.length)this.page('history');else this.note=l?'История пуста':'Сначала прочитайте историю';}),
    row('Новое ТО',x.km?metric(x.km):'Заполнить',()=>{if(l)this.page('edit');else this.note='Сначала прочитайте историю';}),
    row('Проверить связь с MGU','Без записи',()=>this.task('Чтение истории и проверка связи',async()=>{
     this.list=await this.link.probe();this.note='MGU ответил. Право записи не проверялось.';
    }))];
   case 'history':return l.map((v,i)=>row(R.date(v.day),metric(v.km),()=>{this.item=v;this.index=i;this.page('detail');}));
   case 'detail':return [row('К списку',this.item.shop||'Без кода',nav('history',this.index))].concat(this.item.entries.map(v=>row(label(v[0]),R.status[v[1]],nav('history',this.index))));
   case 'edit':return [
    row('Дата ТО',R.date(x.day),()=>this.number('day')),row('Пробег',x.km?metric(x.km):'Указать',()=>this.number('km')),
    row('Код мастерской',x.shop||'Указать',()=>this.number('shop')),row('Работы',String(x.entries.length),nav('jobs')),
    row('Проверить перед записью','BMW',()=>this.task('Проверка данных и связи с MGU',async()=>{await this.link.prepare(x,l);this.page('confirm');}))];
   case 'jobs':return [row('Готово',x.entries.length+' выбрано',nav('edit',4))].concat(Object.keys(R.jobs).map(n=>{
    const v=x.entries.find(e=>e[0]===+n);
    return row(label(n),v?R.status[v[1]]:'—',()=>this.jobs(+n));
   }));
   case 'confirm':return [row('Вернуться к правке','Отмена',nav('edit',4))].concat(
    x.entries.map(e=>row(label(e[0]),R.status[e[1]],()=>{this.note='Проверьте статус. Для перехода нажмите «Ниже».';})),
    [row('Записать в BMW','Одно ТО',()=>this.task('Запись и сверка истории BMW',async()=>{
     try{this.list=await this.link.send(x);this.item=x;this.x=draft();this.page('done');}
     catch(e){this.page(this.link.tx?'unknown':'edit');throw e;}
    }))]);
   case 'unknown':case 'done':return [row('Перечитать штатную историю','BMW',()=>this.read()),row('Главное меню','',nav('home'))];
  }
 }
 back(){
  if(this.mode==='digits'&&this.pos>0){this.pos--;return;}
  if(this.mode==='detail')this.page('history',this.index);
  else if(this.mode==='digits')this.page('edit',['day','km','shop'].indexOf(this.field));
  else if(this.mode==='confirm'||this.mode==='jobs')this.page('edit',this.mode==='confirm'?4:3);
  else this.page('home');
 }
 press(k){
  if(this.busy)return;
  this.note='';this.dirty=true;
  if(k==='BACK')return this.back();
  const d=k==='PREV'?-1:1;
  if(this.mode==='digits'){
   if(k==='PICK'){
    if(this.pos===this.edit.length)return this.finish();
    this.pos++;return;
   }
   if(this.pos===this.edit.length){this.pos=0;return;}
   const i=this.pos,c=this.chars;
   this.edit=this.edit.slice(0,i)+c[(c.indexOf(this.edit[i])+d+c.length)%c.length]+this.edit.slice(i+1);return;
  }
  const r=this.rows();
  if(k==='PICK'){
   if(this.mode==='confirm'&&this.pick===r.length-1&&(!this.focusSince||BMW.now()-this.focusSince<1300)){
    this.note='Сверьте данные и подтвердите через 2 секунды';return;
   }
   return r[this.pick].act();
  }
  this.focusSince=BMW.now();
  this.pick=this.mode==='confirm'?Math.max(0,Math.min(r.length-1,this.pick+d)):(this.pick+d+r.length)%r.length;
 }
}
const titles={home:'История обслуживания',history:'Штатная история BMW',detail:'Состав ТО',edit:'Новое ТО',jobs:'Виды работ',confirm:'Подтверждение записи',done:'Запись найдена в BMW',unknown:'Требуется проверка'};
function draw(g,v){
 const m=v.mode,x=m==='detail'||m==='done'?v.item:m==='history'?v.list[v.pick]:v.x;
 const isNum=m==='digits',l=v.link,ready=l.stopped(),isHome=m==='home';
 const txt=(s,x,y,sz,c,w,bold)=>{
  const o={font:bold?'bold':'label',literal:true};s=String(s);
  while(sz>19&&g.textWidth(s,sz,o)>w)sz--;
  if(g.textWidth(s,sz,o)>w){while(s.length>1&&g.textWidth(s+'...',sz,o)>w)s=s.slice(0,-1);s+='...';}
  g.text(s,x,y,sz,c,o);
 };
 g.clear('#08131f');
 const hint=m==='jobs'?'Выбор меняет статус работы. После третьего статуса работа снимается.':
  isNum?'Минус и плюс меняют знак. ОК переходит дальше. Назад возвращает на один знак.':
  m==='confirm'?'Только для стенда. Убедитесь, что все работы действительно выполнены.':
  m==='done'?'В истории появилась ровно одна запись. Прежние записи сохранены.':
  m==='unknown'?'Не повторяйте отправку. Сверьте записи в штатном меню автомобиля.':
  m==='edit'?'Независимый сервис. Добавляется только новое ТО.':
  isHome?'Стендовая версия 0.1.0   /   Проверяйте данные перед записью.':'Данные из штатной истории BMW';
 const field={day:'Дата   /   ГГГГ ММ ДД',shop:'Код мастерской   /   до 7 знаков',km:'Пробег   /   км'};
 txt(isNum?field[v.field]:titles[m],42,62,43,white,970,true);
 const badge=ready?'0 км/ч':'Нет подтверждения остановки';
 g.circle(1102,49,7,ready?mint:amber);txt(badge,1121,58,27,ready?mint:amber,440,true);
 g.fillRect(40,84,1515,2,'#203c55');
 if(isNum){
  const dx=105;
  for(let i=0;i<v.edit.length;i++){
   const on=i===v.pos,y=179,xx=46+i*dx;
   g.roundRect(xx,y,90,111,12,on?mint:'#183049');
   txt(v.edit[i]===' '?'_':v.edit[i],xx+26,y+78,61,on?'#061b27':white,66,true);
  }
  txt(v.pos===v.edit.length?'ОК   /   Сохранить поле':(v.pos+1)+'   /   '+v.edit.length,47,368,36,blue,905,true);
 }else{
  const rows=v.rows(),first=Math.max(0,Math.min(v.pick-2,rows.length-5));
  rows.slice(first,first+5).forEach((r,j)=>{
   const i=first+j,on=i===v.pick,y=105+j*67;
   g.roundRect(40,y,942,59,9,on?'#194764':'#102235');
   if(on)g.roundRect(40,y+8,6,43,3,m==='confirm'&&i===rows.length-1?amber:mint);
   txt(r.label,67,y+40,30,on?white:'#c7d9e8',597,true);
   txt(r.value,676,y+40,27,on?mint:muted,290,true);
  });
  if(rows.length>5){g.roundRect(994,106,5,326,2,'#213d55');g.roundRect(994,106+first*326/rows.length,5,5*326/rows.length,2,blue);}
 }
 g.roundRect(1023,105,535,327,16,'#10293e');
 if(isHome){
  txt('BMW   /   ID7',1056,156,27,blue,455,true);
  txt(v.list?String(v.list.length):'—',1052,247,83,white,445,true);
  txt('Записей в истории',1057,289,29,muted,458,false);
  g.fillRect(1056,321,462,2,'#26475e');
  txt(l.online('h')?'Сервис истории доступен':'Ожидание BMW',1057,365,27,l.online('h')?mint:amber,465,true);
  txt(l.online('a')&&l.free&&!l.bad?'TASU доступен':'TASU недоступен',1057,405,26,muted,460,false);
 }else{
  txt(R.date(x.day),1054,161,39,white,475,true);
  txt(metric(x.km),1055,214,36,blue,475,true);
  txt((x.type===0?'Независимый':x.type===1?'BMW':'Сервис')+'   /   '+(x.shop||'—'),1055,262,26,muted,473,true);
  txt(x.entries.length?'Работ   '+x.entries.length+'    /    '+R.status[x.state]:'Работы не выбраны',1055,308,27,mint,474,true);
  g.fillRect(1055,329,460,2,'#26475e');
  if(m==='confirm')txt('Необратимое добавление',1055,385,29,amber,470,true);
  else if(m==='unknown')txt(l.feedback||'Нет подтверждения',1055,385,25,amber,470,true);
  else txt(x.entries.slice(0,2).map(p=>label(p[0])).join('  /  ')||'—',1055,385,27,white,472,true);
 }
 txt(v.busy||v.note||hint,43,488,28,v.busy?blue:v.note||m==='confirm'||m==='unknown'?amber:muted,1510,true);
}
function start(ctx){
 let screen,interval;
 const active=()=>ctx.ui.isVisible('MAIN')&&ctx.ui.hasFocus('MAIN');
 function toggle(on){
  if(!on){clearInterval(interval);if(screen)screen.link.close();screen=null;return;}
  if(screen)return;
  const l=new BMW.Link(ctx,active),v=screen=new View(l);
  let frame=false,prev='',labels='';
  function tick(){
   if(screen!==v||frame)return;
   if(v.mode==='confirm'&&!v.busy&&(!l.armed||BMW.now()>=l.armed.until||!l.stopped()||!active())){v.page('edit',4);v.note='Подтверждение отменено';}
   const status=[l.stopped(),l.online('h'),l.online('a'),l.free,l.bad].join('/');
   if(!v.dirty&&prev===status)return;
   frame=true;prev=status;v.dirty=false;
   const buttons=v.mode==='digits'?['Минус','Плюс','ОК','Назад']:['Выше','Ниже','Выбрать',v.mode==='home'?'Выйти':'Назад'];
   if(labels!==buttons.join()){labels=buttons.join();['PREV','NEXT','PICK','BACK'].forEach((id,i)=>ctx.ui.text(id,buttons[i]));}
   Promise.resolve().then(()=>{const g=ctx.canvas(1600,520);draw(g,v);if(screen===v)return ctx.ui.image('VIEW',g);})
    .catch(()=>{v.dirty=true;}).then(()=>{frame=false;});
  }
  tick();interval=setInterval(tick,160);
  l.open().catch(()=>{v.note='Сбой подключения';v.dirty=true;});
 }
 ['PREV','NEXT','PICK','BACK'].forEach(id=>ctx.ui.onClick(id,()=>{
  const v=screen;if(!v||!active()||v.busy)return;
  if(id==='BACK'&&v.mode==='home')return ctx.ui.close('MAIN');
  return v.press(id);
 }));
 ctx.ui.onFocus((n,on)=>{if(n==='MAIN'&&!on&&screen)screen.link.cancel();});
 ctx.ui.onVisible((n,on)=>{if(n==='MAIN')toggle(!!on);});
 if(ctx.ui.isVisible('MAIN'))toggle(true);
}
module.exports={View,draw,start,draft};
