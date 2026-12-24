(function(){
  'use strict';
  if(window.__programStudioUiV2)return;
  window.__programStudioUiV2=true;

  const path=(location.pathname||'/').replace(/\/+$/,'')||'/';
  const surface=(()=>{
    if(path==='/'||path==='/index.html')return 'home';
    if(path.endsWith('/login')||path.endsWith('/login.html'))return 'auth';
    if(path.endsWith('/admin')||path.endsWith('/admin.html'))return 'admin';
    if(path.endsWith('/approval-waiting')||path.endsWith('/approval-waiting.html'))return 'approval';
    if(['/guide','/guide.html','/terms','/terms.html','/privacy','/privacy.html'].some(item=>path.endsWith(item)))return 'legal';
    if(path.includes('/pdf-editor'))return 'pdf-editor';
    if(path.includes('/pdf-suite'))return 'pdf-suite';
    if(path.includes('/print-checker'))return 'print-checker';
    if(path.includes('/ai-design-maker'))return 'ai-design-maker';
    return 'general';
  })();
  document.documentElement.classList.add('ps-ui-v2');
  document.documentElement.dataset.programSurface=surface;

  const TOOLS=[
    {id:'ai-design-maker',name:'표지 디자인 제작',description:'앞표지 · 뒷표지 · 책등 · AI 디자인 · 인쇄용 PDF',icon:'M3.5 5h7.5v14H3.5zM13 5h7.5v14H13zM15.5 9h2.5',url:'/ai-design-maker/'},
    {id:'smart-print-layout',name:'스마트 인쇄배치',description:'명함 · 쿠폰 · 자동배치 · 양면',icon:'M4 4h7v5H4zM13 4h7v5h-7zM4 11h7v5H4zM13 11h7v5h-7zM4 20h16',url:'/smart-print-layout/'},
    {id:'pdf-editor',name:'PDF N-UP 배치',description:'한 면에 여러 페이지 · 반복 배치',icon:'M4 3.5h16v17H4zM7 6.5h4v5H7zM13 6.5h4v5h-4zM7 13h4v5H7zM13 13h4v5h-4z',url:'/pdf-editor/?app=layout'},
    {id:'pdf-booklet',name:'PDF 소책자·중철 배치',description:'중철 순서 · 책 크기 · 재단선 · 쪽번호',icon:'M12 6v14M12 6C9.5 4.5 6.5 4.3 3.5 4.8v13.7c3-.5 6-.3 8.5 1.5 2.5-1.8 5.5-2 8.5-1.5V4.8C17.5 4.3 14.5 4.5 12 6',url:'/pdf-editor/?app=booklet'},
    {id:'pdf-editor-advanced',name:'PDF편집',description:'자르기 · 크기 · 회전 · 문서 인쇄 검토',icon:'M7 2.5V17h14.5M2.5 7H17v14.5',url:'/pdf-editor-advanced/'},
    {id:'pdf-suite',name:'PDF 유틸리티',description:'합치기 · 나누기 · 변환 · 검사 · 암호',icon:'M3.5 7.5h13M13 4l3.5 3.5L13 11M20.5 16.5h-13M11 13l-3.5 3.5L11 20',url:'/pdf-suite/'},
    {id:'print-checker',name:'인쇄파일 검토',description:'표지 · 전단 · 도련 · 안전영역 확인',icon:'M5 3.5h14v17H5zM8.5 12.5l2.5 2.5 4.5-5.5',url:'/print-checker/'}
  ];

  function onReady(fn){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fn,{once:true});
    else fn();
  }

  function ensureToast(){
    let toast=document.getElementById('psUiToast');
    if(toast)return toast;
    toast=document.createElement('div');
    toast.id='psUiToast';
    toast.className='ps-ui-toast';
    toast.setAttribute('role','status');
    toast.setAttribute('aria-live','polite');
    document.body.appendChild(toast);
    return toast;
  }

  let toastTimer=0;
  function toast(message){
    const node=ensureToast();
    node.textContent=message;
    node.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>node.classList.remove('show'),1500);
  }

  function loadEnhancement(id,src,ready,message){
    if(document.getElementById(id)||ready())return;
    const script=document.createElement('script');
    script.id=id;
    script.src=src;
    script.async=false;
    script.addEventListener('error',()=>toast(message));
    document.head.appendChild(script);
  }

  function loadSurfaceEnhancements(){
    if(['auth','approval','legal'].includes(surface)){
      loadEnhancement('programStudioPhase6Script','/js/surface-polish-v3.js?v=20261224-2',()=>Boolean(window.__programStudioPhase6),'화면 접근성 개선 기능을 불러오지 못했습니다.');
    }
    if(surface==='admin'){
      loadEnhancement('adminWorkflowV2Script','/js/admin-workflow-v2.js?v=20261224-2',()=>Boolean(window.__adminWorkflowApprovedOnlyV1),'관리자 편의 기능을 불러오지 못했습니다.');
    }
  }

  let palette=null;
  let paletteInput=null;
  let paletteItems=[];
  let activeIndex=0;
  let paletteReturnFocus=null;

  function renderPalette(query=''){
    if(!palette)return;
    const list=palette.querySelector('.ps-command-list');
    const normalized=String(query||'').trim().toLowerCase();
    const filtered=TOOLS.filter(item=>`${item.name} ${item.description}`.toLowerCase().includes(normalized));
    list.innerHTML='';
    paletteItems=[];
    activeIndex=0;
    if(!filtered.length){
      const empty=document.createElement('div');
      empty.className='ps-command-empty';
      empty.textContent='일치하는 프로그램이 없습니다.';
      list.appendChild(empty);
      return;
    }
    filtered.forEach((item,index)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='ps-command-item'+(index===0?' active':'');
      button.innerHTML=`<span class="ps-command-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${item.icon}"/></svg></span><span class="ps-command-copy"><strong>${item.name}</strong><span>${item.description}</span></span><span class="ps-command-arrow" aria-hidden="true">→</span>`;
      button.addEventListener('click',()=>location.href=item.url);
      list.appendChild(button);
      paletteItems.push(button);
    });
  }

  function syncPaletteActive(){
    paletteItems.forEach((item,index)=>item.classList.toggle('active',index===activeIndex));
    paletteItems[activeIndex]?.scrollIntoView({block:'nearest'});
  }

  function closePalette(){
    if(!palette)return;
    palette.classList.remove('open');
    document.body.classList.remove('ps-command-open');
    paletteReturnFocus?.focus();
  }

  function openPalette(){
    ensurePalette();
    paletteReturnFocus=document.activeElement;
    palette.classList.add('open');
    document.body.classList.add('ps-command-open');
    paletteInput.value='';
    renderPalette('');
    requestAnimationFrame(()=>paletteInput.focus());
  }

  function ensurePalette(){
    if(palette)return palette;
    palette=document.createElement('div');
    palette.className='ps-command-backdrop';
    palette.id='psCommandPalette';
    palette.setAttribute('role','dialog');
    palette.setAttribute('aria-modal','true');
    palette.setAttribute('aria-label','프로그램 빠른 실행');
    palette.innerHTML='<div class="ps-command-dialog"><div class="ps-command-head"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg><input class="ps-command-input" aria-label="프로그램 검색" placeholder="프로그램 이름이나 작업을 검색하세요"><button class="ps-command-close" type="button" aria-label="닫기">×</button></div>'+(surface==='home'?'':'<p class="ps-command-hint">다른 프로그램으로 옮기기 전에 지금 작업을 저장하세요.</p>')+'<div class="ps-command-list"></div></div>';
    document.body.appendChild(palette);
    paletteInput=palette.querySelector('.ps-command-input');
    paletteInput.addEventListener('input',()=>renderPalette(paletteInput.value));
    paletteInput.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'&&paletteItems.length){event.preventDefault();activeIndex=(activeIndex+1)%paletteItems.length;syncPaletteActive();}
      else if(event.key==='ArrowUp'&&paletteItems.length){event.preventDefault();activeIndex=(activeIndex-1+paletteItems.length)%paletteItems.length;syncPaletteActive();}
      else if(event.key==='Enter'&&paletteItems.length){event.preventDefault();paletteItems[activeIndex].click();}
      else if(event.key==='Escape'){event.preventDefault();closePalette();}
    });
    palette.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();closePalette();}
      if(event.key!=='Tab')return;
      const focusable=[...palette.querySelectorAll('input,button')].filter(el=>!el.disabled);
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    });
    palette.querySelector('.ps-command-close').addEventListener('click',closePalette);
    palette.addEventListener('click',event=>{if(event.target===palette)closePalette();});
    renderPalette('');
    return palette;
  }

  function isEditableTarget(target){
    if(!(target instanceof Element))return false;
    return Boolean(target.closest('input,textarea,select,[contenteditable="true"],[contenteditable=""]'));
  }

  function mountCommandTrigger(){
    if(surface!=='home')return;
    const host=document.querySelector('.topbar-right,.nav-right');
    if(!host||host.querySelector('.ps-command-trigger'))return;
    const button=document.createElement('button');
    button.type='button';
    button.className='ps-command-trigger ps-tool-switch ps-home-quick-launch';
    button.innerHTML='<span class="ps-quick-launch-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.8" cy="10.8" r="6.3"></circle><path d="m16 16 4.5 4.5"></path></svg></span><span class="ps-quick-launch-label">빠른 실행</span><kbd aria-hidden="true">Ctrl K</kbd>';
    button.setAttribute('aria-label','프로그램 빠른 실행 열기 (Ctrl+K)');
    button.title='빠른 실행 (Ctrl+K)';
    button.addEventListener('click',openPalette);
    host.insertBefore(button,host.firstChild);
  }

  function mountGlobalKeys(){
    document.addEventListener('keydown',event=>{
      if((event.ctrlKey||event.metaKey)&&String(event.key).toLowerCase()==='k'){
        if(surface!=='home'&&isEditableTarget(event.target))return;
        event.preventDefault();
        if(palette?.classList.contains('open'))closePalette();else openPalette();
      }else if(event.key==='Escape'&&palette?.classList.contains('open'))closePalette();
    });
  }

  function mountSkipLink(){
    if(['auth','approval'].includes(surface)||document.querySelector('.ps-global-skip-link'))return;
    const target=document.querySelector('main,.content,.workspace,.editor-main');
    if(!target)return;
    target.id=target.id||'programStudioMain';
    if(!target.hasAttribute('tabindex'))target.tabIndex=-1;
    const link=document.createElement('a');
    link.className='ps-global-skip-link';
    link.href=`#${target.id}`;
    link.textContent='본문으로 바로가기';
    document.body.insertBefore(link,document.body.firstChild);
  }

  function mountWorkspace(){
    const current=TOOLS.find(tool=>path===tool.url.slice(0,-1)||path===tool.url+'index.html');
    if(!current||window.self!==window.top)return;
    try{
      const stored=JSON.parse(localStorage.getItem('ps-recent-tools')||'[]');
      const recent=Array.isArray(stored)?stored.filter(id=>TOOLS.some(tool=>tool.id===id)):[];
      localStorage.setItem('ps-recent-tools',JSON.stringify([current.id,...recent.filter(id=>id!==current.id)].slice(0,6)));
    }catch(_){}
  }

  onReady(()=>{
    loadSurfaceEnhancements();
    mountWorkspace();
    mountCommandTrigger();
    mountGlobalKeys();
    mountSkipLink();
  });

  window.ProgramStudioUI=Object.freeze({surface,openPalette,closePalette});
})();
