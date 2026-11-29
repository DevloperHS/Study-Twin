/* ============ Study Twin book engine (after the template core: Viz, chips, ro are the template's own) ============ */
var Y=new THREE.Vector3(0,1,0);
var INK=0x161b26, RED=0xc0392b, BLUE=0x1f5fbf, NAVY=0x14306e, TEAL=0x0b685f, GREEN=0x15803d, AMBER=0xb45309, PURPLE=0x6b3fa0, GREY=0x8a93a3, STEEL=0x2c5282;

/* ---------- equations (KaTeX) ---------- */
function renderEq(el){
  var tex=el.getAttribute('data-tex');
  if(el.classList.contains('m')){
    try{ katex.render(tex,el,{displayMode:false,throwOnError:false,strict:false}); }catch(e){ el.textContent=tex; }
    return;
  }
  var tag='', mm=tex.match(/\\tag\{([^}]*)\}\s*$/);
  if(mm){ tag=mm[1]; tex=tex.slice(0,mm.index); }
  var body=document.createElement('div'); body.className='eb'; el.appendChild(body);
  try{ katex.render(tex,body,{displayMode:true,throwOnError:false,strict:false}); }catch(e){ body.textContent=tex; }
  if(tag){ var n=document.createElement('div'); n.className='en'; n.textContent='('+tag+')'; el.appendChild(n); }
}
document.querySelectorAll('[data-tex]').forEach(renderEq);
/* shrink a formula (never below 62 %) when it is wider than its line, so nothing scrolls sideways at 390 px */
function fitOne(box,k){
  if(!k) return; k.style.fontSize='';
  var avail=box.clientWidth-2; if(avail<=0) return;
  var w=k.getBoundingClientRect().width;
  if(w>avail){ var f=parseFloat(getComputedStyle(k).fontSize); k.style.fontSize=(f*Math.max(.62,avail/w))+'px'; }
}
function fitAll(){
  document.querySelectorAll('.page.show .eq .eb').forEach(function(b){ fitOne(b,b.querySelector('.katex')); });
  document.querySelectorAll('.page.show .ro>div').forEach(function(d){ fitOne(d,d.querySelector('.katex')); });
}
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(fitAll);
addEventListener('load',fitAll);
var _ft; addEventListener('resize',function(){ clearTimeout(_ft); _ft=setTimeout(fitAll,60); });

/* ---------- drawing tools (flat-shaded, book-like) ---------- */
function mkLine(pts,color,op,dashed){
  var g=new THREE.BufferGeometry().setFromPoints(pts);
  var m=dashed?new THREE.LineDashedMaterial({color:color,transparent:true,opacity:op==null?1:op,dashSize:.1,gapSize:.08})
              :new THREE.LineBasicMaterial({color:color,transparent:true,opacity:op==null?1:op});
  var l=new THREE.Line(g,m); if(dashed) l.computeLineDistances(); return l;
}
function arcLine(c,u,v,r,a0,a1,color,op){
  var pts=[],i,n=28;
  for(i=0;i<=n;i++){ var a=a0+(a1-a0)*i/n; pts.push(c.clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a))); }
  var l=mkLine(pts,color,op);
  // An angle mark is never hidden behind arrows or bodies, in any view.
  l.material.depthTest=false; l.renderOrder=10;
  var am=(a0+a1)/2;
  l.userData.arc={c:c.clone(),n:u.clone().cross(v).normalize(),r:r,mid:u.clone().multiplyScalar(Math.cos(am)).addScaledVector(v,Math.sin(am)).normalize()};
  return l;
}
/* Angle marks in the flat views: an arc whose plane is edge-on to the view would collapse into a line,
   so it and its angle label are hidden; otherwise the label sits just outside the middle of the arc. */
