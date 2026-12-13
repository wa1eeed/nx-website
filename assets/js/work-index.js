/* Moved from the inline <script> of /{ar,en}/work/ so the page can be imported into the Hub. */
(function () {
const chips=document.querySelectorAll('.chip'), cases=document.querySelectorAll('.case');
  chips.forEach(c=>c.addEventListener('click',()=>{
    chips.forEach(x=>x.classList.remove('on'));c.classList.add('on');
    const f=c.dataset.f;
    cases.forEach(ca=>{
      const show=f==='all'||ca.dataset.cat===f;
      ca.classList.toggle('hide',!show);
    });
  }));
})();
