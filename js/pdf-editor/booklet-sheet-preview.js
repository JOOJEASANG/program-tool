// Program Studio classic booklet controller and physical sheet preview.
// Normal N-up stays untouched when booklet is off. Booklet is always 2 pages per side.
(function(){
  'use strict';
  if(window.__pdfBookletSheetPreviewV2)return;
  window.__pdfBookletSheetPreviewV2=true;

  const BUTTON_ID='bookletSheetPreviewButton';
  const PANEL_ID='bookletSheetPreviewPanel';
  const BOOKLET_NUP=2;
  let panelOpen=false;
  let triggerPatched=false;
  let outputContractPatched=false;
  let eventsBound=false;
  let attempts=0;
  let previousNormalNup=null;
  let normalNupLabel='용지 한 면에 넣을 페이지 수';

  const $=id=>document.getElementById(id);

  function getPages(){
    try{return Array.isArray(parsedPages)?parsedPages:[];}catch(_){return [];}
  }

  function getPreviewCanvases(){
    try{return Array.isArray(previewCanvases)?previewCanvases:[];}catch(_){return [];}
  }

  function activeNup(){
    const button=document.querySelector('.nup-btn.active[data-nup]');
    const value=Number(button?.dataset?.nup||0);
    if(value>0)return value;
    try{return Number(nup||1);}catch(_){return 1;}
  }

  function isBookletEnabled(){
    return !!$('bookletCheck')?.checked;
  }

  function clickNup(value){
    const button=document.querySelector(`.nup-btn[data-nup="${Number(value)}"]`);
    if(button&&!button.classList.contains('active'))button.click();
  }

  function requestPreview(delay=80){
    try{
      if(window.PdfLivePreview?.request)window.PdfLivePreview.request(delay,false);
      else if(typeof schedulePreview==='function')schedulePreview(delay);
      else if(typeof triggerPreview==='function')setTimeout(()=>triggerPreview(),delay);
    }catch(_){}
  }

  function syncPerPageNupControls(active){
    document.querySelectorAll('#thumbArea .file-nup-select-v5, #thumbArea .thumb-file-sep select').forEach(select=>{
      if(active){
        if(!select.dataset.classicBookletWasDisabled)select.dataset.classicBookletWasDisabled=select.disabled?'1':'0';
        select.disabled=true;
        select.title='소책자에서는 페이지별 N-up을 사용하지 않습니다.';
      }else{
        if(select.dataset.classicBookletWasDisabled==='0')select.disabled=false;
        delete select.dataset.classicBookletWasDisabled;
        select.removeAttribute('title');
      }
    });
  }

  function syncClassicBookletMode({restore=false}={}){
    const row=$('bookletRow');
    const check=$('bookletCheck');
    const grid=$('nupGrid');
    if(!row||!check||!grid)return false;

    const active=!!check.checked;
    const canonicalTabs=window.PdfLayoutBookletTabs;
    const field=grid.closest('.field');
    const fieldLabel=field?.querySelector(':scope > label');
    if(fieldLabel&&!fieldLabel.dataset.classicBookletNormalLabel){
      fieldLabel.dataset.classicBookletNormalLabel=fieldLabel.textContent||normalNupLabel;
      normalNupLabel=fieldLabel.dataset.classicBookletNormalLabel;
    }

    row.style.display='';
    document.documentElement.classList.toggle('pdf-classic-booklet-active',active);
    if(fieldLabel)fieldLabel.textContent=active?'소책자 인쇄':normalNupLabel;
    syncPerPageNupControls(active);

    if(active){
      if(!canonicalTabs){
        if(previousNormalNup===null){
          const current=activeNup();
          previousNormalNup=current===BOOKLET_NUP?null:current;
        }
        if(activeNup()!==BOOKLET_NUP)clickNup(BOOKLET_NUP);
      }else canonicalTabs.sync();
    }else if(restore&&!canonicalTabs&&previousNormalNup!==null){
      const restoreNup=previousNormalNup;
      previousNormalNup=null;
      clickNup(restoreNup);
    }

    syncVisibility();
    return true;
  }

  function splitLabel(page){
    if(page?.splitSide==='left')return ' · 왼쪽 절반';
    if(page?.splitSide==='right')return ' · 오른쪽 절반';
    return '';
  }

  function pageTypeLabel(page){
    if(page?.pageType==='divider')return '구분지';
    return '';
  }

  function buildPlan(){
    const pages=getPages();
    if(!isBookletEnabled()||!pages.length)return null;

    const active=pages.filter(page=>!page?.excluded);
    if(!active.length)return null;
    let imposed;
    try{
      if(typeof bookletReorderPreview!=='function')return null;
      imposed=bookletReorderPreview(active,BOOKLET_NUP);
    }catch(error){
      console.warn('[booklet-sheet-preview] impose plan failed',error);
      return null;
    }
    if(!Array.isArray(imposed)||!imposed.length)return null;

    const logicalNumbers=new Map();
    active.forEach((page,index)=>logicalNumbers.set(page,index+1));
    const sides=[];
    // 내지만 저장할 때도 책 전체에서 몇 번째 종이인지 그대로 적는다.
    const firstFace=window.PdfBooklet?.plan().faces[0]?.index||0;
    for(let offset=0;offset<imposed.length;offset+=BOOKLET_NUP){
      const slots=imposed.slice(offset,offset+BOOKLET_NUP).map((page,slotIndex)=>{
        const blank=page?.pageType==='blank';
        const logicalNumber=blank?null:(logicalNumbers.get(page)||null);
        const position=slotIndex%2===0?'left':'right';
        return {page,blank,logicalNumber,slotIndex,position};
      });
      sides.push({
        index:sides.length,
        face:sides.length%2===0?'front':'back',
        sheetIndex:Math.floor((sides.length+firstFace)/2),
        slots,
      });
    }

    const sheets=[];
    for(let i=0;i<sides.length;i+=2){
      sheets.push({index:sides[i].sheetIndex,front:sides[i],back:sides[i+1]||null});
    }
    const blankCount=sides.reduce((sum,side)=>sum+side.slots.filter(slot=>slot.blank).length,0);
    return {nup:BOOKLET_NUP,active,imposed,sides,sheets,blankCount};
  }

  function slotText(slot){
    const position=slot.position==='left'?'왼쪽':'오른쪽';
    if(slot.blank)return `${position} · 빈쪽`;
    const type=pageTypeLabel(slot.page);
    const pageLabel=slot.logicalNumber?`${slot.logicalNumber}쪽`:(type||'페이지');
    return `${position} · ${pageLabel}${type&&slot.logicalNumber?` · ${type}`:''}${splitLabel(slot.page)}`;
  }

  function clonePreviewCanvas(source){
    if(!source||!source.width||!source.height)return null;
    const canvas=document.createElement('canvas');
    const maxWidth=560;
    const scale=Math.min(1,maxWidth/source.width);
    canvas.width=Math.max(1,Math.round(source.width*scale));
    canvas.height=Math.max(1,Math.round(source.height*scale));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    canvas.className='booklet-sheet-canvas';
    return canvas;
  }

  function renderSchematic(side){
    const grid=document.createElement('div');
    grid.className='booklet-sheet-schematic';
    side.slots.forEach(slot=>{
      const cell=document.createElement('div');
      cell.className='booklet-sheet-cell'+(slot.blank?' blank':'');
      cell.innerHTML=slot.blank
        ? '<span class="booklet-sheet-cell-page">빈쪽</span><span class="booklet-sheet-cell-pos">자동 보충</span>'
        : `<span class="booklet-sheet-cell-page">${slot.logicalNumber||'·'}쪽</span><span class="booklet-sheet-cell-pos">${slot.position==='left'?'왼쪽':'오른쪽'}${splitLabel(slot.page)}</span>`;
      grid.appendChild(cell);
    });
    return grid;
  }

  function renderSide(side){
    const wrap=document.createElement('section');
    wrap.className='booklet-sheet-side';
    const face=side.face==='front'?'앞면':'뒷면';
    wrap.innerHTML=`<div class="booklet-sheet-side-head"><strong>${face}</strong><span>출력면 ${side.index+1}</span></div>`;

    const previews=getPreviewCanvases();
    // A lazy window starts at a global output index, not necessarily zero.
    // Only use an actual image when its global face matches the imposition plan.
    const actual=window.__pdfEditorLazyPreviewActive
      ? clonePreviewCanvas(previews.find(canvas=>canvas?.dataset?.lazyOutputIndex===String(side.index)))
      : clonePreviewCanvas(previews[side.index]);
    const viewport=document.createElement('div');
    viewport.className='booklet-sheet-visual';
    if(actual){
      viewport.appendChild(actual);
      const badge=document.createElement('span');
      badge.className='booklet-sheet-actual-badge';
      badge.textContent='실제 출력 미리보기';
      viewport.appendChild(badge);
    }else{
      viewport.appendChild(renderSchematic(side));
    }
    wrap.appendChild(viewport);

    const slots=document.createElement('div');
    slots.className='booklet-sheet-slots';
    side.slots.forEach(slot=>{
      const item=document.createElement('div');
      item.className='booklet-sheet-slot'+(slot.blank?' blank':'');
      item.textContent=slotText(slot);
      slots.appendChild(item);
    });
    wrap.appendChild(slots);
    return wrap;
  }

  function renderPanel(){
    const panel=$(PANEL_ID);
    if(!panel||!panelOpen)return;
    const plan=buildPlan();
    if(!plan){
      panel.innerHTML='<div class="booklet-sheet-empty">소책자 모드를 켜고 PDF 페이지를 준비하면 실제 용지 앞·뒷면 구성이 표시됩니다.</div>';
      return;
    }

    panel.innerHTML='';
    const head=document.createElement('div');
    head.className='booklet-sheet-panel-head';
    head.innerHTML=`
      <div>
        <div class="booklet-sheet-title">용지마다 앞면과 뒷면</div>
        <div class="booklet-sheet-summary">원본 ${plan.active.length}쪽 · 용지 ${plan.sheets.length}장 · 출력면 ${plan.sides.length}면 · 빈 쪽 ${plan.blankCount}쪽</div>
      </div>
      <button type="button" class="booklet-sheet-close" aria-label="용지 미리보기 닫기">닫기</button>`;
    panel.appendChild(head);

    const notice=document.createElement('div');
    notice.className='booklet-sheet-notice';
    const flip=document.getElementById('bookletFlipName')?.textContent||'짧은 쪽 넘김';
    notice.innerHTML='<strong></strong> 같은 카드의 앞면과 뒷면이 종이 한 장입니다. 배율은 실제 크기(100%)로 두고, 한 장만 먼저 찍어 앞뒤를 확인하세요.';
    notice.firstChild.textContent='양면 인쇄는 ‘'+flip+'’으로 찍습니다.';
    panel.appendChild(notice);

    const list=document.createElement('div');
    list.className='booklet-sheet-list';
    plan.sheets.forEach(sheet=>{
      const card=document.createElement('article');
      card.className='booklet-sheet-card';
      const cardHead=document.createElement('div');
      cardHead.className='booklet-sheet-card-head';
      cardHead.innerHTML=`<strong>용지 ${sheet.index+1}</strong><span>앞·뒤 한 장</span>`;
      card.appendChild(cardHead);
      const pair=document.createElement('div');
      pair.className='booklet-sheet-pair';
      if(sheet.front)pair.appendChild(renderSide(sheet.front));
      if(sheet.back)pair.appendChild(renderSide(sheet.back));
      card.appendChild(pair);
      list.appendChild(card);
    });
    panel.appendChild(list);
    head.querySelector('.booklet-sheet-close')?.addEventListener('click',()=>setOpen(false));
  }

  async function setOpen(open){
    panelOpen=!!open;
    const button=$(BUTTON_ID);
    const panel=$(PANEL_ID);
    if(button)button.setAttribute('aria-expanded',panelOpen?'true':'false');
    if(panel)panel.hidden=!panelOpen;
    if(!panelOpen)return;

    const previews=getPreviewCanvases();
    if(!previews.length&&typeof triggerPreview==='function'){
      try{await triggerPreview();}catch(error){console.warn('[booklet-sheet-preview] preview refresh failed',error);}
    }
    renderPanel();
  }

  function syncVisibility(){
    const row=$('bookletRow');
    if(row)row.style.display='';
    const button=$(BUTTON_ID);
    const available=isBookletEnabled()&&getPages().some(page=>!page?.excluded);
    if(button)button.hidden=!available;
    if(!available&&panelOpen)setOpen(false);
    else if(available&&panelOpen)renderPanel();
  }

  function patchOutputContract(){
    if(outputContractPatched)return true;
    const current=window.PdfOutputContract||{};
    if(current.enrichSettings?.__classicBookletOnlyPatched){outputContractPatched=true;return true;}
    const previous=typeof current.enrichSettings==='function'?current.enrichSettings.bind(current):settings=>settings;
    const patched=function classicBookletOutputSettings(settings){
      let next=previous(settings);
      if(!next||typeof next!=='object')next=settings&&typeof settings==='object'?{...settings}:{};
      if(!isBookletEnabled())return next;
      return {...next,booklet:true,nup_default:BOOKLET_NUP,booklet_spine_align:true};
    };
    patched.__classicBookletOnlyPatched=true;
    window.PdfOutputContract={...current,enrichSettings:patched};
    outputContractPatched=true;
    return true;
  }

  function installUi(){
    const row=$('bookletRow');
    const grid=$('nupGrid');
    if(row)row.style.display='';
    const fieldLabel=grid?.closest('.field')?.querySelector(':scope > label');
    if(fieldLabel&&!fieldLabel.dataset.classicBookletNormalLabel){
      fieldLabel.dataset.classicBookletNormalLabel=fieldLabel.textContent||normalNupLabel;
      normalNupLabel=fieldLabel.dataset.classicBookletNormalLabel;
    }

    if($(BUTTON_ID)&&$(PANEL_ID))return !!(row&&grid);
    const info=document.querySelector('.preview-info');
    const shell=document.querySelector('.preview-shell');
    const scroll=$('previewScroll');
    if(!info||!shell||!scroll||!row||!grid)return false;

    if(!$(BUTTON_ID)){
      const button=document.createElement('button');
      button.type='button';
      button.id=BUTTON_ID;
      button.className='booklet-sheet-preview-btn';
      button.textContent='소책자 앞·뒷면';
      button.hidden=true;
      button.setAttribute('aria-expanded','false');
      button.setAttribute('aria-controls',PANEL_ID);
      button.addEventListener('click',()=>setOpen(!panelOpen));
      const zoom=info.querySelector('.preview-zoom');
      info.insertBefore(button,zoom||null);
    }

    if(!$(PANEL_ID)){
      const panel=document.createElement('div');
      panel.id=PANEL_ID;
      panel.className='booklet-sheet-preview-panel';
      panel.hidden=true;
      shell.insertBefore(panel,scroll);
    }
    return true;
  }

  function patchTriggerPreview(){
    if(triggerPatched)return true;
    try{
      if(typeof triggerPreview!=='function')return false;
      const original=triggerPreview;
      triggerPreview=async function bookletSheetAwareTriggerPreview(){
        const result=await original.apply(this,arguments);
        syncClassicBookletMode();
        if(panelOpen)renderPanel();
        return result;
      };
      window.triggerPreview=triggerPreview;
      triggerPatched=true;
      return true;
    }catch(_){return false;}
  }

  function bindEvents(){
    if(eventsBound)return;
    eventsBound=true;
    const check=$('bookletCheck');
    check?.addEventListener('change',()=>{
      const enabled=!!check.checked;
      if(!window.PdfLayoutBookletTabs&&enabled&&activeNup()!==BOOKLET_NUP)previousNormalNup=activeNup();
      syncClassicBookletMode({restore:!enabled});
      requestPreview(60);
    });
    document.addEventListener('click',event=>{
      const button=event.target?.closest?.('.nup-btn[data-nup]');
      if(!button)return;
      if(!window.PdfLayoutBookletTabs&&!isBookletEnabled())previousNormalNup=Number(button.dataset.nup)||null;
      setTimeout(()=>syncClassicBookletMode(),0);
    },true);
    $('resetBtn')?.addEventListener('click',()=>setTimeout(()=>{
      panelOpen=false;
      previousNormalNup=null;
      syncClassicBookletMode();
    },0));
    $('fileInput')?.addEventListener('change',()=>setTimeout(()=>syncClassicBookletMode(),250));
    const thumbs=$('thumbArea');
    if(thumbs){
      new MutationObserver(()=>{
        syncPerPageNupControls(isBookletEnabled());
        syncVisibility();
      }).observe(thumbs,{childList:true,subtree:true});
    }
  }

  function install(){
    attempts+=1;

    const uiReady=installUi();
    const coreReady=patchTriggerPreview();
    const contractReady=patchOutputContract();
    if(uiReady){
      bindEvents();
      syncClassicBookletMode();
    }
    if((!uiReady||!coreReady||!contractReady)&&attempts<20)setTimeout(install,120);
  }

  window.BookletSheetPreview={
    buildPlan,
    render:renderPanel,
    open:()=>setOpen(true),
    close:()=>setOpen(false),
    sync:syncClassicBookletMode,
    get isOpen(){return panelOpen;},
    stage:'classic-booklet-only-v2',
  };

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});
  else install();
})();