var ANGLE_TEX=/^\\(theta|alpha|beta|varphi|phi|gamma)$/;
function arcsOf(root){ var a=[]; root.traverse(function(o){ if(o.userData&&o.userData.arc&&o.visible!==false) a.push(o); }); return a; }
function ring(r,tube,color){ return new THREE.Mesh(new THREE.TorusGeometry(r,tube,6,96),new THREE.MeshBasicMaterial({color:color})); }
function tube(a,b,r,color){
  var d=b.clone().sub(a), L=d.length();
  var m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,L,8),new THREE.MeshBasicMaterial({color:color}));
  m.position.copy(a).addScaledVector(d,.5); m.quaternion.setFromUnitVectors(Y,d.normalize()); return m;
}
/* arrow from `from`, direction `dir`, total length `len` (head included) */
function arrow(from,dir,len,color,shaftR,headLen){
  var g=new THREE.Group(); dir=dir.clone().normalize();
  shaftR=shaftR||0.026; var head=headLen||Math.min(.27,len*.38), sh=Math.max(.01,len-head);
  var mt=new THREE.MeshBasicMaterial({color:color});
  var s=new THREE.Mesh(new THREE.CylinderGeometry(shaftR,shaftR,sh,8),mt); s.position.y=sh/2;
  var c=new THREE.Mesh(new THREE.ConeGeometry(shaftR*3.4,head,12),mt); c.position.y=sh+head/2;
  g.add(s); g.add(c); g.quaternion.setFromUnitVectors(Y,dir); g.position.copy(from); return g;
}
function dot(p,r,color){ var m=new THREE.Mesh(new THREE.SphereGeometry(r,12,10),new THREE.MeshBasicMaterial({color:color})); m.position.copy(p); return m; }
function faint(color,op){ return new THREE.MeshBasicMaterial({color:color,transparent:true,opacity:op,side:THREE.DoubleSide,depthWrite:false}); }
function slab(w,t,d,color,fillOp,pos){
  var g=new THREE.Group(), geo=new THREE.BoxGeometry(w,t,d);
  g.add(new THREE.Mesh(geo,faint(color,fillOp)));
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),new THREE.LineBasicMaterial({color:INK,transparent:true,opacity:.85})));
  g.position.copy(pos); return g;
}
function circleY(r,y,color,op,dashed){
  var p=[],i; for(i=0;i<=72;i++){var a=i/72*Math.PI*2; p.push(V(r*Math.cos(a),y,r*Math.sin(a)));}
  return mkLine(p,color,op,dashed);
}
function pillbox(r,h,color,cx,cy,cz){
  var g=new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,48,1,true),faint(color,.08)));
  g.add(circleY(r,h/2,color,1)); g.add(circleY(r,-h/2,color,1));
  for(var i=0;i<8;i++){ var a=i/8*Math.PI*2, x=r*Math.cos(a), z=r*Math.sin(a); g.add(mkLine([V(x,-h/2,z),V(x,h/2,z)],color,.45)); }
  g.position.set(cx,cy,cz); return g;
}
function dimLine(a,b,t,len,color){
  var g=new THREE.Group(); g.add(mkLine([a,b],color,.95));
  g.add(mkLine([a.clone().addScaledVector(t,-len),a.clone().addScaledVector(t,len)],color,.95));
  g.add(mkLine([b.clone().addScaledVector(t,-len),b.clone().addScaledVector(t,len)],color,.95));
  return g;
}
function cone(p,t,size,color){ var m=new THREE.Mesh(new THREE.ConeGeometry(size*.38,size,8),new THREE.MeshBasicMaterial({color:color})); m.position.copy(p); m.quaternion.setFromUnitVectors(Y,t.clone().normalize()); return m; }
function rotX(p,phi){ var c=Math.cos(phi), s=Math.sin(phi); return V(p.x,p.y*c-p.z*s,p.y*s+p.z*c); }
function tableGrid(s,x0,x1,z0,z1,op){ var i; for(i=Math.ceil(x0);i<=x1;i++) s.add(mkLine([V(i,0,z0),V(i,0,z1)],INK,op||.07)); for(i=Math.ceil(z0);i<=z1;i++) s.add(mkLine([V(x0,0,i),V(x1,0,i)],INK,op||.07)); }

