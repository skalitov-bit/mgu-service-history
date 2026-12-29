'use strict';
const jobs={1:'Моторное масло',2:'Передние тормоза',3:'Тормозная жидкость',4:'Салонный фильтр',5:'Фильтр рециркуляции',6:'Задние тормоза',10:'Свечи зажигания',11:'Воздушный фильтр',12:'Топливный фильтр',20:'Предпродажная проверка',21:'ТО после обкатки',32:'Техосмотр',33:'Контроль выбросов',100:'Проверка автомобиля'};
const status=['Не выбрано','Выполнено','С опозданием','Не завершено'];
const symbols=['','SERVICE_PERFORMED','SERVICE_CARRIED_OUT_LATE','SERVICE_INCOMPLETE'];
const pad=(n,l)=>('00000000'+n).slice(-l);
const today=()=>{const t=new Date();return t.getFullYear()+pad(t.getMonth()+1,2)+pad(t.getDate(),2);};
const date=s=>s.slice(6)+'.'+s.slice(4,6)+'.'+s.slice(0,4);
const key=x=>x.day+' / '+x.km;
function ensure(x,msg){if(!x)throw Error(msg);}
function validDay(d){
 if(!/^\d{8}$/.test(d))return false;
 const y=+d.slice(0,4),m=+d.slice(4,6),n=+d.slice(6);
 const t=new Date(Date.UTC(y,m-1,n));
 return y>=1900&&t.getUTCFullYear()===y&&t.getUTCMonth()+1===m&&t.getUTCDate()===n;
}
function num(n,max){ensure(Number.isInteger(n)&&n>=0&&n<=max,'Неверное поле BMW');return n;}
function st(x){return num(typeof x==='string'?symbols.indexOf(x):x,3);}
function decode(r){
 r=r&&r.readServiceHistory||r;
 ensure(r&&Array.isArray(r.dataSets)&&num(r.numberOfDataSets,255)===r.dataSets.length,'Ошибка числа записей');
 const s=r.statusOperation;
 ensure(s!==3&&s!=='E_NO_READ_PERMISSION','BMW отказала в чтении');
 ensure(s===0||s==='E_OK'||(!r.dataSets.length&&(s===2||s==='E_FILE_IS_EMPTY')),'Нет доступной истории BMW');
 return r.dataSets.map(v=>{
  const t=v.dateOfService,d=v.dealerInfo;
  ensure(t&&d&&typeof d.dealerNumber==='string'&&d.dealerNumber.length<=64,'Ошибка сервиса BMW');
  const day=num(t.yearOfService,9999)+pad(num(t.monthOfService,12),2)+pad(num(t.dayOfService,31),2);
  ensure(validDay(day)&&Array.isArray(v.serviceEntries)&&num(v.numberOfServiceEntries,255)===v.serviceEntries.length,'Ошибка состава ТО');
  return {day,km:num(v.mileage,4294967295),cor:num(v.correctionNumber,255),type:num(d.whichDealer,255),
   shop:d.dealerNumber.replace(/[\x00 ]+$/g,''),state:st(v.serviceStatus),
   entries:v.serviceEntries.map(p=>[num(p.serviceText,255),st(p.serviceStatusPos),num(p.remainingDistance,4294967295),num(p.remainingTime,65535)])};
 });
}
function validate(x,list){
 ensure(Array.isArray(list)&&list.length<255,'Нет места или история не прочитана');
 ensure(validDay(x.day)&&x.day>= '19900101'&&x.day<=today(),'Проверьте дату ТО');
 ensure(Number.isInteger(x.km)&&x.km>0&&x.km<=9999999,'Введите пробег в км');
 ensure(typeof x.shop==='string'&&/^[A-Z0-9-]{1,7}$/.test(x.shop)&&/[A-Z0-9]/.test(x.shop),'Введите код мастерской');
 ensure(x.cor===0&&x.type===0&&[1,2,3].includes(x.state),'Проверьте статус ТО');
 ensure(x.entries.length>=1&&x.entries.length<=14,'Укажите выполненные работы');
 const seen=new Set();
 x.entries.forEach(e=>{
  ensure(e.length===4&&Number.isInteger(e[0])&&jobs[e[0]]&&!seen.has(e[0])&&[1,2,3].includes(e[1])&&e[2]===0&&e[3]===0,'Проверьте работы');seen.add(e[0]);
 });
 ensure(x.state===Math.max.apply(null,x.entries.map(e=>e[1])),'Проверьте статусы');
 ensure(!list.some(v=>key(v)===key(x)),'Уже есть ТО с этой датой и пробегом');
 ensure(!list.some(v=>v.day>x.day||v.km>x.km),'Новое ТО раньше последнего или пробег меньше');
}
function encode(x,list){
 validate(x,list);
 const b=Buffer.alloc(19+8*x.entries.length);
 b[0]=+x.day.slice(6);b[1]=+x.day.slice(4,6);b.writeUInt16BE(+x.day.slice(0,4),2);
 b.writeUInt32BE(x.km,5);b.write(x.shop,10,7,'ascii');b[17]=x.state;b[18]=x.entries.length;
 x.entries.forEach((v,i)=>{b[19+8*i]=v[0];b[20+8*i]=v[1];});
 return b;
}
// Object property order differs between the editor, JSON backup and SOME/IP.
const fingerprint=l=>JSON.stringify(l.map(v=>JSON.stringify([
 v.day,v.km,v.type,v.cor,v.shop,v.state,v.entries
])).sort());
function added(before,after,x){
 return after.length===before.length+1&&fingerprint(before.concat([x]))===fingerprint(after);
}
module.exports={jobs,status,pad,today,date,ensure,validDay,validate,decode,encode,fingerprint,added};
