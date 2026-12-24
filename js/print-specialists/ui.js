// Shared accessible workspace for three print-only tools. No document editor or AI calls.
(function(){
  'use strict';
  if(window.PrintSpecialistUi)return;
  const modules=new Map();
  const $=id=>document.getElementById(id);
  function loadScript(src,check,integrity=''){
    if(check())return Promise.resolve();
    return new Promise((resolve,reject)=>{
      let script=[...document.scripts].find(item=>item.src===new URL(src,location.href).href);
      const done=()=>check()?resolve():reject(new Error('필요한 처리 라이브러리를 불러오지 못했습니다.'));
      if(script){script.addEventListener('load',done,{once:true});script.addEventListener('error',reject,{once:true});return;}
      script=document.createElement('script');script.src=src;script.async=true;script.onload=done;
      if(integrity){script.integrity=integrity;script.crossOrigin='anonymous';}
      // 실패한 태그를 남기면 다시 눌렀을 때 끝나지 않는 대기에 빠진다.
      script.onerror=()=>{script.remove();reject(new Error('라이브러리 연결에 실패했습니다. 인터넷 연결을 확인하세요.'));};
      document.head.appendChild(script);
    });
  }
  function library(name){
    if(name==='pdf')return loadScript('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',()=>!!window.PDFLib);
    // SheetJS는 npm에 0.18.5까지만 올렸다. 그 뒤 보안 수정판을 그대로 옮겨 올린 꾸러미를 파일 지문과 함께 쓴다.
    if(name==='xlsx')return loadScript('https://cdn.jsdelivr.net/npm/@e965/xlsx@0.20.3/dist/xlsx.full.min.js',()=>!!window.XLSX,'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT');
    if(name==='qr')return loadScript('https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js',()=>typeof window.QRCode==='function');
    if(name==='pdfjs')return loadScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',()=>!!window.pdfjsLib)
      .then(()=>{window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';});
    return Promise.reject(new Error('지원하지 않는 라이브러리'));
  }
  // 엑셀 명단의 첫 시트를 화면에 보이는 글자 그대로 읽는다. 날짜는 숫자로, 긴 번호는 1.23E+12로 바뀌지 않게 한다.
  async function readSheet(file){
    await library('xlsx');
    const book=window.XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
    const sheet=book.Sheets[book.SheetNames[0]];
    Object.keys(sheet).forEach(key=>{
      const cell=sheet[key];
      if(cell?.t==='n'&&Number.isInteger(cell.v)&&/E\+/i.test(cell.w||''))cell.w=String(cell.v);
    });
    return window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
  }
  function installStyles(){
    if($('printSpecialistStyle'))return;
    const style=document.createElement('style');style.id='printSpecialistStyle';
    // 작업 화면의 공통 단추 규칙보다 앞서도록 창의 id로 범위를 묶는다.
    style.textContent=[
      '#printSpecialistOverlay{position:fixed;inset:0;display:none;align-items:center;justify-content:center;z-index:30000;padding:16px;background:rgba(12,27,44,.6);font-family:Pretendard,"Noto Sans KR",sans-serif;color:#0f172a}',
      '#printSpecialistOverlay.open{display:flex}#printSpecialistOverlay .ps-dialog{width:min(960px,100%);max-height:94vh;overflow:auto;background:#fff;border-radius:16px}',
      '#printSpecialistOverlay .ps-head{position:sticky;top:0;z-index:1;background:#fff;border-bottom:1px solid #d8e1ea;padding:18px 24px;display:flex;align-items:center;justify-content:space-between;gap:16px}',
      '#printSpecialistOverlay .ps-head h2{font-size:20px;font-weight:700;letter-spacing:-.3px;margin:0}#printSpecialistOverlay .ps-head p{font-size:13px;color:#516173;margin:4px 0 0}',
      '#printSpecialistOverlay button{min-height:42px;padding:9px 16px;border:1px solid #cbd6e0;border-radius:9px;background:#fff;color:#0f172a;font:600 14px/1.35 inherit;font-family:inherit;cursor:pointer;flex:none}#printSpecialistOverlay button:hover:not(:disabled){border-color:#8fa3b5}#printSpecialistOverlay button:disabled{opacity:.5;cursor:default}',
      '#printSpecialistOverlay .ps-btn{background:#0f766e;border-color:#0f766e;color:#fff;font-weight:700}#printSpecialistOverlay .ps-btn:hover:not(:disabled){background:#0b5c55;border-color:#0b5c55}',
      '#printSpecialistOverlay .ps-btn.secondary{background:#fff;border-color:#cbd6e0;color:#0f172a}',
      '#printSpecialistOverlay .ps-body{padding:22px 24px 24px;font-size:13px}#printSpecialistOverlay .ps-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}#printSpecialistOverlay .ps-fields label{font-size:13px;font-weight:600;color:#0f172a;display:grid;gap:6px;align-content:start}',
      '#printSpecialistOverlay :is(input,select){width:100%;box-sizing:border-box;min-height:42px;padding:8px 11px;border:1px solid #cbd6e0;border-radius:9px;font:inherit;font-weight:500;background:#fff;color:#0f172a}',
      '#printSpecialistOverlay input[type=checkbox]{width:18px;height:18px;min-height:0;accent-color:#0f766e}#printSpecialistOverlay input[type=color]{padding:4px}#printSpecialistOverlay .ps-fields .wide{grid-column:1/-1}',
      '#printSpecialistOverlay :is(.ps-help,.ps-note){font-size:13px;line-height:1.7;color:#516173;margin:14px 0;word-break:keep-all}#printSpecialistOverlay .ps-note{font-size:12.5px}#printSpecialistOverlay .ps-actions{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}',
      '#printSpecialistOverlay .ps-status{font-size:13px;color:#0f766e;min-height:21px;white-space:pre-wrap}#printSpecialistOverlay .ps-status.error{color:#b42318}#printSpecialistOverlay .ps-preview{width:100%;min-height:130px;background:#e9eff4;border:1px solid #d8e1ea;border-radius:12px;overflow:auto;display:grid;place-items:center;padding:14px;box-sizing:border-box}',
      '#printSpecialistOverlay .ps-preview canvas{max-width:100%;height:auto;background:#fff;box-shadow:0 2px 10px rgba(15,23,42,.16)}',
      '@media(max-width:650px){#printSpecialistOverlay{padding:0}#printSpecialistOverlay .ps-dialog{max-height:100%;height:100%;border-radius:0}#printSpecialistOverlay .ps-fields{grid-template-columns:repeat(2,minmax(0,1fr))}#printSpecialistOverlay .ps-body,#printSpecialistOverlay .ps-head{padding:16px}#printSpecialistOverlay .ps-head h2{font-size:18px}}'
    ].join('');
    document.head.appendChild(style);
  }
  function mount(){
    installStyles();let overlay=$('printSpecialistOverlay');if(overlay)return overlay;
    overlay=document.createElement('div');overlay.id='printSpecialistOverlay';overlay.className='ps-overlay';
    overlay.innerHTML='<div class="ps-dialog" role="dialog" aria-modal="true" aria-labelledby="psTitle"><header class="ps-head"><div><h2 id="psTitle"></h2><p id="psSub"></p></div><button type="button" class="ps-close" id="psClose">닫기 ×</button></header><div class="ps-body" id="psBody"></div></div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click',event=>{if(event.target===overlay)close();});
    $('psClose').addEventListener('click',close);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&overlay.classList.contains('open'))close();});
    return overlay;
  }
  function close(){const element=$('printSpecialistOverlay');element?.classList.remove('open');element?.removeAttribute('data-active-tool');}
  function open(id){
    const tool=modules.get(id);if(!tool)throw new Error('등록되지 않은 작업입니다.');
    const overlay=mount();$('psTitle').textContent=tool.title;$('psSub').textContent=tool.description;
    $('psBody').innerHTML=tool.markup;$('psBody').scrollTop=0;
    overlay.dataset.activeTool=id;overlay.classList.add('open');
    tool.bind($('psBody'),{library,readSheet,download,setStatus,close,mm:mm=>mm*72/25.4});
    $('psClose').focus();
  }
  function setStatus(body,message,error=false){const status=body.querySelector('.ps-status');if(status){status.textContent=message;status.classList.toggle('error',error);}}
  function download(data,filename,mime='application/pdf'){
    const blob=data instanceof Blob?data:new Blob([data],{type:mime});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),20000);
  }
  function register(id,tool){modules.set(id,tool);}
  // 창을 처음 열 때 꾸밈이 늦게 붙어 깜빡이지 않도록 미리 넣어 둔다.
  installStyles();
  window.PrintSpecialistUi=Object.freeze({register,open,close,library,readSheet,download,setStatus,mm:mm=>mm*72/25.4});
})();