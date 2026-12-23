const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('pdf-editor/index.html','utf8');
const start=html.indexOf('function updateDividerPreview()');
const end=html.indexOf("['dividerTitle','dividerSubtitle','dividerNote']",start);
assert.ok(start>=0&&end>start);
const calls=[];
let copies=4;
const canvas={parentElement:{clientWidth:210},getContext:()=>({fillRect(){}})};
const ctx={$:id=>id==='dividerPrevCanvas'?canvas:null,
  window:{PdfEditorNupRepeat:{enabled:()=>copies>1,count:()=>copies,layoutForCount:n=>n},
    PdfEditorLayoutExport:{layoutMargins:()=>({left:8,right:12,top:10,bottom:14})}},
  getSettings:()=>({pw:210,ph:297,mh:10,mv:12,gp:18}),
  NUP_LAYOUTS:{1:{},2:{},4:{}},getLayout:n=>n===4?{cols:2,rows:2}:n===2?{cols:1,rows:2}:{cols:1,rows:1},
  renderDividerCanvas:()=>({}),getDividerContent:()=>({}),orderLR:true,
  drawPageInCell:(_ctx,_src,x,y,w,h)=>calls.push([x,y,w,h])};
vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
ctx.updateDividerPreview();
assert.deepEqual(calls,[[8,10,85,124.5],[113,10,85,124.5],[8,158.5,85,124.5],[113,158.5,85,124.5]]);
calls.length=0;copies=2;ctx.updateDividerPreview();
assert.deepEqual(calls,[[8,10,190,124.5],[8,158.5,190,124.5]]);
calls.length=0;copies=1;ctx.updateDividerPreview();
assert.deepEqual(calls,[[10,12,190,273]]);
console.log('repeat divider preview passed');
