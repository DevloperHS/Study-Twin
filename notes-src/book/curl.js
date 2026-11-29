 /* Corner page curl (FlippingBook style), replacing the template's rotateY turn.
    The page corner C moves to P; the fold is the perpendicular bisector of CP. The page keeps the part on the
    spine side of the fold (clip-path); the folded part is drawn reflected across the fold as the paper's back,
    with crease shading, and casts shadows on both pages. q = how far the flipping page has turned (0..1). */
 function clear(pg){pg.style.transform='';pg.style.zIndex='';pg.style.boxShadow='';pg.style.clipPath='';pg.style.webkitClipPath=''}
 var curl=document.createElement('canvas');curl.id='curl';curl.style.cssText='position:absolute;left:0;top:0;pointer-events:none;display:none;z-index:5';stack.appendChild(curl);
 var fy=null;stack.addEventListener('pointerdown',function(e){fy=e.clientY},true);stack.addEventListener('pointermove',function(e){fy=e.clientY},true);
 function clipHalf(poly,M,nx,ny,keepPos){var out=[],i,a,b,fa,fb;for(i=0;i<poly.length;i++){a=poly[i];b=poly[(i+1)%poly.length];fa=(a[0]-M[0])*nx+(a[1]-M[1])*ny;fb=(b[0]-M[0])*nx+(b[1]-M[1])*ny;if(!keepPos){fa=-fa;fb=-fb}
  if(fa>=0)out.push(a);if((fa>=0)!==(fb>=0)){var t=fa/(fa-fb);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}}return out}
 function begin(dir){if(fl)return false;var to=cur+dir;if(to<0||to>=n)return false;var from=pages[cur],dest=pages[to];dest.scrollTop=0;
  var flipper=dir>0?from:dest,under=dir>0?dest:from;under.className='page show';under.style.zIndex=1;flipper.className='page show';flipper.style.zIndex=3;
  var r=flipper.getBoundingClientRect(),sr=stack.getBoundingClientRect(),W=r.width,H=r.height,dpr=Math.min(window.devicePixelRatio||1,2);
  curl.style.left=(r.left-sr.left)+'px';curl.style.top=(r.top-sr.top)+'px';curl.style.width=W+'px';curl.style.height=H+'px';curl.width=Math.round(W*dpr);curl.height=Math.round(H*dpr);curl.style.display='block';
  var y0=fy==null?H:fy-r.top,top=y0<H*.42;
  fl={dir:dir,to:to,from:from,dest:dest,flipper:flipper,under:under,p:0,W:W,H:H,dpr:dpr,cy:top?0:H,fy0:fy,top0:r.top,yo:0,qr:0,drag:false};render(0);return true}
 function render(p){fl.p=p;var f=fl,W=f.W,H=f.H,q=f.dir>0?p:1-p,c=curl.getContext('2d');
  var dragging=stack.classList.contains('drag')&&fy!=null&&f.fy0!=null;
  if(dragging){f.yo=Math.max(-H*.6,Math.min(H*.6,fy-f.fy0));f.qr=q;f.drag=true}
  var yo=f.drag?(q>f.qr?f.yo*Math.min(1,(1-q)/Math.max(.001,1-f.qr)):f.yo*(q/Math.max(.001,f.qr))):(f.cy?-1:1)*Math.sin(Math.PI*q)*H*.13;
  var C=[W,f.cy],P=[W-2*W*q,f.cy+yo];
  c.setTransform(f.dpr,0,0,f.dpr,0,0);c.clearRect(0,0,W,H);
  var dx=C[0]-P[0],dy=C[1]-P[1],L=Math.hypot(dx,dy);
  if(L<.5){f.flipper.style.clipPath=f.flipper.style.webkitClipPath='';return}
  var nx=dx/L,ny=dy/L,M=[(C[0]+P[0])/2,(C[1]+P[1])/2],rect=[[0,0],[W,0],[W,H],[0,H]];
  var keep=clipHalf(rect,M,nx,ny,false),fold=clipHalf(rect,M,nx,ny,true);
  var cp=keep.length>2?'polygon('+keep.map(function(v){return v[0].toFixed(1)+'px '+v[1].toFixed(1)+'px'}).join(',')+')':'polygon(0 0,0 0,0 0)';
  f.flipper.style.clipPath=f.flipper.style.webkitClipPath=cp;
  if(fold.length<3)return;
  // Shadow of the lifted page on the page underneath, along the fold.
  c.save();c.beginPath();fold.forEach(function(v,i){i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1])});c.closePath();c.clip();
  var sw=Math.min(46,10+L*.25),g=c.createLinearGradient(M[0],M[1],M[0]+nx*sw,M[1]+ny*sw);g.addColorStop(0,'rgba(40,30,10,.34)');g.addColorStop(1,'rgba(40,30,10,0)');c.fillStyle=g;c.fillRect(0,0,W,H);c.restore();
  // The folded flap: the back of the page, reflected across the fold.
  var flap=fold.map(function(v){var d=(v[0]-M[0])*nx+(v[1]-M[1])*ny;return[v[0]-2*d*nx,v[1]-2*d*ny]}),ext=0;
  flap.forEach(function(v){ext=Math.max(ext,-((v[0]-M[0])*nx+(v[1]-M[1])*ny))});ext=Math.max(ext,1);
  c.save();c.shadowColor='rgba(30,22,8,.32)';c.shadowBlur=18;c.shadowOffsetX=-nx*5;c.shadowOffsetY=-ny*5;
  c.beginPath();flap.forEach(function(v,i){i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1])});c.closePath();
  var b=c.createLinearGradient(M[0],M[1],M[0]-nx*ext,M[1]-ny*ext);
  b.addColorStop(0,'#cfc7b4');b.addColorStop(.08,'#ece5d6');b.addColorStop(.35,'#fffdf8');b.addColorStop(.7,'#f7f2e7');b.addColorStop(1,'#e6dfcf');
  c.fillStyle=b;c.fill();c.restore();
  // Soft crease line and a faint shade where the flap meets the page.
  c.save();c.beginPath();flap.forEach(function(v,i){i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1])});c.closePath();c.clip();
  var k=c.createLinearGradient(M[0],M[1],M[0]-nx*14,M[1]-ny*14);k.addColorStop(0,'rgba(60,45,15,.22)');k.addColorStop(1,'rgba(60,45,15,0)');c.fillStyle=k;c.fillRect(0,0,W,H);c.restore();
  var keepEdge=c.createLinearGradient(M[0],M[1],M[0]-nx*22,M[1]-ny*22);keepEdge.addColorStop(0,'rgba(30,22,8,.12)');keepEdge.addColorStop(1,'rgba(30,22,8,0)');
  c.save();c.beginPath();keep.forEach(function(v,i){i?c.lineTo(v[0],v[1]):c.moveTo(v[0],v[1])});c.closePath();c.clip();c.fillStyle=keepEdge;c.fillRect(0,0,W,H);c.restore()}
 function finish(ok){var f=fl;fl=null;curl.style.display='none';cast.style.display='none';shade.style.display='none';
  [f.from,f.dest].forEach(clear);f.from.className='page';f.dest.className='page';
  if(ok){f.dest.className='page show';cur=f.to;try{history.replaceState(null,'','#page'+(cur+1))}catch(e){}}else{f.from.className='page show'}
  ui();window.dispatchEvent(new Event('resize'))}
 /* No bottom bar: the book fills the screen. One ⋮ button (top right) opens a menu with every control:
    page turning, contents, page slider, sound and the figure views. The bar's own elements move into it. */
 var mb=document.createElement('button');mb.id='mb';mb.type='button';mb.setAttribute('aria-label','Menu');mb.setAttribute('aria-expanded','false');mb.setAttribute('aria-controls','menu');
 mb.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="19" r="1.9" fill="currentColor"/></svg>';
 var menu=document.createElement('div');menu.id='menu';menu.setAttribute('role','dialog');menu.setAttribute('aria-label','Book menu');menu.hidden=true;
 menu.innerHTML='<p class="mt">Pages</p>';menu.appendChild(bar);
 var vw=document.createElement('div');vw.innerHTML='<p class="mt">Figures on this page</p><div class="mv" role="group" aria-label="Figure view"></div>';menu.appendChild(vw);
 [['3d','3D'],['front','Front'],['top','Top'],['side','Side']].forEach(function(o){var b=document.createElement('button');b.type='button';b.textContent=o[1];b.dataset.v=o[0];
  b.onclick=function(){document.querySelectorAll('.page.show .vbar button[data-v="'+o[0]+'"]').forEach(function(x){x.click()});menu.querySelectorAll('.mv button').forEach(function(x){x.setAttribute('aria-pressed',x===b)})};vw.lastChild.appendChild(b)});
 stack.appendChild(mb);stack.appendChild(menu);
 function openMenu(on){menu.hidden=!on;mb.setAttribute('aria-expanded',on);if(on){var any=document.querySelector('.page.show .vbar button.on');menu.querySelectorAll('.mv button').forEach(function(x){x.setAttribute('aria-pressed',!!any&&x.dataset.v===any.dataset.v)});vw.hidden=!document.querySelector('.page.show .vbar')}}
 mb.addEventListener('click',function(e){e.stopPropagation();openMenu(menu.hidden)});
 menu.addEventListener('pointerdown',function(e){e.stopPropagation()});menu.addEventListener('pointerup',function(e){e.stopPropagation()});
 document.addEventListener('pointerdown',function(e){if(!menu.hidden&&!menu.contains(e.target)&&e.target!==mb&&!mb.contains(e.target))openMenu(false)},true);
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!menu.hidden){openMenu(false);mb.focus()}});
 mb.addEventListener('pointerup',function(){setTimeout(function(){if(menu.hidden)mb.blur()},0)});