/* ---------- view buttons for every Viz: 3D / Front / Top / Side ----------
   Flat views use a true orthographic camera fitted to the figure; double-tap switches 3D <-> the last flat view. */
var VIEWDEF={front:{d:[0,0,1],up:[0,1,0],x:'x',y:'y',name:'Front'},top:{d:[0,1,0],up:[0,0,-1],x:'x',y:'z',name:'Top'},side:{d:[1,0,0],up:[0,1,0],x:'z',y:'y',name:'Side'}};
Viz.prototype._draw3d=Viz.prototype.draw;
Viz.prototype.draw=function(t){
  if(!this.flat) return this._draw3d(t);
  var h=this.host,w=h.clientWidth,hh=h.clientHeight; if(!w||!hh) return;
  var dt=this.t0?Math.min((t-this.t0)/1000,.1):0; this.t0=t;
  if(this.cv.width!==Math.round(w*DPR)||this.cv.height!==Math.round(hh*DPR)){ this.cv.width=Math.round(w*DPR); this.cv.height=Math.round(hh*DPR); }
  if(this.anim) this.anim(t/1000,dt);
  var D=VIEWDEF[this.flat];
  if(!this.box||this.boxDirty){ this.root.updateMatrixWorld(true); this.box=new THREE.Box3().setFromObject(this.root); this.boxDirty=false; }
  var c=this.box.getCenter(new THREE.Vector3()), s=this.box.getSize(new THREE.Vector3());
  var hw=Math.max(s[D.x],.5)/2*1.14, hv=Math.max(s[D.y],.5)/2*1.14, asp=w/hh;
  if(hw/hv<asp) hw=hv*asp; else hv=hw/asp;
  var oc=this.ocam;
  if(!oc){ oc=this.ocam=new THREE.OrthographicCamera(-1,1,1,-1,-500,500); var dl=new THREE.DirectionalLight(0xffffff,.75); dl.position.set(.5,.9,.7); oc.add(dl); this.scene.add(oc); }
  oc.left=-hw; oc.right=hw; oc.top=hv; oc.bottom=-hv;
  oc.position.set(c.x+D.d[0]*100,c.y+D.d[1]*100,c.z+D.d[2]*100); oc.up.set(D.up[0],D.up[1],D.up[2]); oc.lookAt(c); oc.updateProjectionMatrix(); oc.updateMatrixWorld();
  var vd=new THREE.Vector3(D.d[0],D.d[1],D.d[2]), arcs=arcsOf(this.root), shown=[];
  arcs.forEach(function(o){ var a=o.userData.arc, ok=Math.abs(a.n.dot(vd))>0.3; o.userData.flatHidden=!ok; if(!ok){ o.visible=false; } else shown.push(o); });
  R.setSize(w,hh,false); R.render(this.scene,oc); this.ctx.clearRect(0,0,this.cv.width,this.cv.height); this.ctx.drawImage(R.domElement,0,0,this.cv.width,this.cv.height);
  arcs.forEach(function(o){ if(o.userData.flatHidden){ o.visible=true; o.userData.flatHidden=false; } });
  var mw=this.root.matrixWorld, placed=[];
  for(var i=0;i<this.labels.length;i++){ var l=this.labels[i],pos=l.p;
    if(l.angle){
      var best=null,bd=1e9; arcs.forEach(function(o){ var a=o.userData.arc, d=a.c.clone().addScaledVector(a.mid,a.r).distanceTo(l.p); if(d<bd){ bd=d; best=o; } });
      if(!best||shown.indexOf(best)<0){ l.el.style.display='none'; continue; }
      var A=best.userData.arc; pos=A.c.clone().addScaledVector(A.mid,A.r*1.45);
      if(l.span) l.span.style.left=l.span.style.top='0px';
    }
    var p=pos.clone().applyMatrix4(mw).project(oc), sx=(p.x*.5+.5)*w, sy=(-p.y*.5+.5)*hh;
    l.el.style.display=''; l.el.style.transform='translate('+sx.toFixed(1)+'px,'+sy.toFixed(1)+'px) translate(-50%,-50%)';
    // In a flat view many points can land on top of each other: keep the first label, hide the ones that overlap it.
    var bw=l.el.offsetWidth||20, bh=l.el.offsetHeight||14, ox=l.span?parseFloat(l.span.style.left)||0:0, oy=l.span?parseFloat(l.span.style.top)||0:0;
    var box={x0:sx+ox-bw/2,x1:sx+ox+bw/2,y0:sy+oy-bh/2,y1:sy+oy+bh/2};
    if(placed.some(function(q){ return box.x0<q.x1-2&&box.x1>q.x0+2&&box.y0<q.y1-2&&box.y1>q.y0+2; })) l.el.style.display='none'; else placed.push(box); }
};
Viz.prototype.setView=function(name){
  this.flat=name==='3d'?null:name;
  if(!this.flat) this.labels.forEach(function(l){ if(l.span){ l.span.style.left=(l.dx||0)+'px'; l.span.style.top=(l.dy||0)+'px'; } l.el.style.display=''; }); if(this.flat){ this.lastFlat=this.flat; this.auto=false; this.boxDirty=true; }
  var tag=this.host.querySelector('.vb'); if(tag) tag.textContent=this.flat?VIEWDEF[this.flat].name+' view · double-tap for 3D':'↻ drag to rotate';
  if(this.bar) this.bar.querySelectorAll('button').forEach(function(b){ b.classList.toggle('on',b.dataset.v===(name||'3d')); b.setAttribute('aria-pressed',b.dataset.v===(name||'3d')); });
};
function addViewBar(v){
  var bar=document.createElement('div'); bar.className='vbar'; bar.setAttribute('role','group'); bar.setAttribute('aria-label','Figure view');
  [['3d','3D'],['front','Front'],['top','Top'],['side','Side']].forEach(function(o){ var b=document.createElement('button'); b.type='button'; b.dataset.v=o[0]; b.textContent=o[1]; b.onclick=function(){ v.setView(o[0]); }; bar.appendChild(b); });
  v.host.parentNode.appendChild(bar); v.bar=bar; v.lastFlat='front';
  var last=0,lx=0,ly=0;
  v.host.addEventListener('pointerup',function(e){ var now=performance.now();
    if(now-last<320&&Math.hypot(e.clientX-lx,e.clientY-ly)<24){ v.setView(v.flat?'3d':v.lastFlat); last=0; return; }
    last=now; lx=e.clientX; ly=e.clientY; });
  v.setView('3d');
}

