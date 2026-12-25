// Print Checker: practical defaults, size presets, cover wing controls, and run handling.
(function(){
  'use strict';
  if(window.__printCheckerDefaultsLiveV2)return;
  window.__printCheckerDefaultsLiveV2=true;

  const $=id=>document.getElementById(id);
  const DEFAULT_WING_MM=90;
  const SIZE_PRESETS=Object.freeze({
    a3:{label:'A3 · 297 × 420 mm',w:297,h:420},
    a3l:{label:'A3 가로 · 420 × 297 mm',w:420,h:297},
    a4:{label:'A4 · 210 × 297 mm',w:210,h:297},
    a4l:{label:'A4 가로 · 297 × 210 mm',w:297,h:210},
    a5:{label:'A5 · 148 × 210 mm',w:148,h:210},
    a5l:{label:'A5 가로 · 210 × 148 mm',w:210,h:148},
    b5:{label:'B5 · 182 × 257 mm',w:182,h:257},
    b5l:{label:'B5 가로 · 257 × 182 mm',w:257,h:182},
    dl:{label:'DL · 100 × 210 mm',w:100,h:210},
    business:{label:'명함 · 90 × 50 mm',w:90,h:50},
    custom:{label:'직접 입력',w:null,h:null}
  });

  const PRODUCT_DEFAULTS=Object.freeze({
    flyer:{size:'a4',trimW:210,trimH:297,bleed:3,safeZone:10},
    invitation:{size:'a5',trimW:148,trimH:210,bleed:3,safeZone:10},
    leaflet:{size:'a4l',trimW:297,trimH:210,foldType:'3roll',gutterMargin:3,bleed:3,safeZone:10},
    cover:{size:'a5',trimW:148,trimH:210,paperType:'mojo80',pageCount:100,spine:5,hasWing:false,wingW:DEFAULT_WING_MM,bleed:3,safeZone:10},
    booklet:{size:'a5',trimW:148,trimH:210,bookletPages:8,paperType:'mojo80',bleed:3,safeZone:10}
  });

  let guardBusy=false;
  let booted=false;
  let lastWingMm=DEFAULT_WING_MM;

  function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
  function checker(){
    try{
      if(typeof PrintChecker!=='undefined')return PrintChecker;
    }catch(_){}
    return window.PrintChecker||null;
  }

  function currentProduct(){return checker()?.getState?.()?.product||null;}
  function renderedSpecReady(){return Boolean($('trimW')&&$('trimH')&&$('bleed')&&$('safeZone'));}

  function optionHtml(selected){
    return Object.entries(SIZE_PRESETS).map(([key,item])=>`<option value="${key}" ${key===selected?'selected':''}>${item.label}</option>`).join('');
  }

  function ensureSizePreset(defaultKey){
    const form=$('specForm');
    if(!form||!renderedSpecReady())return null;
    let select=$('printSizePreset');
    if(select)return select;
    const wrap=document.createElement('div');
    wrap.className='spec-field pc-size-preset';
    wrap.dataset.printSizePreset='1';
    wrap.innerHTML=`<label class="spec-label" for="printSizePreset">완성 크기</label><select class="spec-input spec-select" id="printSizePreset">${optionHtml(defaultKey)}</select>`;
    form.prepend(wrap);
    select=$('printSizePreset');
    select?.addEventListener('change',()=>{
      const preset=SIZE_PRESETS[select.value];
      if(!preset||preset.w===null)return;
      $('trimW').value=String(preset.w);
      $('trimH').value=String(preset.h);
      notifyCore();
    });
    return select;
  }

  function assign(id,value){
    const node=$(id);
    if(!node||value===undefined||value===null)return;
    if(node.type==='checkbox')node.checked=Boolean(value);
    else node.value=String(value);
  }

  function notifyCore(){
    const form=$('specForm');
    if(!form)return;
    form.dispatchEvent(new Event('input',{bubbles:true}));
    form.dispatchEvent(new Event('change',{bubbles:true}));
  }

  function refreshPreviewDimensions(){
    try{window.PrintCheckerLiveDimensions?.sync?.();}catch(_){}
    try{window.PrintCheckerCoverLiveDimensions?.sync?.();}catch(_){}
  }

  function syncWingControls({focus=false,notify=false}={}){
    const toggle=$('hasWing');
    const group=$('wingWGroup');
    const input=$('wingW');
    if(!toggle||!group||!input)return false;

    const enabled=Boolean(toggle.checked);
    const numeric=Number(input.value);
    if(Number.isFinite(numeric)&&numeric>0)lastWingMm=numeric;
    if(enabled&&input.value==='')input.value=String(lastWingMm||DEFAULT_WING_MM);

    group.hidden=!enabled;
    group.dataset.wingEnabled=enabled?'1':'0';
    group.setAttribute('aria-hidden',enabled?'false':'true');
    input.disabled=!enabled;
    input.setAttribute('aria-disabled',enabled?'false':'true');
    input.setAttribute('aria-label','날개 폭');
    input.placeholder=String(DEFAULT_WING_MM);

    let label=group.querySelector('.pc-wing-label');
    if(!label){
      label=document.createElement('label');
      label.className='pc-wing-label';
      label.htmlFor='wingW';
      label.textContent='날개 폭';
      group.prepend(label);
    }

    document.documentElement.dataset.printCheckerCoverWing=enabled?'enabled':'disabled';
    if(notify)notifyCore();
    refreshPreviewDimensions();
    if(enabled&&focus)requestAnimationFrame(()=>input.focus());
    return true;
  }

  function bindWingControls(){
    const toggle=$('hasWing');
    const input=$('wingW');
    if(!toggle||!input)return false;
    if(toggle.dataset.wingControlsBound!=='1'){
      toggle.dataset.wingControlsBound='1';
      toggle.addEventListener('change',()=>syncWingControls({focus:toggle.checked,notify:true}));
    }
    if(input.dataset.wingControlsBound!=='1'){
      input.dataset.wingControlsBound='1';
      input.addEventListener('input',()=>{
        const value=Number(input.value);
        if(Number.isFinite(value)&&value>0)lastWingMm=value;
        refreshPreviewDimensions();
      });
      input.addEventListener('change',()=>{
        const value=Number(input.value);
        if(Number.isFinite(value)&&value>0)lastWingMm=value;
        notifyCore();
        refreshPreviewDimensions();
      });
    }
    return syncWingControls();
  }

  function matchingPreset(){
    const width=Number($('trimW')?.value||0);
    const height=Number($('trimH')?.value||0);
    const match=Object.entries(SIZE_PRESETS).find(([,item])=>item.w!==null&&Math.abs(item.w-width)<0.01&&Math.abs(item.h-height)<0.01);
    return match?.[0]||'custom';
  }

  function bindManualSize(){
    ['trimW','trimH'].forEach(id=>{
      const node=$(id);
      if(!node||node.dataset.sizePresetBound==='1')return;
      node.dataset.sizePresetBound='1';
      node.addEventListener('input',()=>{
        const preset=$('printSizePreset');
        if(preset)preset.value=matchingPreset();
      });
    });
  }

  function seedProduct(product,{force=true}={}){
    const defaults=PRODUCT_DEFAULTS[product];
    const form=$('specForm');
    if(!defaults||!form||!renderedSpecReady())return false;
    const preset=ensureSizePreset(defaults.size);
    if(!preset)return false;
    if(force)preset.value=defaults.size;
    Object.entries(defaults).forEach(([key,value])=>{
      if(key==='size')return;
      const node=$(key);
      if(!node)return;
      if(force||node.value===''||node.value===undefined)assign(key,value);
    });
    const spine=$('spine');
    if(spine)delete spine.dataset.manual;
    bindManualSize();
    bindWingControls();
    notifyCore();
    preset.value=matchingPreset();
    refreshPreviewDimensions();
    document.documentElement.dataset.printCheckerDefaultsLive='ready';
    document.documentElement.dataset.printCheckerDefaultProduct=product;
    return true;
  }

  async function waitForCore(timeoutMs=1600){
    const deadline=Date.now()+timeoutMs;
    while(Date.now()<deadline){
      if(checker()?.selectProduct&&document.querySelector('#productGrid .product-card'))return true;
      await sleep(20);
    }
    return false;
  }

  async function ensureRenderedProduct(product,timeoutMs=900){
    const core=checker();
    if(!core?.selectProduct)return false;
    if(currentProduct()!==product||!renderedSpecReady())core.selectProduct(product,{syncUrl:false});
    const deadline=Date.now()+timeoutMs;
    while(Date.now()<deadline){
      if(currentProduct()===product&&renderedSpecReady())return true;
      await sleep(15);
    }
    return currentProduct()===product&&renderedSpecReady();
  }

  async function seedProductAsync(product,{force=true}={}){
    if(!(await ensureRenderedProduct(product)))return false;
    return seedProduct(product,{force});
  }

  async function seedCurrent(force=true){
    const product=currentProduct();
    return product?seedProductAsync(product,{force}):false;
  }

  async function guardedRun(){
    if(guardBusy)return;
    guardBusy=true;
    const button=$('runBtn');
    if(button)button.disabled=true;
    try{
      if(!await window.PrintCheckerDuplexUpload?.run?.())checker()?.runCheck?.();
      await window.PrintCheckerContentPreflight?.checkOnServer?.();
    }finally{
      guardBusy=false;
      if(button)button.disabled=false;
    }
  }

  function bindRunGuard(){
    document.addEventListener('click',event=>{
      const run=event.target.closest?.('#runBtn');
      if(!run)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      guardedRun();
    },true);
  }

  function bindProductAndReset(){
    document.addEventListener('click',event=>{
      if(event.target.closest?.('.product-card'))setTimeout(()=>seedCurrent(true),0);
      if(event.target.closest?.('#resetBtn'))setTimeout(()=>seedProductAsync('flyer',{force:true}),0);
    });
  }

  async function boot(){
    if(booted)return;
    booted=true;

    bindRunGuard();
    bindProductAndReset();
    if(!(await waitForCore())){
      booted=false;
      console.warn('[print-checker] core did not become ready for default spec seeding');
      return;
    }
    const product=currentProduct()||'flyer';
    if(!(await seedProductAsync(product,{force:true}))){
      booted=false;
      console.warn('[print-checker] default spec fields did not render');
      return;
    }
    // 주소로 바로 연 인쇄물도 카드를 눌러 고른 것과 같은 상태로 맞춘다.
    // 이 단계가 빠지면 리플렛의 ‘쪽 배치 보기’ 단추가 나오지 않는다.
    window.PrintCheckerProductTransition?.stabilize?.(currentProduct(),{seed:false});
  }

  window.PrintCheckerDefaultsLive=Object.freeze({
    sizePresets:SIZE_PRESETS,
    productDefaults:PRODUCT_DEFAULTS,
    checker,
    renderedSpecReady,
    waitForCore,
    ensureRenderedProduct,
    seedProduct,
    seedProductAsync,
    matchingPreset,
    syncWingControls,
    guardedRun,
    stage:'print-checker-defaults-live-v3-approved-only'
  });

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{boot();},{once:true});
  else setTimeout(()=>{boot();},0);
})();
