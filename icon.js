'use strict';
const {Canvas}=require('./kit/runtime/canvas');
const g=new Canvas(160,160), w='#ecf7ff',a='#55e5c1',b='#102941';
g.clear([0,0,0,0]);g.roundRect(6,6,148,148,34,b);
g.strokeRoundRect(35,29,81,101,10,7,w);
g.line(50,32,50,126,5,w);g.line(67,52,98,52,6,w);g.line(67,70,89,70,6,w);
g.circle(111,111,36,b);g.circle(111,111,30,a);g.line(97,111,107,121,7,b);g.line(107,121,126,101,7,b);
require('fs').writeFileSync('apps/tobook/icon.png',g.png());