/* ---------- Fig: one figure = one template Viz, with labels, a fitted orbit distance and the view buttons ----------
   spec: {az,el (deg), target, half, minHalfW, spin, build(root), labels:[{tex|text,p,dx,dy,cls}]} */
function Fig(cvEl,spec){
  var self=this, v=new Viz(cvEl.id,{yaw:spec.az*Math.PI/180,pitch:spec.el*Math.PI/180,dist:10,spin:spec.spin||0});
  var t=spec.target||[0,0,0]; v.target.set(t[0],t[1],t[2]);
  self.v=v; self.root=v.root;
  spec.build(v.root);
  self.labs=(spec.labels||[]).map(function(L){
    var outer=document.createElement('div'); outer.className='lab'+(L.cls?' '+L.cls:'');
    var span=document.createElement('span'); span.style.cssText='position:relative;left:'+(L.dx||0)+'px;top:'+(L.dy||0)+'px';
    if(L.tex) katex.render(L.tex,span,{throwOnError:false}); else span.textContent=L.text;
    outer.appendChild(span); v.host.appendChild(outer);
    var p=V(L.p[0],L.p[1],L.p[2]); v.labels.push({el:outer,p:p,span:span,dx:L.dx,dy:L.dy,angle:!!(L.tex&&ANGLE_TEX.test(L.tex))});
    return {el:span,p:p};
  });
  var half=spec.half, minW=spec.minHalfW||spec.half, TAN=Math.tan(16*Math.PI/180);
  v.anim=function(){ var w=v.host.clientWidth,h=v.host.clientHeight; if(!w||!h) return; v.dist=Math.max(half,minW*h/w)/TAN*1.04; };
  self.touch=function(){ v.boxDirty=true; };
  addViewBar(v);
}

