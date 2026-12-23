(function(){
  'use strict';
  if(window.__programStudioBootGuardV5)return;
  window.__programStudioBootGuardV5=true;

  const root=document.documentElement;
  const path=String(location.pathname||'').replace(/\\/g,'/').replace(/\/+$/,'');
  const protectedProgram=(function(){
    if(['/print-checker','/print-checker/index.html'].some(item=>path.endsWith(item)))return 'print-checker';
    if(['/ai-design-maker','/ai-design-maker/index.html','/ai-design-maker/bleed','/ai-design-maker/bleed.html'].some(item=>path.endsWith(item)))return 'ai-design-maker';
    if(['/smart-print-layout','/smart-print-layout/index.html'].some(item=>path.endsWith(item)))return 'smart-print-layout';
    if(['/pdf-suite','/pdf-suite/index.html'].some(item=>path.endsWith(item)))return 'pdf-suite';
    if(['/tools/pdf-editor.html','/pdf-editor','/pdf-editor/index.html','/pdf-editor-advanced','/pdf-editor-advanced/index.html'].some(item=>path.endsWith(item)))return 'pdf-editor';
    if(['/tools/perfect-binding-cover.html','/perfect-binding-cover','/perfect-binding-cover/index.html'].some(item=>path.endsWith(item)))return 'design-studio';
    return '';
  })();

  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function isStandaloneAdvancedPdfEditor(){return path.endsWith('/pdf-editor-advanced')||path.endsWith('/pdf-editor-advanced/index.html');}
  function isPdfPrintEditor(){return ['/tools/pdf-editor.html','/pdf-editor','/pdf-editor/index.html'].some(item=>path.endsWith(item));}
  function isLegacyAdvancedPdfProfile(){
    if(!isPdfPrintEditor())return false;
    try{return String(new URLSearchParams(location.search).get('profile')||'').trim().toLowerCase()==='advanced';}
    catch(_){return false;}
  }

  const legacyAdvancedProfile=isLegacyAdvancedPdfProfile();
  const standaloneAdvanced=isStandaloneAdvancedPdfEditor();
  if(legacyAdvancedProfile){
    root.dataset.pdfEditorProfile='advanced';
    root.dataset.pdfEditorAdvancedRoute='legacy-profile';
    root.dataset.pdfPrintWorkflowSuppressed='advanced';
    const style=document.createElement('style');
    style.id='pdfAdvancedEarlyIsolationStylesV1';
    style.textContent=`
      html[data-pdf-editor-profile="advanced"] #nupGrid,
      html[data-pdf-editor-profile="advanced"] #bookletRow,
      html[data-pdf-editor-profile="advanced"] #nupQuickGuide,
      html[data-pdf-editor-profile="advanced"] #fileLayoutControl,
      html[data-pdf-editor-profile="advanced"] #pdfSpreadSplitPanel,
      html[data-pdf-editor-profile="advanced"] #sb-nup > .field:nth-of-type(2),
      html[data-pdf-editor-profile="advanced"] .prev-ins-zone,
      html[data-pdf-editor-profile="advanced"] .prev-ins-zone-v,
      html[data-pdf-editor-profile="advanced"] .mode-btn[data-mode="break"],
      html[data-pdf-editor-profile="advanced"] #dividerModal,
      html[data-pdf-editor-profile="advanced"] #pdfPrintUtilityRedirectCard{display:none!important}
      html[data-pdf-editor-profile="advanced"] #sb-nup > .field:first-of-type > label{display:none!important}
    `;
    document.head.appendChild(style);
  }
  if(standaloneAdvanced){
    root.dataset.pdfAdvancedStandaloneRoute='1';
    root.dataset.pdfPrintWorkflowSuppressed='standalone-advanced';
  }

  let revealed=false;
  let style=null;
  function reveal(stage){
    if(revealed)return;
    revealed=true;
    root.classList.remove('app-booting');
    root.dataset.appReady='true';
    root.dataset.bootGate=stage||'functional-runtime';
    if(style)requestAnimationFrame(()=>style.remove());
  }

  window.ProgramStudioBoot={...(window.ProgramStudioBoot||{}),reveal,protectedProgram};

  if(!protectedProgram){reveal('public');return;}

  root.classList.add('app-booting');
  root.dataset.approvalRequired='true';

  style=document.createElement('style');
  style.id='programStudioBootGuardStyle';
  style.textContent=`
    html.app-booting body{pointer-events:none!important}
    html.app-booting::before{content:"";position:fixed;inset:0;z-index:2147483646;background:rgba(248,250,252,.96);visibility:visible!important}
    html.app-booting::after{content:"";position:fixed;left:50%;top:50%;z-index:2147483647;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #dbe5ee;border-top-color:#0f766e;animation:programStudioBootSpin .72s linear infinite;visibility:visible!important}
    @keyframes programStudioBootSpin{to{transform:rotate(360deg)}}
    @media(prefers-reduced-motion:reduce){html.app-booting::after{animation-duration:1.4s}}
  `;
  document.head.appendChild(style);

  const accessStyle=document.createElement('style');
  accessStyle.id='programStudioAccessVisibilityStyle';
  accessStyle.textContent='html[data-access-checking] body{visibility:visible!important}';
  document.head.appendChild(accessStyle);

  const started=Date.now();
  const failClosedTimer=setTimeout(()=>{
    if(revealed)return;
    const target=new URL('/approval-waiting.html',location.origin);
    target.searchParams.set('status','timeout');
    target.searchParams.set('program',protectedProgram);
    location.replace(target.href);
  },12000);

  async function waitUntil(predicate,timeoutMs){
    const deadline=Date.now()+timeoutMs;
    while(Date.now()<deadline){
      try{if(predicate())return true;}catch(_){}
      await delay(40);
    }
    return false;
  }

  async function waitForPdfEditorFunctionalReady(){
    if(!isPdfPrintEditor()||legacyAdvancedProfile)return true;
    const ready=await waitUntil(()=>{
      return Boolean(window.PdfLayoutBookletTabs && root.classList.contains('pdf-booklet-dual-mode') && document.getElementById('pdfNormalModeBtn') && document.getElementById('pdfBookletModeBtn'));
    },1400);
    root.dataset.pdfEditorFunctionalReady=ready?'1':'0';
    root.dataset.pdfEditorRevealStage=ready?'print-workflow-ready':'access-unblocked';
    if(!ready)console.warn('PDF layout editor opened after access while print workflow presentation continues loading.');
    return ready;
  }

  let approvalUnsubscribe=null;
  let accessRevoked=false;
  function installApprovalRevocationWatch(access){
    if(access?.admin||accessRevoked||approvalUnsubscribe)return;
    const user=window.auth?.currentUser;
    const firestore=window.db;
    if(!user?.uid||!firestore?.collection)return;
    try{
      const reference=firestore.collection('user_permissions').doc(user.uid);
      approvalUnsubscribe=reference.onSnapshot({includeMetadataChanges:true},snapshot=>{
        if(accessRevoked||snapshot.metadata?.fromCache)return;
        const status=snapshot.exists?String(snapshot.data()?.status||'pending'):'pending';
        if(status==='approved'){
          root.dataset.approvalLive='approved';
          return;
        }
        accessRevoked=true;
        try{window.ProgramAccess?.clearCache?.(user);}catch(_){}
        root.dataset.approvalLive='revoked';
        root.dataset.accessRevoked=status;
        root.style.visibility='hidden';
        const target=new URL('/approval-waiting.html',location.origin);
        target.searchParams.set('status',status||'pending');
        target.searchParams.set('program',protectedProgram);
        location.replace(target.href);
      },error=>{
        console.warn('Live approval status could not be observed.',error);
      });
      window.addEventListener('pagehide',()=>{
        try{approvalUnsubscribe?.();}catch(_){}
        approvalUnsubscribe=null;
      },{once:true});
    }catch(error){
      console.warn('Live approval watch could not be installed.',error);
    }
  }

  function retryApprovalWait(){
    if(revealed||Date.now()-started>=11000)return;
    setTimeout(waitForApproval,60);
  }

  function waitForApproval(){
    if(revealed)return;
    const ready=window.ProgramAccessReady;
    if(ready&&typeof ready.then==='function'){
      Promise.resolve(ready).then(async access=>{
        if(!access){retryApprovalWait();return;}
        clearTimeout(failClosedTimer);
        installApprovalRevocationWatch(access);
        let functional=true;
        if(protectedProgram==='pdf-editor')functional=await waitForPdfEditorFunctionalReady();
        reveal(functional?'functional-runtime':'functional-timeout');
      }).catch(error=>{
        console.warn('Program access readiness promise failed before reveal.',error);
        retryApprovalWait();
      });
      return;
    }
    retryApprovalWait();
  }
  waitForApproval();
})();
