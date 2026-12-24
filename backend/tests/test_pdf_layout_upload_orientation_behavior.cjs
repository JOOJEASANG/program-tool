/* Regression for imported PDF orientation in normal and actual-size N-up. */
const fs=require('fs');
const path=require('path');
const assert=require('assert').strict;
const text=fs.readFileSync(path.join(__dirname,'../../pdf-editor/index.html'),'utf8');
function extract(start,end){
  const s=text.indexOf(start);
  if(s<0)throw Error('Missing '+start);
  const e=text.indexOf(end,s);
  if(e<0)throw Error('Missing '+end);
  return text.slice(s,e);
}
const drawing=extract('function recordActualTrimRect(', '// ── Get canvas for a page');
const getSource=extract('function getPageSrc(', '// ── Build one output page');
function spy(){
  const calls=[];
  const ctx={canvas:{dataset:{}},drawImage(){calls.push('draw');},rotate(){calls.push('rotate');},
    save(){calls.push('save');},restore(){calls.push('restore');},
    translate(){calls.push('translate');},beginPath(){calls.push('path');},
    rect(){calls.push('rect');},clip(){calls.push('clip');},
    strokeRect(){calls.push('stroke');}};
  return {ctx,calls};
}
function makeDrawer(actual){
  return new Function('getActualPlacementSize','showBorder',drawing+'\nreturn drawPageInCell;')(()=>actual,false);
}
const noActual=makeDrawer(null);
const pdf={width:200,height:100,dataset:{pdfAutoFitRotation:'disabled'}};
const old={width:200,height:100};
{
  const a=spy();noActual(a.ctx,pdf,0,0,80,140);
  assert(a.calls.includes('draw'),'PDF not drawn');
  assert(!a.calls.includes('rotate'),'PDF source auto rotated in preview');
}
{
  const a=spy();noActual(a.ctx,old,0,0,80,140);
  assert(a.calls.includes('rotate'),'Non PDF fallback rotation unexpectedly removed');
}
{
  const actual=makeDrawer({enabled:true,widthMm:100,heightMm:80});
  const a=spy();actual(a.ctx,pdf,0,0,80,100,1);
  assert(!a.calls.includes('rotate'),'Actual size PDF source auto rotated');
  const b=spy();actual(b.ctx,old,0,0,80,100,1);
  assert(b.calls.includes('rotate'),'Actual size non-PDF rotation unexpectedly removed');
  assert.deepEqual(JSON.parse(b.ctx.canvas.dataset.actualTrimRects)[0],{x:0,y:0,w:80,h:100,widthMm:80,heightMm:100});
}
{
  // 저장 파일과 같이 원본 비율(2:1)을 지켜 100×80 안 가운데에 놓는다. 크기선은 정한 크기 그대로다.
  const actual=makeDrawer({enabled:true,widthMm:100,heightMm:80});
  const c=spy();let box;c.ctx.drawImage=(_src,...rest)=>{box=rest;};
  actual(c.ctx,pdf,10,20,120,100,1);
  assert.deepEqual(box,[20,45,100,50],'PDF must not be stretched to the chosen size');
  assert.deepEqual(JSON.parse(c.ctx.canvas.dataset.actualTrimRects)[0],{x:20,y:30,w:100,h:80,widthMm:100,heightMm:80});
}
{
  const source=new Function('getSettings','renderDividerCanvas','document',getSource+'\nreturn getPageSrc;')(
    ()=>({pw:210,ph:297}),()=>{}, {createElement(){throw Error('Should not create canvas');}}
  );
  const page={pageType:'pdf',thumbCanvas:{width:200,height:100,dataset:{}},hiCanvas:{width:400,height:200,dataset:{}}};
  assert(source(page,1,false).dataset.pdfAutoFitRotation==='disabled');
  assert(source(page,1,true).dataset.pdfAutoFitRotation==='disabled');
}
{
  // 간지는 용지 방향 그대로 그려 칸에 맞춘다: 가로 용지에서도 글자가 눕지 않고, 정한 한 쪽 크기를 따르지 않는다.
  const made=[];
  const helper=extract('function dividerSource(', 'function updateDividerPreview(');
  const source=new Function('getSettings','renderDividerCanvas',helper+getSource+'\nreturn getPageSrc;')(
    ()=>({pw:297,ph:210}),(content,width,height)=>{made.push([content.title,width,height]);return {width,height,dataset:{}};});
  const divider=source({pageType:'divider',dividerContent:{title:'1장'}},2,false);
  assert.deepEqual(made,[['1장',594,420]]);
  const d=spy();let box;d.ctx.drawImage=(_src,...rest)=>{box=rest;};
  makeDrawer({enabled:true,widthMm:20,heightMm:30})(d.ctx,divider,0,0,297,420,1);
  assert(!d.calls.includes('rotate'),'divider turned sideways');
  assert.deepEqual(box,[0,105,297,210]);
}
console.log('PDF layout upload orientation behavior passed');
