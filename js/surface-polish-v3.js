(function(){
  'use strict';
  if(window.__programStudioPhase6)return;
  window.__programStudioPhase6=true;

  const surface=document.documentElement.dataset.programSurface||'';

  function onReady(fn){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fn,{once:true});
    else fn();
  }

  function enhanceAuth(){
    const tabs=document.querySelector('.tabs');
    if(tabs){
      tabs.setAttribute('role','tablist');
      const syncTabs=()=>{
        tabs.querySelectorAll('.tab').forEach(tab=>{
          const active=tab.classList.contains('active');
          tab.setAttribute('role','tab');
          tab.setAttribute('aria-selected',String(active));
        });
      };
      syncTabs();
      new MutationObserver(syncTabs).observe(tabs,{subtree:true,attributes:true,attributeFilter:['class']});
    }

    document.querySelectorAll('.field input[type="password"]').forEach(input=>{
      const field=input.closest('.field');
      if(!field||field.querySelector('.ps-password-toggle'))return;
      field.classList.add('ps-password-field');
      const button=document.createElement('button');
      button.type='button';
      button.className='ps-password-toggle';
      button.textContent='보기';
      button.setAttribute('aria-label','비밀번호 표시');
      button.addEventListener('click',()=>{
        const showing=input.type==='text';
        input.type=showing?'password':'text';
        button.textContent=showing?'보기':'숨기기';
        button.setAttribute('aria-label',showing?'비밀번호 표시':'비밀번호 숨기기');
      });
      field.appendChild(button);
    });
  }

  function enhanceLegal(){
    const article=document.querySelector('main .paper');
    const main=document.querySelector('main');
    if(!article||!main||document.querySelector('.ps-legal-toc'))return;
    const heading=article.querySelector('h1');
    if(heading){
      heading.id=heading.id||'legalDocumentTitle';
      article.setAttribute('role','document');
      article.setAttribute('aria-labelledby',heading.id);
    }

    const headings=[...article.querySelectorAll('h2')];
    if(headings.length){
      const nav=document.createElement('nav');
      nav.className='ps-legal-toc';
      nav.setAttribute('aria-label','문서 목차');
      const strong=document.createElement('strong');
      strong.textContent='이 문서에서';
      nav.appendChild(strong);
      headings.forEach((h,index)=>{
        h.id=h.id||`legal-section-${index+1}`;
        const a=document.createElement('a');
        a.href=`#${h.id}`;
        a.textContent=h.textContent.trim();
        nav.appendChild(a);
      });
      main.insertBefore(nav,article);
    }

    const topin=document.querySelector('.topin');
    if(topin&&!topin.querySelector('.ps-legal-actions')){
      const home=topin.querySelector('a[href*="index"]:not(.site-brand)');
      const actions=document.createElement('div');
      actions.className='ps-legal-actions';
      const print=document.createElement('button');
      print.type='button';
      print.className='ps-legal-print';
      print.textContent='인쇄 · PDF 저장';
      print.addEventListener('click',()=>window.print());
      if(home)actions.appendChild(home);
      actions.appendChild(print);
      topin.appendChild(actions);
    }
  }

  onReady(()=>{
    if(surface==='auth')enhanceAuth();
    else if(surface==='legal')enhanceLegal();
  });

  window.ProgramStudioPhase6={surface,enhanceAuth,enhanceLegal,stage:'auth-approval-legal-mobile-accessibility-v3'};
})();
