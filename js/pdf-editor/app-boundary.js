(function(){
  'use strict';
  if(window.__pdfEditorAppBoundaryV1)return;
  window.__pdfEditorAppBoundaryV1=true;

  const params=new URLSearchParams(location.search);
  const app=params.get('app');
  if(app!=='layout'&&app!=='booklet')return;
  const profile=window.PdfEditorStandaloneApps?.fromLocation?.(location.search)||null;
  document.documentElement.dataset.pdfApp=app;
  if(profile?.key)document.documentElement.dataset.pdfStandaloneProfile=profile.key;

  const byId=id=>document.getElementById(id);
  const text=(selector,value)=>{const node=document.querySelector(selector);if(node)node.textContent=value;};
  const title=profile?.title||(app==='layout'?'PDF 배치':'소책자 제작');
  const defaultNup=Number(profile?.defaultNup)||2;
  const bookletEnabled=profile?.booklet??(app==='booklet');
  const showBooklet=profile?.showBooklet??(app==='booklet');
  const showDocumentEdit=profile?.showDocumentEdit??false;
  let defaultsApplied=false;

  function syncPageSectionState(head,body,collapsed){
    head.classList.toggle('collapsed',collapsed);
    body.classList.toggle('hidden',collapsed);
    body.hidden=collapsed;
    body.style.display=collapsed?'none':'';
    head.setAttribute('aria-expanded',collapsed?'false':'true');
  }

  function bindPageSectionToggle(){
    if(app!=='layout')return;
    const head=document.querySelector('#thumbSection>.sec-head[data-sec="pages"]');
    const body=byId('sb-pages');
    if(!head||!body||head.dataset.layoutCollapseBound==='1')return;
    head.dataset.layoutCollapseBound='1';
    head.setAttribute('role','button');
    head.tabIndex=0;
    const toggle=event=>{
      // Buttons inside the section heading (such as the thumbnail-list
      // select-all toggle) must keep their own click/keyboard actions.
      // This listener is registered during capture, so stopping bubbling
      // from the child button alone cannot protect it.
      if (event.target?.closest?.('button,input,select,textarea,a,[contenteditable="true"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const collapsed=!(body.hidden||body.classList.contains('hidden')||body.style.display==='none');
      syncPageSectionState(head,body,collapsed);
    };
    head.addEventListener('click',toggle,true);
    head.addEventListener('keydown',event=>{
      if(event.key!=='Enter'&&event.key!==' ')return;
      toggle(event);
    },true);
    syncPageSectionState(head,body,body.hidden||body.classList.contains('hidden')||body.style.display==='none');
  }

  function focusMode(){
    const edit=byId('sb-edit')?.closest('.sec');if(edit)edit.style.display=showDocumentEdit?'':'none';
    text('.nav-title',title);
    document.title=title+' | Program Studio';
    const bookletRow=byId('bookletRow');if(bookletRow)bookletRow.hidden=!showBooklet;
    const button=document.querySelector(`.nup-btn[data-nup="${defaultNup}"]`);
    const check=byId('bookletCheck');
    // Boot retries and later layout cleanup must never reset live user state.
    if(!defaultsApplied&&button&&check){
      defaultsApplied=true;
      let hasPages=false;
      try{hasPages=Array.isArray(parsedPages)&&parsedPages.length>0;}catch(_){}
      if(!window.__pdfLayoutUserNupSelected&&!hasPages){
        if(!button.classList.contains('active'))button.click();
        if(check.checked!==bookletEnabled){
          check.checked=bookletEnabled;check.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }
    }
    bindPageSectionToggle();
    return defaultsApplied;
  }
  function boot(){
    let attempts=0;
    const tick=()=>{attempts+=1;const ready=focusMode();if((!ready||attempts<4)&&attempts<30)setTimeout(tick,120);};tick();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  window.PdfEditorAppBoundary={app,profile:profile?.key||app,sync:focusMode,stage:'pdf-layout-booklet-boundary-v4'};
})();
