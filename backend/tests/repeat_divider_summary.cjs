const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('pdf-editor/index.html','utf8');
const start=html.indexOf('function dividerSource(');
const end=html.indexOf("['dividerTitle','dividerSubtitle','dividerNote']",start);
assert.ok(start>=0&&end>start);
const calls=[],drawn=[];
let copies=4;
let book=null;
const canvas={parentElement:{clientWidth:210,style:{}},getContext:()=>({fillRect(){},drawImage(_src,...box){drawn.push(box);}})};
const ctx={$:id=>id==='dividerPrevCanvas'?canvas:null,
  window:{PdfBooklet:{active:()=>Boolean(book),leafSize:()=>book},PdfEditorNupRepeat:{enabled:()=>copies>1,count:()=>copies,layoutForCount:n=>n},
    PdfEditorLayoutExport:{layoutMargins:()=>({left:8,right:12,top:10,bottom:14})}},
  getSettings:()=>({pw:210,ph:297,mh:10,mv:12,gp:18}),
  NUP_LAYOUTS:{1:{},2:{},4:{}},getLayout:n=>n===4?{cols:2,rows:2}:n===2?{cols:1,rows:2}:{cols:1,rows:1},
  renderDividerCanvas:(_content,width,height)=>({width,height,dataset:{}}),getDividerContent:()=>({}),orderLR:true,
  drawPageInCell:(_ctx,_src,x,y,w,h)=>calls.push([x,y,w,h])};
vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
ctx.updateDividerPreview();
assert.deepEqual(calls,[[8,10,85,124.5],[113,10,85,124.5],[8,158.5,85,124.5],[113,158.5,85,124.5]]);
calls.length=0;copies=2;ctx.updateDividerPreview();
assert.deepEqual(calls,[[8,10,190,124.5],[8,158.5,190,124.5]]);
calls.length=0;copies=1;ctx.updateDividerPreview();
// 한 장짜리 간지는 저장할 때처럼 여백 없이 용지 전체를 채운다.
assert.deepEqual(calls,[]);assert.deepEqual(drawn,[[0,0,210,297]]);
// 소책자에서는 펼친 용지가 아니라 책 한 쪽 모양으로 보인다.
calls.length=0;book=[148,210];ctx.updateDividerPreview();
assert.deepEqual(calls,[]);
assert.deepEqual([canvas.width,canvas.height,canvas.parentElement.style.aspectRatio],[210,298,'148 / 210']);
book=null;ctx.updateDividerPreview();
assert.equal(canvas.parentElement.style.aspectRatio,'');
console.log('repeat divider preview passed');
