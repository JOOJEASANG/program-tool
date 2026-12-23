// PDF 배치 오른쪽 페이지 목록: 파일별 여백과 페이지 찾기를 접는 칸으로 묶고, 목록 제목의 접기 상태를 알린다.
(function(){
  'use strict';
  if(window.PdfEditorSimpleSidebarUi)return;
  const byId=id=>document.getElementById(id);
  let frame=0;

  function group(id,title,node,place){
    if(!node||node.parentElement?.id===id)return;
    let details=byId(id);
    if(!details){
      details=document.createElement('details');
      details.id=id;
      details.className='page-list-group';
      const summary=document.createElement('summary');
      summary.textContent=title;
      details.append(summary);
      place(details);
    }
    details.append(node);
  }

  function sync(){
    const right=byId('pageSidebar'),section=byId('thumbSection');
    if(!right||!section)return;
    const head=section.querySelector(':scope>.sec-head'),pages=section.querySelector(':scope>.sec-body');
    if(head&&pages){
      const open=!pages.classList.contains('hidden');
      if(head.getAttribute('aria-expanded')!==String(open)){
        head.setAttribute('role','button');
        head.tabIndex=0;
        head.setAttribute('aria-controls',pages.id);
        head.setAttribute('aria-expanded',String(open));
        head.setAttribute('aria-label','파일별 페이지 '+(open?'접기':'펼치기'));
      }
      // 제목 줄에 있는 단추를 눌렀을 때 목록이 접히지 않게 한다.
      head.querySelectorAll('button').forEach(button=>{
        if(button.dataset.pdfHeaderClickGuard==='1')return;
        button.dataset.pdfHeaderClickGuard='1';
        button.addEventListener('click',event=>event.stopPropagation());
      });
    }
    group('pdfFileMarginsDetails','파일별 여백',byId('pdfPageCellMarginsV1'),details=>right.insertBefore(details,section));
    const navigation=byId('pdfFileNavigation');
    group('pdfPageJumpDetails','페이지 찾기 · 모두 접기',navigation,details=>navigation.before(details));
  }

  function queue(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync();});}

  function boot(){
    const app=byId('pdfEditorApp');
    if(!app)return;
    sync();
    new MutationObserver(queue).observe(app,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
    document.addEventListener('keydown',event=>{
      const head=event.target?.closest?.('#thumbSection>.sec-head');
      if(!head||event.target!==head||!['Enter',' '].includes(event.key))return;
      event.preventDefault();
      head.click();
    });
  }

  window.PdfEditorSimpleSidebarUi={sync,stage:'page-list-groups-v3'};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
