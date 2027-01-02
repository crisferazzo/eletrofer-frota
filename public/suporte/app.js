(()=>{
const $=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)]
const calmo=matchMedia('(prefers-reduced-motion: reduce)').matches
function falar(t){if(!('speechSynthesis'in window))return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t.replace(/"/g,''));u.lang='pt-BR';u.rate=.92;speechSynthesis.speak(u)}
/* cada animação: fotos do app na ordem, com o dedo no lugar do toque */
$$('[data-cena]').forEach(el=>{
  const ps=window.CENAS[el.dataset.cena];if(!ps||!ps.length){el.remove();return}
  el.classList.add('player')
  el.innerHTML=`<div class="tit">▶ ${el.dataset.titulo||'Veja como fazer'}</div><div class="fone"><img alt="" loading="lazy"><div class="alvo"></div><div class="dedo">👆</div></div><div class="barra"><i></i></div><div class="legenda" aria-live="polite"></div><div class="ctr"><button class="bt" data-a="v" aria-label="Passo anterior">◀ Voltar</button><button class="bt forte" data-a="p"></button><button class="bt" data-a="n" aria-label="Próximo passo">Avançar ▶</button><button class="bt" data-a="s">🔊 Ouvir</button></div>`
  let i=0,t=null
  const img=$('img',el),alvo=$('.alvo',el),dedo=$('.dedo',el),leg=$('.legenda',el),bp=$('[data-a=p]',el)
  const frase=()=>ps[i].cap
  function mostra(){
    const s=ps[i];img.src='img/'+s.img;img.alt='Tela do aplicativo: '+s.cap
    alvo.hidden=dedo.hidden=!s.tap
    if(s.tap){const[x,y,w,h]=s.tap;Object.assign(alvo.style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%'});Object.assign(dedo.style,{left:x+w/2+'%',top:y+h*.55+'%'})}
    const m=s.cap.match(/^(MOTORISTA|ADMINISTRADOR|OPERADOR): /)
    leg.innerHTML=`<small>Passo ${i+1} de ${ps.length}</small>`+(m?`<span class="chip">${m[1]}</span>`:'')
    leg.append(m?s.cap.slice(m[0].length):s.cap)
    $('.barra i',el).style.width=(i+1)/ps.length*100+'%'
    const n=ps[i+1];if(n){new Image().src='img/'+n.img}
  }
  const para=()=>{clearTimeout(t);t=null;bp.textContent=i===ps.length-1?'↻ Ver de novo':'▶ Tocar'}
  function toca(){if(i===ps.length-1)i=0;bp.textContent='⏸ Pausar';mostra();const anda=()=>{t=setTimeout(()=>{if(i<ps.length-1){i++;mostra();anda()}else para()},2600+frase().length*55)};anda()}
  el.addEventListener('click',e=>{const a=e.target.closest('[data-a]')?.dataset.a;if(!a)return
    if(a==='p'){t?para():toca()}else if(a==='s'){para();falar(frase())}else{i=Math.max(0,Math.min(ps.length-1,i+(a==='n'?1:-1)));mostra();para()}})
  if(!('speechSynthesis' in window))$('[data-a=s]',el).remove()
  el.parar=para;mostra();para()
  /* começa sozinha quando aparece na tela */
  let ja=false
  if(!calmo)new IntersectionObserver(([x])=>{if(x.intersectionRatio>.55){if(!ja){ja=true;toca()}}else if(!x.isIntersecting&&t)para()},{threshold:[0,.55]}).observe($('.fone',el))
})
/* quem faz o quê: acende um passo por vez */
$$('.raias').forEach(el=>{
  const nomes=el.dataset.quem.split(',');el.style.setProperty('--n',nomes.length)
  const passos=$$(':scope>p',el).map(p=>{const c=+p.dataset.c,d=document.createElement('div');d.className='passo';nomes.forEach((n,k)=>{const x=document.createElement('div');if(k===c){x.className='cx '+(p.className||'');x.dataset.q=n;x.innerHTML=p.innerHTML}else x.className='vazio';d.append(x)});p.replaceWith(d);return d})
  const cab=document.createElement('div');cab.className='cab';cab.innerHTML=nomes.map(n=>`<div>${n}</div>`).join('');el.prepend(cab)
  const c=document.createElement('div');c.className='ctr';c.style.marginTop='14px';c.innerHTML='<button class="bt forte">▶ Mostrar passo a passo</button>';el.append(c)
  let i=-1,t
  const b=c.firstChild,fim=()=>{clearTimeout(t);t=null}
  function um(){i++;passos.forEach((p,k)=>{p.classList.toggle('visto',k<=i);p.classList.toggle('agora',k===i)});passos[i].scrollIntoView({block:'nearest',behavior:'smooth'});if(i<passos.length-1)t=setTimeout(um,3800);else{fim();b.textContent='↻ Ver de novo'}}
  b.onclick=()=>{if(t){fim();b.textContent='▶ Continuar';return}if(i>=passos.length-1)i=-1;el.classList.add('anda');b.textContent='⏸ Pausar';um()}
  el.parar=()=>{if(t){fim();b.textContent='▶ Continuar'}}
})
/* uma página por perfil */
const paginas=$$('.pagina')
function ir(){
  const h=location.hash.slice(1)||'inicio',alvo=document.getElementById(h),pg=alvo?.closest('.pagina')||paginas[0]
  window.speechSynthesis?.cancel()
  $$('[data-cena],.raias').forEach(e=>e.parar?.())
  paginas.forEach(p=>p.classList.toggle('ab',p===pg))
  $$('aside a').forEach(a=>a.classList.toggle('on',a.hash==='#'+pg.id))
  $$('aside .sub').forEach(s=>s.classList.toggle('ab',s.dataset.de===pg.id))
  alvo&&alvo!==pg?alvo.scrollIntoView():scrollTo({top:0,behavior:'instant'})
}
/* submenu montado a partir dos títulos */
$$('aside a[data-p]').forEach(a=>{const id=a.dataset.p,s=document.createElement('div');s.className='sub';s.dataset.de=id;$$('#'+id+' section[id]>h2, #'+id+' section[id] .duo>div>h2').forEach(h=>{const l=document.createElement('a');l.href='#'+h.closest('section').id;l.textContent=h.textContent;s.append(l)});a.after(s)})
addEventListener('hashchange',ir);ir()
/* aumentar fotos de computador */
const z=$('dialog.zoom');$$('.galeria img').forEach(i=>i.onclick=()=>{$('img',z).src=i.src;$('img',z).alt=i.alt;z.showModal()});z.onclick=()=>z.close()
})()
