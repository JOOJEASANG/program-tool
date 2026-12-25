/* Design Bleed Enhancer – upload-first print finishing, no AI design generation. */
(() => {
  'use strict';
  if (window.__designBleedEnhancerV1) return;
  window.__designBleedEnhancerV1 = true;

  const $ = id => document.getElementById(id);
  const MM_PER_PT = 25.4 / 72;
  const ALLOWED = /\.(pdf|jpe?g|png|webp)$/i;
  const MAX_BYTES = 100 * 1024 * 1024;
  const DIRECT_BYTES = 20 * 1024 * 1024;
  const PAPER = {
    a3:[297,420], a4:[210,297], a5:[148,210], b5:[182,257], card:[105,148]
  };
  const MIME = {pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
  const state = {
    file:null, sourcePdf:null, sourceImage:null, originalSize:null,
    resultPdf:null, resultBlob:null, pages:0, loading:false, preparing:false,
    actionId:0, sourceEpoch:0, processingTicket:null, renderQueue:Promise.resolve(), resultSettings:null,
    originalDpi:null, edgeSide:'top'
  };

  function status(message, type='') {
    const el=$('statusText');
    el.textContent=message;
    el.className='status'+(type?' '+type:'');
  }
  const mm = value => Number(value).toFixed(1);
  const readNumber = id => Number($(id).value);
  const isPdf = file => /\.pdf$/i.test(file?.name||'');
  const fileExt = file => String(file?.name||'').split('.').pop().toLowerCase();
  const fileLabel = file => String(file?.name||'').replace(/\.(pdf|jpe?g|png|webp)$/i,'');
  function ensurePdfJs() {
    if (!window.pdfjsLib?.getDocument) throw new Error('PDF 미리보기 엔진을 불러오지 못했습니다. 새로고침해 주세요.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    return window.pdfjsLib;
  }
  async function destroy(doc) {
    if (!doc) return;
    try {await doc.destroy();} catch (_) {}
  }
  function settings() {
    return {
      trim_width_mm:readNumber('trimWidth'),
      trim_height_mm:readNumber('trimHeight'),
      bleed_mm:readNumber('bleedMm'),
      edge_mode:$('edgeMode').value,
      fit_mode:$('fitMode').value,
      ai_quality:$('aiQuality').value,
      ai_side:$('aiSide').value,
      ai_direction:$('aiDirection').value.trim()
    };
  }
  function hasSize(s) {
    return Number.isFinite(s.trim_width_mm) && Number.isFinite(s.trim_height_mm) &&
      s.trim_width_mm>=10 && s.trim_width_mm<=1500 &&
      s.trim_height_mm>=10 && s.trim_height_mm<=1500 &&
      s.bleed_mm>=1 && s.bleed_mm<=10;
  }
  function isValid() {
    const s=settings();
    return state.file && hasSize(s) &&
      (s.edge_mode!=='ai' || (state.pages<=2 && s.ai_direction.length<=200 && $('aiConsent').checked));
  }
  function ready() {
    $('processBtn').disabled=!isValid()||state.loading||state.preparing;
    $('saveBtn').disabled=!state.resultBlob||state.loading||state.preparing||!$('confirmCheck').checked;
    $('confirmCheck').disabled=!state.resultBlob||state.preparing;
  }
  function syncAiOptions() {
    const active=$('edgeMode').value==='ai';
    $('aiBleedOptions').hidden=!active;
    $('processBtn').textContent=active?'AI로 도련 만들기':'도련 만들기';
    if(active&&state.file&&state.pages>2){
      status('AI는 2쪽까지만 쓸 수 있습니다. 다른 방법을 고르거나 PDF를 나눠 올려 주세요.','error');
    } else if(active && !($('aiConsent')?.checked)) {
      status('위의 동의 칸을 선택하면 만들 수 있습니다.');
    }
  }
  function sizeSummary() {
    const s=settings();
    if (!state.file || !hasSize(s)) {
      $('outputSize').textContent=state.file?'완성 크기를 확인해 주세요.':'파일을 올려 주세요.';
      return;
    }
    const w=s.trim_width_mm+s.bleed_mm*2, h=s.trim_height_mm+s.bleed_mm*2;
    $('outputSize').textContent='완성 '+mm(s.trim_width_mm)+' × '+mm(s.trim_height_mm)+
      'mm, 도련을 넣으면 '+mm(w)+' × '+mm(h)+'mm';
    const original=state.originalSize;
    const actualRatio=original?.[0]/original?.[1], targetRatio=s.trim_width_mm/s.trim_height_mm;
    if (original && Math.abs(actualRatio/targetRatio-1)>0.012) {
      $('fitWarning').textContent=$('fitMode').value==='contain'
        ? '원본과 완성 크기의 비율이 달라 흰 여백이 생길 수 있습니다. 결과를 확인하세요.'
        : '원본과 완성 크기의 비율이 달라 일부가 잘릴 수 있습니다. 재단선 가까이 있는 글자와 로고를 확인하세요.';
    } else {
      $('fitWarning').textContent=s.edge_mode==='ai'
        ? 'AI가 그린 부분은 가장자리 확인에서 꼭 크게 확인하세요.'
        : '글자나 얼굴이 가장자리에 걸려 있으면 어색할 수 있습니다. 그럴 때는 AI로 이어 그리기를 써 보세요.';
    }
  }
  function setReview(lines) {
    $('reviewText').replaceChildren(...lines.map(line=>{
      const item=document.createElement('li');item.textContent=line;return item;
    }));
  }
  // 오른쪽의 ‘가장자리 확인’ 칸은 결과가 있을 때만 연다.
  function openInspector(open) {
    $('studio').classList.toggle('is-checking',open);
    $('edgeJumpBtn').setAttribute('aria-pressed',String(open));
  }
  function invalidateResult() {
    state.actionId+=1;
    state.resultBlob=null;
    state.resultSettings=null;
    $('confirmCheck').checked=false;
    setReview(['도련을 만들면 실제 치수와 주의할 점을 알려 드립니다.']);
    $('afterEmpty').hidden=false;
    $('edgeJumpBtn').disabled=true;openInspector(false);
    clearEdgeInspector();
    const prior=state.resultPdf;state.resultPdf=null;
    void destroy(prior);
    const canvas=$('afterCanvas');canvas.width=canvas.height=1;
    sizeSummary();
    ready();
  }
  function reset() {
    state.actionId+=1;
    state.sourceEpoch+=1;
    state.processingTicket=null;
    state.file=null;
    state.originalSize=null;
    state.originalDpi=null;
    const source=state.sourcePdf;
    const result=state.resultPdf;
    state.sourcePdf=state.resultPdf=null;
    if(state.sourceImage?.close)state.sourceImage.close();
    state.sourceImage=null;state.resultBlob=null;state.resultSettings=null;
    void destroy(source);void destroy(result);
    state.pages=0;state.loading=false;state.preparing=false;
    $('fileInput').value='';
    $('fileInfo').hidden=true;
    $('fileName').textContent='';
    $('fileMeta').textContent='';
    $('trimWidth').value='';$('trimHeight').value='';
    $('sizePreset').value='source';$('bleedMm').value='3';$('edgeMode').value='mirror';
    $('fitMode').value='contain';$('productType').value='cover';
    $('aiQuality').value='low';$('aiSide').value='all';$('aiDirection').value='';
    $('aiConsent').checked=false;
    $('edgeMode').value='mirror';syncAiOptions();
    $('pageSelect').innerHTML='<option value="1">1</option>';
    $('pageSelect').disabled=true;
    $('beforeEmpty').hidden=false;$('afterEmpty').hidden=false;
    $('beforeCanvas').width=$('beforeCanvas').height=1;
    $('afterCanvas').width=$('afterCanvas').height=1;
    $('confirmCheck').checked=false;
    setReview(['도련을 만들면 실제 치수와 주의할 점을 알려 드립니다.']);
    $('previewZoom').value='1';
    $('guideToggle').checked=true;
    $('edgeJumpBtn').disabled=true;openInspector(false);
    state.edgeSide='top';
    $('edgePosition').value='50';
    document.querySelectorAll('button[data-edge]').forEach(button=>{
      const isTop=button.dataset.edge==='top';
      button.classList.toggle('active',isTop);
      button.setAttribute('aria-pressed',String(isTop));
    });
    clearEdgeInspector();
    sizeSummary();ready();status('파일을 업로드하면 시작할 수 있습니다.');
  }
  function populatePages(n) {
    const select=$('pageSelect');
    select.replaceChildren();
    for(let i=1;i<=n;i++){
      const opt=document.createElement('option');
      opt.value=String(i);opt.textContent=i+' / '+n;select.appendChild(opt);
    }
    select.disabled=n<2;
  }
  async function receiveFile(file) {
    if(!file) return;
    if(!ALLOWED.test(file.name||'')) return status('PDF, JPG, PNG, WEBP 파일만 지원합니다.','error');
    if(!file.size||file.size>MAX_BYTES) return status('파일 크기는 100MB 이하로 올려주세요.','error');
    reset();state.file=file;state.loading=true;ready();const ticket=state.sourceEpoch;
    const current=()=>ticket===state.sourceEpoch&&state.file===file;
    let pendingDoc=null;
    status('원본 크기와 페이지를 확인하는 중입니다.');
    try {
      if (isPdf(file)) {
        const lib=ensurePdfJs();
        const bytes=new Uint8Array(await file.arrayBuffer());
        if(!current())return;
        const doc=await lib.getDocument({data:bytes,isEvalSupported:false,...window.PdfReadOptions}).promise;
        pendingDoc=doc;
        if(!current())return;
        if(doc.numPages<1||doc.numPages>80)throw new Error('PDF는 1~80페이지까지 지원합니다.');
        const p=await doc.getPage(1);
        if(!current())return;
        const viewport=p.getViewport({scale:1});
        state.sourcePdf=doc;pendingDoc=null;
        state.pages=doc.numPages;
        state.originalSize=[viewport.width*MM_PER_PT,viewport.height*MM_PER_PT];
        state.originalDpi=null;
      } else {
        const image=await createImageBitmap(file);
        if(!current()){image.close();return;}
        state.sourceImage=image;
        state.pages=1;
        state.originalSize=[image.width*25.4/300,image.height*25.4/300];
        state.originalDpi=300;
      }
      $('trimWidth').value=state.originalSize[0].toFixed(1);
      $('trimHeight').value=state.originalSize[1].toFixed(1);
      $('sizePreset').value='source';
      $('fileInfo').hidden=false;
      $('fileName').textContent=file.name;
      $('fileMeta').textContent=(file.size/1048576).toFixed(1)+'MB · '+state.pages+
        '쪽 · '+mm(state.originalSize[0])+' × '+mm(state.originalSize[1])+'mm'+(isPdf(file)?'':' (300dpi로 어림)');
      $('beforeEmpty').hidden=true;
      populatePages(state.pages);
      await drawPreviews();
      if(!current())return;
      syncAiOptions();
      status('완성 크기와 도련을 확인한 뒤 만드세요.','success');
    } catch(error){
      if(current()){
        state.file=null;state.pages=0;state.originalSize=null;state.originalDpi=null;
        void destroy(state.sourcePdf);state.sourcePdf=null;
        state.sourceImage?.close?.();state.sourceImage=null;
        $('beforeEmpty').hidden=false;$('fileInfo').hidden=true;$('fileInput').value='';
        populatePages(0);status(error?.message||'원본을 읽지 못했습니다.','error');
      }
    } finally {
      await destroy(pendingDoc);
      if(ticket===state.sourceEpoch){state.loading=false;sizeSummary();ready();}
    }
  }
  // ‘화면 맞춤’은 미리보기 칸 안에 한 쪽이 다 보이는 크기다. 더 키우면 칸 안에서 스크롤한다.
  function previewRoom() {
    const frame=[...document.querySelectorAll('.canvas-frame')].find(node=>node.clientWidth);
    return [Math.max(120,(frame?.clientWidth||700)-44),Math.max(160,(frame?.clientHeight||700)-44)];
  }
  function previewScale(baseWidth,baseHeight) {
    const zoom=Number($('previewZoom')?.value)||1;
    const [roomW,roomH]=previewRoom();
    const fitted=Math.min(roomW/baseWidth,roomH/baseHeight);
    // Limit enormous PDFs and pathological zoom levels to a safe canvas size.
    const safe=Math.min(fitted*zoom,Math.sqrt(7000000/(baseWidth*baseHeight)),3000/Math.max(baseWidth,baseHeight));
    return Math.max(0.001,safe);
  }
  function drawImage(image,canvas) {
    const scale=previewScale(image.width,image.height);
    canvas.width=Math.max(1,Math.round(image.width*scale));
    canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
  }
  async function drawPdf(doc,pageNumber,canvas) {
    const page=await doc.getPage(pageNumber);
    const natural=page.getViewport({scale:1});
    const viewport=page.getViewport({scale:previewScale(natural.width,natural.height)});
    canvas.width=Math.max(1,Math.round(viewport.width));
    canvas.height=Math.max(1,Math.round(viewport.height));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    await page.render({canvasContext:ctx,viewport,background:'#fff'}).promise;
  }
  function guideLines(canvas) {
    if(!state.resultSettings||!canvas.width||!$('guideToggle').checked)return;
    const s=state.resultSettings;
    const totalW=s.trim_width_mm+2*s.bleed_mm;
    const totalH=s.trim_height_mm+2*s.bleed_mm;
    const x=s.bleed_mm/totalW*canvas.width,y=s.bleed_mm/totalH*canvas.height;
    const w=s.trim_width_mm/totalW*canvas.width,h=s.trim_height_mm/totalH*canvas.height;
    const ctx=canvas.getContext('2d');
    ctx.save();
    // Hairline-only guides. They are not part of the exported PDF.
    ctx.lineWidth=0.7;ctx.strokeStyle='#cc6471';ctx.setLineDash([3,5]);
    ctx.strokeRect(.5,.5,canvas.width-1,canvas.height-1);
    ctx.lineWidth=0.85;ctx.strokeStyle='#2563eb';ctx.setLineDash([4,5]);
    ctx.strokeRect(x,y,w,h);
    const safe=readNumber('safetyMm'), sx=safe/totalW*canvas.width,sy=safe/totalH*canvas.height;
    ctx.lineWidth=0.7;ctx.strokeStyle='#0f9488';ctx.setLineDash([3,5]);
    if(w>2*sx&&h>2*sy)ctx.strokeRect(x+sx,y+sy,w-2*sx,h-2*sy);
    const type=$('productType').value;
    const divisions=type==='leaflet2'?2:type==='leaflet3'?3:0;
    if(divisions){
      ctx.setLineDash([3,6]);ctx.strokeStyle='#ad6a13';ctx.lineWidth=0.7;
      for(let i=1;i<divisions;i++){
        const xx=x+w*i/divisions;
        ctx.beginPath();ctx.moveTo(xx,y);ctx.lineTo(xx,y+h);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function clearEdgeInspector() {
    const canvas=$('edgeInspectCanvas');
    if(canvas)canvas.width=canvas.height=1;
    if($('edgeInspectEmpty'))$('edgeInspectEmpty').hidden=false;
    if($('edgeInspectStatus'))$('edgeInspectStatus').textContent='';
    if($('edgeBleedSize'))$('edgeBleedSize').textContent='사방 '+(readNumber('bleedMm')||3)+'mm';
  }
  // Calculate a real physical crop (3mm of newly extended bleed + 12mm
  // inside trim). Unlike CSS scaling an existing small preview, this renders
  // directly from the completed PDF at a much higher sampling density.
  function edgeSampleRect(settings,side,position) {
    const b=settings.bleed_mm;
    const width=settings.trim_width_mm+2*b;
    const height=settings.trim_height_mm+2*b;
    const horizontal=side==='top'||side==='bottom';
    const inner=Math.min(12,(horizontal?settings.trim_height_mm:settings.trim_width_mm)*.25);
    const crossSize=horizontal?width:height;
    const length=Math.min(58,Math.max(8,crossSize-2*b));
    const ratio=Math.max(0,Math.min(100,Number(position)||0))/100;
    const shift=(crossSize-length)*ratio;
    if(horizontal){
      return {x:shift,y:side==='top'?0:height-b-inner,
        w:length,h:b+inner,seam:side==='top'?b:inner,vertical:false};
    }
    return {x:side==='left'?0:width-b-inner,y:shift,
      w:b+inner,h:length,seam:side==='left'?b:inner,vertical:true};
  }
  async function drawEdgeInspector(doc,pageNumber,side,token) {
    if(!doc||!state.resultSettings||token!==state.actionId)return;
    const s=state.resultSettings;
    const crop=edgeSampleRect(s,side,$('edgePosition').value);
    const pdfPage=await doc.getPage(pageNumber);
    if(token!==state.actionId||state.resultPdf!==doc)return;
    const viewport=pdfPage.getViewport({scale:4});
    const pxPerMm=viewport.width/(s.trim_width_mm+2*s.bleed_mm);
    const left=crop.x*pxPerMm, top=crop.y*pxPerMm;
    const scratch=document.createElement('canvas');
    scratch.width=Math.max(1,Math.round(crop.w*pxPerMm));
    scratch.height=Math.max(1,Math.round(crop.h*pxPerMm));
    const ctx=scratch.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,scratch.width,scratch.height);
    await pdfPage.render({canvasContext:ctx,viewport,
      transform:[1,0,0,1,-left,-top],background:'#fff'}).promise;
    if(token!==state.actionId||state.resultPdf!==doc||state.edgeSide!==side)return;
    // One fine seam marker, never a translucent overlay that hides real fill.
    ctx.save();
    ctx.lineWidth=0.8;ctx.strokeStyle='#2563eb';ctx.setLineDash([4,5]);
    const at=crop.seam*pxPerMm;
    ctx.beginPath();
    if(crop.vertical){ctx.moveTo(at,0);ctx.lineTo(at,scratch.height);}
    else{ctx.moveTo(0,at);ctx.lineTo(scratch.width,at);}
    ctx.stroke();ctx.restore();
    const output=$('edgeInspectCanvas');
    if(crop.vertical){
      // Rotate left/right crops for a wide inspection strip.
      output.width=scratch.height;output.height=scratch.width;
      const out=output.getContext('2d',{alpha:false});
      out.translate(output.width,0);out.rotate(Math.PI/2);
      out.drawImage(scratch,0,0);
    }else{
      output.width=scratch.width;output.height=scratch.height;
      output.getContext('2d',{alpha:false}).drawImage(scratch,0,0);
    }
    $('edgeInspectEmpty').hidden=true;
    $('edgeBleedSize').textContent='바깥에 더한 도련 '+s.bleed_mm+'mm';
    const names={top:'위',bottom:'아래',left:'왼쪽',right:'오른쪽'};
    const location=$('edgePosition').selectedOptions[0]?.textContent||'가운데';
    $('edgeInspectStatus').textContent=names[side]+' 가장자리의 '+location+'입니다. 파란 점선이 재단선이고 그 바깥이 도련입니다.'+
      (crop.vertical?' 보기 편하게 옆으로 돌려 놓았습니다.':'');
  }
  function queueEdgeInspector() {
    const token=state.actionId,doc=state.resultPdf,side=state.edgeSide;
    const pageNumber=Math.max(1,Number($('pageSelect').value)||1);
    if(!doc){clearEdgeInspector();return Promise.resolve();}
    state.renderQueue=state.renderQueue.catch(()=>{}).then(()=>
      drawEdgeInspector(doc,pageNumber,side,token)
    );
    return state.renderQueue.catch(error=>{
      if(token===state.actionId) $('edgeInspectStatus').textContent='가장자리를 그리지 못했습니다: '+error.message;
    });
  }
  function setEdgeSide(side) {
    if(!['top','bottom','left','right'].includes(side))return;
    state.edgeSide=side;
    document.querySelectorAll('button[data-edge]').forEach(button=>{
      const active=button.dataset.edge===side;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    void queueEdgeInspector();
  }
  function drawPreviews() {
    const pageNumber=Math.max(1,Math.min(state.pages||1,Number($('pageSelect').value||1)));
    const source=state.sourcePdf, result=state.resultPdf, image=state.sourceImage;
    const token=state.actionId,side=state.edgeSide;
    const run=async()=>{
      if(token!==state.actionId)return;
      if(source) await drawPdf(source,pageNumber,$('beforeCanvas'));
      else if(image) drawImage(image,$('beforeCanvas'));
      if(token!==state.actionId)return;
      if(result){
        await drawPdf(result,pageNumber,$('afterCanvas'));
        if(token!==state.actionId)return;
        guideLines($('afterCanvas'));
        $('afterEmpty').hidden=true;
        await drawEdgeInspector(result,pageNumber,side,token);
      }
    };
    state.renderQueue=state.renderQueue.catch(()=>{}).then(run);
    return state.renderQueue.catch(error=>{
      if(token===state.actionId)status('미리보기를 표시하지 못했습니다: '+error.message,'error');
    });
  }
  async function storage() {
    if(window.storage)return window.storage;
    if(window.firebase?.storage)return window.firebase.storage();
    throw new Error('대용량 임시 저장소를 사용할 수 없습니다.');
  }
  async function receiveResult(response) {
    let info=null;
    const ct=response.headers.get('content-type')||'';
    if(!response.ok) {
      info=await response.json().catch(()=>null);
      throw new Error(info?.detail||'도련 생성에 실패했습니다. ('+response.status+')');
    }
    if(!ct.includes('application/json')) return response.blob();
    info=await response.json();
    if(info?.delivery!=='storage'||!info.download_url) throw new Error('PDF 다운로드 정보가 올바르지 않습니다.');
    const download=await fetch(info.download_url,{cache:'no-store'});
    if(!download.ok)throw new Error('완성 PDF를 내려받지 못했습니다.');
    const blob=await download.blob();
    if(info.storage_path){
      try{(await storage()).ref(info.storage_path).delete().catch(()=>{});}catch(_){}
    }
    return blob;
  }
  async function requestBleed(file, params) {
    const user=window.auth?.currentUser;
    if(!user)throw new Error('로그인이 필요합니다.');
    const token=await user.getIdToken(true);
    if(file.size<=DIRECT_BYTES){
      const form=new FormData();
      form.append('file',file);form.append('params',JSON.stringify(params));
      return receiveResult(await fetch('/api/design-bleed/extend',{
        method:'POST',headers:{Authorization:'Bearer '+token},body:form
      }));
    }
    const st=await storage();
    const session=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10);
    const extension=fileExt(file);
    const sourcePath='preflight_temp/'+user.uid+'/'+session+'/source.'+extension;
    try{
      status('대용량 원본을 임시 업로드하는 중입니다.');
      await st.ref(sourcePath).put(file,{contentType:MIME[extension]||'application/octet-stream'});
      return receiveResult(await fetch('/api/design-bleed/extend-storage',{
        method:'POST',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({storage_path:sourcePath,params})
      }));
    }finally{
      try{await st.ref(sourcePath).delete();}catch(_){}
    }
  }
  async function processFile() {
    if(!isValid()||state.preparing||state.loading)return;
    if($('edgeMode').value==='ai'){
      const yes=window.confirm('AI로 이어 그리면 사용 비용이 생깁니다. 원본 안쪽은 그대로 두고 바깥 도련만 새로 그립니다. 진행할까요?');
      if(!yes)return;
    }
    invalidateResult();
    const ticket=state.actionId,file=state.file, params=settings();
    state.preparing=true;state.processingTicket=ticket;ready();
    try{
      status(params.edge_mode==='ai'
        ? 'AI가 바깥 도련을 그리고 있습니다. 1~2분 걸릴 수 있습니다.'
        : '도련을 만들고 있습니다.');
      const blob=await requestBleed(file,params);
      if(ticket!==state.actionId||state.file!==file)return;
      const lib=ensurePdfJs();
      const bytes=new Uint8Array(await blob.arrayBuffer());
      if(ticket!==state.actionId||state.file!==file)return;
      const doc=await lib.getDocument({data:bytes,isEvalSupported:false,...window.PdfReadOptions}).promise;
      if(ticket!==state.actionId){await destroy(doc);return;}
      state.resultPdf=doc;state.resultBlob=blob;state.resultSettings=params;
      $('edgeJumpBtn').disabled=false;openInspector(true);
      await drawPreviews();
      if(ticket!==state.actionId||state.file!==file)return;
      const totalW=params.trim_width_mm+params.bleed_mm*2;
      const totalH=params.trim_height_mm+params.bleed_mm*2;
      const notes=['완성 '+mm(params.trim_width_mm)+' × '+mm(params.trim_height_mm)+'mm, 도련까지 '+mm(totalW)+' × '+mm(totalH)+'mm입니다.'];
      notes.push(isPdf(file)?'원본의 글자와 도형은 그대로 남고, 새 도련만 이미지로 들어갑니다.':'이미지는 픽셀 수가 모자라면 흐리게 인쇄될 수 있습니다.');
      if(params.fit_mode==='cover')notes.push('원본과 비율이 다르면 가장자리가 잘렸을 수 있습니다.');
      if(params.edge_mode==='mirror')notes.push('거울처럼 비춘 부분은 무늬가 되풀이되어 보일 수 있습니다.');
      if(params.edge_mode==='ai')notes.push('AI가 그린 부분이 원본과 이어지는지 네 방향과 모서리를 확인하세요. 다시 만들면 비용이 또 듭니다.');
      if(['leaflet2','leaflet3'].includes($('productType').value))notes.push('접는 선은 미리보기에만 보이며, 접히는 면의 너비는 바꾸지 않습니다.');
      setReview(notes);
      status('다 만들었습니다. 가장자리를 확인하고 저장하세요.','success');
    }catch(error){
      if(ticket===state.actionId)status(error?.message||'도련을 만들지 못했습니다.','error');
    }finally {
      if(state.processingTicket===ticket){state.processingTicket=null;state.preparing=false;ready();}
    }
  }
  function savePdf() {
    if(!state.resultBlob||!$('confirmCheck').checked||state.preparing)return;
    const s=state.resultSettings;
    const name=fileLabel(state.file)+(s.edge_mode==='ai'?'_AI도련':'_도련')+String(s.bleed_mm).replace('.','_')+'mm.pdf';
    const url=URL.createObjectURL(state.resultBlob);
    const link=document.createElement('a');
    link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    status('PDF를 저장했습니다. 재단하기 전에 시험 출력을 해 보세요.','success');
  }
  function updatePreset() {
    const value=$('sizePreset').value;
    let size=PAPER[value];
    if(value==='source')size=state.originalSize;
    // 가로로 만든 파일은 용지도 가로로 맞춘다.
    else if(size&&state.originalSize&&(state.originalSize[0]>state.originalSize[1])!==(size[0]>size[1]))size=[size[1],size[0]];
    if(size){$('trimWidth').value=size[0].toFixed(1);$('trimHeight').value=size[1].toFixed(1);}
    invalidateResult();
  }
  function toggleWidePreview() {
    const expanded=$('studio').classList.toggle('preview-expanded');
    const button=$('expandPreviewBtn');
    button.setAttribute('aria-pressed',String(expanded));
    button.textContent=expanded?'설정 보기':'넓게 보기';
  }
  function setPreviewMode(mode) {
    const grid=$('previewGrid');
    if(!grid||!['compare','original','result'].includes(mode))return;
    grid.dataset.previewMode=mode;
    document.querySelectorAll('button[data-preview-mode]').forEach(button=>{
      const active=button.dataset.previewMode===mode;
      button.classList.toggle('active',active);
      button.setAttribute('aria-pressed',String(active));
    });
    if(state.file)void drawPreviews();
  }
  function setup() {
    $('resetBtn').addEventListener('click',reset);
    $('expandPreviewBtn').addEventListener('click',toggleWidePreview);
    $('edgeJumpBtn').addEventListener('click',()=>{
      const open=!$('studio').classList.contains('is-checking');
      openInspector(open);
      if(open&&innerWidth<=860)$('bleedInspector').scrollIntoView({behavior:'smooth',block:'start'});
    });
    // 옆 칸을 여닫거나 창 크기를 바꾸면 미리보기를 새 크기로 다시 그린다.
    let sizeTimer=0,lastRoom='';
    new ResizeObserver(()=>{
      clearTimeout(sizeTimer);
      sizeTimer=setTimeout(()=>{
        const room=previewRoom().join();
        if(!state.file||room===lastRoom)return;
        lastRoom=room;void drawPreviews();
      },120);
    }).observe($('previewGrid'));
    $('logoutBtn').addEventListener('click',async()=>{
      if(!window.auth?.currentUser)return;
      $('logoutBtn').disabled=true;
      try{await window.auth.signOut();reset();}
      catch(error){status('로그아웃하지 못했습니다. 다시 시도해 주세요.','error');}
      finally{$('logoutBtn').disabled=false;}
    });
    document.querySelectorAll('button[data-preview-mode]').forEach(button=>{
      button.addEventListener('click',()=>setPreviewMode(button.dataset.previewMode));
    });
    $('processBtn').addEventListener('click',processFile);
    $('saveBtn').addEventListener('click',savePdf);
    $('confirmCheck').addEventListener('change',ready);
    $('pageSelect').addEventListener('change',drawPreviews);
    $('previewZoom').addEventListener('change',drawPreviews);
    $('guideToggle').addEventListener('change',drawPreviews);
    document.querySelectorAll('button[data-edge]').forEach(button=>{
      button.addEventListener('click',()=>setEdgeSide(button.dataset.edge));
    });
    $('edgePosition').addEventListener('change',()=>{void queueEdgeInspector();});
    $('sizePreset').addEventListener('change',updatePreset);
    $('aiConsent').addEventListener('change',ready);
    ['trimWidth','trimHeight','bleedMm','edgeMode','fitMode','productType',
      'aiQuality','aiSide','aiDirection'].forEach(id=>{
      $(id).addEventListener('change',()=>{
        if(id==='trimWidth'||id==='trimHeight')$('sizePreset').value='custom';
        if(id==='edgeMode')syncAiOptions();
        invalidateResult();
      });
    });
    ['trimWidth','trimHeight','bleedMm'].forEach(id=>$(id).addEventListener('input',()=>{
      invalidateResult();
    }));
    $('safetyMm').addEventListener('change',()=>{
      if(state.resultPdf)void drawPreviews();
    });
    $('fileInput').addEventListener('change',event=>receiveFile(event.target.files?.[0]));
    const zone=$('uploadZone');
    zone.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();$('fileInput').click();}
    });
    ['dragenter','dragover'].forEach(eventName=>zone.addEventListener(eventName,event=>{
      event.preventDefault();zone.classList.add('drag');
    }));
    ['dragleave','drop'].forEach(eventName=>zone.addEventListener(eventName,event=>{
      event.preventDefault();zone.classList.remove('drag');
      if(eventName==='drop')receiveFile([...event.dataTransfer.files].find(f=>ALLOWED.test(f.name||'')));
    }));
    reset();
    window.DesignBleedEnhancer={state,settings,process:processFile,setPreviewMode,setEdgeSide,toggleWidePreview,version:'2026-12-10-bleed-operation-guard'};
  }
  setup();
  const auth=window.auth;
  if(!auth){
    $('authMessage').textContent='로그인 시스템을 사용할 수 없습니다. 새로고침해 주세요.';
    $('authLogin').hidden=false;return;
  }
  auth.onAuthStateChanged(user=>{
    if(!user){
      $('authMessage').textContent='이 프로그램을 사용하려면 로그인해 주세요.';
      $('authLogin').hidden=false;$('studio').hidden=true;$('authGate').hidden=false;
      return;
    }
    $('authGate').hidden=true;
    $('studio').hidden=false;
  });
})();