/* ---------- helpers ---------- */
var DEG=180/Math.PI;
function setRO(id,lines){ var el=$(id); el.innerHTML=''; lines.forEach(function(t){ var d=document.createElement('div'); el.appendChild(d); katex.render(t,d,{throwOnError:false}); fitOne(d,d.querySelector('.katex')); }); }
function r1(x,d){ var k=Math.pow(10,d==null?1:d); var v=Math.round(x*k)/k; return (Object.is(v,-0)?0:v).toString(); }
function chipRow(id,items,exclusive){ var box=$(id); items.forEach(function(it){ var b=document.createElement('button'); b.type='button'; b.className='chip'+(it.on?' on':''); b.innerHTML=it.label;
  b.addEventListener('click',function(){ if(exclusive&&!it.mo){ box.querySelectorAll('.chip').forEach(function(c){ if(!c.mo) c.classList.remove('on'); }); b.classList.add('on'); } it.fn(b); }); b.mo=!!it.mo; box.appendChild(b); }); }
function ang3(a,b){ return Math.acos(Math.max(-1,Math.min(1,a.dot(b)/(a.length()*b.length())))); }
function rng(seed){ return function(){ seed|=0; seed=seed+0x6D2B79F5|0; var t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
function cl(x){ return Math.abs(x)<1e-9?0:x; }
/* number for KaTeX: 3 significant figures, powers of ten outside 0.01 … 99999 */
function tx(x,sig){ sig=sig||3; x=cl(x); if(x===0) return '0'; var e=Math.floor(Math.log10(Math.abs(x))); if(e>=-2&&e<=4) return String(parseFloat(x.toPrecision(sig))); var mm=parseFloat((x/Math.pow(10,e)).toPrecision(sig)); return mm+'\\times10^{'+e+'}'; }
function wrapPi(a){ while(a>Math.PI) a-=2*Math.PI; while(a<=-Math.PI) a+=2*Math.PI; return a; }

/* 2D graph on a canvas.plot; set(x) moves the marker */
function Plot(cv,spec){
  var ctx,W=1,H=1,mark=null,pad={l:44,r:10,t:10,b:30};
  function X(x){ return pad.l+(x-spec.x0)/(spec.x1-spec.x0)*(W-pad.l-pad.r); }
  function Yy(y){ return H-pad.b-(y-spec.y0)/(spec.y1-spec.y0)*(H-pad.t-pad.b); }
  function txt(t,x,y,al,col){ ctx.fillStyle=col||'#5b6575'; ctx.textAlign=al||'center'; ctx.fillText(t,x,y); }
  function draw(){
    if(!ctx) return; ctx.clearRect(0,0,W,H); ctx.font='500 11px Inter,system-ui,sans-serif';
    ctx.strokeStyle='rgba(28,36,48,.10)'; ctx.lineWidth=1;
    spec.tx.forEach(function(t){ ctx.beginPath(); ctx.moveTo(X(t),pad.t); ctx.lineTo(X(t),H-pad.b); ctx.stroke(); txt((spec.fmtx||String)(t),X(t),H-pad.b+14); });
    spec.ty.forEach(function(t){ ctx.beginPath(); ctx.moveTo(pad.l,Yy(t)); ctx.lineTo(W-pad.r,Yy(t)); ctx.stroke(); txt((spec.fmt||String)(t),pad.l-5,Yy(t)+4,'right'); });
    ctx.strokeStyle='#1f2937'; ctx.lineWidth=1.3; ctx.beginPath(); ctx.moveTo(pad.l,pad.t); ctx.lineTo(pad.l,H-pad.b); ctx.lineTo(W-pad.r,H-pad.b); ctx.stroke();
    if(spec.y0<0&&spec.y1>0){ ctx.beginPath(); ctx.moveTo(pad.l,Yy(0)); ctx.lineTo(W-pad.r,Yy(0)); ctx.stroke(); }
    txt(spec.xl,(pad.l+W-pad.r)/2,H-4);
    spec.curves.forEach(function(c){ ctx.strokeStyle=c.color; ctx.lineWidth=2.2; ctx.beginPath();
      for(var i=0;i<=240;i++){ var x=spec.x0+(spec.x1-spec.x0)*i/240, y=c.f(x); if(i) ctx.lineTo(X(x),Yy(y)); else ctx.moveTo(X(x),Yy(y)); } ctx.stroke(); });
    ctx.textAlign=spec.lg=='c'?'center':'left'; spec.curves.forEach(function(c,i){ ctx.fillStyle=c.color; ctx.fillText(c.name,spec.lg=='c'?X((spec.x0+spec.x1)/2):pad.l+8,pad.t+12+i*14); });
    if(mark!=null){ ctx.setLineDash([4,3]); ctx.strokeStyle='#555'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(X(mark),pad.t); ctx.lineTo(X(mark),H-pad.b); ctx.stroke(); ctx.setLineDash([]);
      spec.curves.forEach(function(c){ ctx.fillStyle=c.color; ctx.beginPath(); ctx.arc(X(mark),Yy(c.f(mark)),4.5,0,7); ctx.fill(); ctx.strokeStyle='#fff'; ctx.lineWidth=1.5; ctx.stroke(); }); }
  }
  function size(){ var r=cv.getBoundingClientRect(); W=Math.max(80,r.width); H=Math.max(80,r.height); var d=Math.min(window.devicePixelRatio||1,2); cv.width=W*d; cv.height=H*d; ctx=cv.getContext('2d'); ctx.setTransform(d,0,0,d,0,0); draw(); }
  this.set=function(x){ mark=x; draw(); };
  new ResizeObserver(size).observe(cv); size();
}

/* labelled range sliders in a .sl box. defs: {k,label,unit,min,max,step,val,fmt,on}. set(k,v) updates without calling on(); enable(k,bool) */
function Sliders(id,defs){
  var box=$(id), ins={}, outs={}, fm={};
  defs.forEach(function(d){
    var l=document.createElement('label'), f=d.fmt||function(v){ return String(+(+v).toFixed(2)); };
    l.innerHTML='<span>'+d.label+' = <b></b>'+(d.unit?' '+d.unit:'')+'</span><input type="range" min="'+d.min+'" max="'+d.max+'" step="'+d.step+'" value="'+d.val+'" aria-label="'+d.label.replace(/<[^>]+>/g,'')+'">';
    box.appendChild(l); var inp=l.querySelector('input'), out=l.querySelector('b'); ins[d.k]=inp; outs[d.k]=out; fm[d.k]=f; out.textContent=f(d.val);
    inp.addEventListener('input',function(){ out.textContent=f(+inp.value); d.on(+inp.value); });
  });
  return {set:function(k,v){ if(!ins[k]) return; ins[k].value=v; outs[k].textContent=fm[k](v); },
          enable:function(k,on){ if(ins[k]) ins[k].disabled=!on; }};
}
