(function(){
  'use strict';
  if(window.__pdfDividerModalLayoutV2)return;
  window.__pdfDividerModalLayoutV2=true;

  const STYLE_ID='pdfDividerModalLayoutStyleV2';
  const LAYOUT_ID='pdfDividerStudioLayoutV1';
  const CONTROLS_ID='pdfDividerStudioControlsV1';
  const PREVIEW_ID='pdfDividerStudioPreviewV1';

  function applyLayout(){
    const modal=document.getElementById('dividerModal');
    const box=modal?.querySelector('.modal-box');
    const body=box?.querySelector('.divider-studio-body');
    const controls=body?.querySelector(':scope > .divider-studio-controls');
    const preview=body?.querySelector(':scope > .divider-studio-preview');
    const localPanel=document.getElementById('pdfDividerLocalImagePanel');
    const footer=box?.querySelector(':scope > .modal-footer')||controls?.querySelector(':scope > .modal-footer');

    // divider-studio owns modal construction. Never move its source DOM before
    // the studio body exists; doing so creates an order-dependent detached modal.
    if(!modal||!box||!body||!controls||!preview||!footer||!localPanel)return false;

    if(!body.id)body.id=LAYOUT_ID;
    else if(body.id!==LAYOUT_ID)body.dataset.dividerLayoutId=LAYOUT_ID;
    if(!controls.id)controls.id=CONTROLS_ID;
    else if(controls.id!==CONTROLS_ID)controls.dataset.dividerControlsId=CONTROLS_ID;
    if(!preview.id)preview.id=PREVIEW_ID;
    else if(preview.id!==PREVIEW_ID)preview.dataset.dividerPreviewId=PREVIEW_ID;

    if(localPanel.parentElement!==controls)controls.appendChild(localPanel);
    if(footer.parentElement!==controls)controls.appendChild(footer);

    box.classList.add('pdf-divider-wide-layout');
    box.dataset.dividerLayout='wide-preview-studio-safe';
    modal.dataset.dividerLayoutCompat='studio-v2';
    document.documentElement.dataset.pdfDividerWidePreview='2';
    return true;
  }

  function boot(){
    let observer=null;
    const tryApply=()=>{
      if(!applyLayout())return false;
      observer?.disconnect();
      return true;
    };
    if(tryApply())return;
    observer=new MutationObserver(tryApply);
    observer.observe(document.documentElement,{childList:true,subtree:true});
    window.setTimeout(()=>observer?.disconnect(),12000);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
