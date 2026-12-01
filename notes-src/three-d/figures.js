/* ================= Three Dimensional Geometry: figures (all numbers from G3 in model.js) =================
   Book axes: X towards the reader, Y to the right, Z up. In three.js (y up) a book point (x, y, z) is drawn at (y, z, x). */
function g3V(p,s,c){ c=c||[0,0,0]; s=s||1; return V((p[1]-c[1])*s,(p[2]-c[2])*s,(p[0]-c[0])*s); }
/* ---------- clean figure style: soft shaded solids, thin axes, a light panel with a title, formula and legend ---------- */
var C3={red:0xe0533f,green:0x2e8b6e,blue:0x2b56c4,navy:0x1d2f6f,teal:0x14857a,purple:0x7b4fbf,ink:0x2a2f3a};
var HEX={red:'#d9483a',green:'#24876a',blue:'#2b56c4',navy:'#1d2f6f',teal:'#14857a',purple:'#7b4fbf',ink:'#2a2f3a'};
function g3Mat(color,op){ var t=op!=null&&op<1; return new THREE.MeshPhongMaterial({color:color,shininess:50,specular:0x2a2a2a,transparent:t,opacity:t?op:1,depthWrite:!t}); }
function g3Rod(a,b,r,color,op){ var d=b.clone().sub(a), L=d.length(); if(L<1e-6) return new THREE.Group();
  var m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,L,16),g3Mat(color,op)); m.position.copy(a).addScaledVector(d,.5); m.quaternion.setFromUnitVectors(Y,d.normalize()); return m; }
function g3Arrow(from,dir,len,color,r,head){ r=r||.022; head=head||Math.min(.26,len*.36);
  var g=new THREE.Group(), u=dir.clone().normalize(), sh=Math.max(.01,len-head);
  g.add(g3Rod(from,from.clone().addScaledVector(u,sh),r,color));
  var c=new THREE.Mesh(new THREE.ConeGeometry(r*3.1,head,20),g3Mat(color)); c.position.copy(from).addScaledVector(u,sh+head/2); c.quaternion.setFromUnitVectors(Y,u); g.add(c); return g; }
function g3Dot(p,color,r){ var m=new THREE.Mesh(new THREE.SphereGeometry(r||.07,24,16),g3Mat(color||C3.ink)); m.position.copy(p); return m; }
function g3Curve(pts,r,color,op,closed){ return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,!!closed),Math.max(16,pts.length*2),r,8,!!closed),g3Mat(color,op)); }
/* a circle with centre c, normal n and radius rad, drawn as a thin tube */
function g3Ring(c,n,rad,r,color,op){ n=n.clone().normalize(); var a=Math.abs(n.y)<.9?V(0,1,0):V(1,0,0), u=a.clone().cross(n).normalize(), w=n.clone().cross(u), pts=[];
  for(var i=0;i<72;i++){ var t=i/72*Math.PI*2; pts.push(c.clone().addScaledVector(u,rad*Math.cos(t)).addScaledVector(w,rad*Math.sin(t))); }
  return g3Curve(pts,r,color,op,true); }
/* thin axes with small heads, like a printed plot */
function g3Axes(root,neg,pos){
  var O=V(0,0,0);
  [V(0,0,1),V(1,0,0),V(0,1,0)].forEach(function(u){
    root.add(mkLine([u.clone().multiplyScalar(-Math.max(neg,0)),u.clone().multiplyScalar(pos-.14)],0x4a5263,.75));
    var c=new THREE.Mesh(new THREE.ConeGeometry(.035,.16,14),g3Mat(0x4a5263)); c.position.copy(u.clone().multiplyScalar(pos-.08)); c.quaternion.setFromUnitVectors(Y,u); root.add(c); });
}
/* the faint sphere of directions: a translucent shell with a few meridians and parallels */
function g3Guide(root,R){
  var m=new THREE.Mesh(new THREE.SphereGeometry(R,48,32),new THREE.MeshPhongMaterial({color:0xdfe6ef,shininess:20,transparent:true,opacity:.2,depthWrite:false}));
  root.add(m);
  for(var k=0;k<6;k++){ var a=k/6*Math.PI, pts=[]; for(var i=0;i<=72;i++){ var t=i/72*Math.PI*2; pts.push(V(R*Math.sin(t)*Math.cos(a),R*Math.cos(t),R*Math.sin(t)*Math.sin(a))); } root.add(mkLine(pts,0x7d8796,.16)); }
  [-.5,0,.5].forEach(function(h){ root.add(circleY(R*Math.sqrt(1-h*h),R*h,0x7d8796,.16)); });
}
/* a translucent box with its edges (the room of Fig 11.5) */
function g3Box(w,h,d,pos){ var g=new THREE.Group(), geo=new THREE.BoxGeometry(w,h,d);
  g.add(new THREE.Mesh(geo,new THREE.MeshPhongMaterial({color:0xe4e9f0,shininess:10,transparent:true,opacity:.32,depthWrite:false})));
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),new THREE.LineBasicMaterial({color:0x6b7484,transparent:true,opacity:.7})));
  g.position.copy(pos); return g; }
/* the figure's head: TITLE, the key formula, and a colour legend with live values */
function g3Head(id,title,formula,legend){
  var el=$(id); if(!el) return;
  if(!el.firstChild){ el.innerHTML='<div class="t"></div><div class="f"></div><div class="l"></div>'; }
  el.querySelector('.t').textContent=title;
  if(el._f!==formula){ el._f=formula; katex.render('\\displaystyle '+formula,el.querySelector('.f'),{throwOnError:false}); }
  var l=el.querySelector('.l'); l.innerHTML='';
  legend.forEach(function(it){ var sp=document.createElement('span'); sp.style.color=HEX[it[1]]||it[1]; katex.render(it[0],sp,{throwOnError:false}); l.appendChild(sp); });
}
/* the arc for the angle between directions u and v at c; returns null when the angle is 0° or 180° */
function g3Arc(c,u,v,r,color){
  u=u.clone().normalize(); v=v.clone().normalize();
  var th=Math.acos(clamp(u.dot(v),-1,1)), w=v.clone().sub(u.clone().multiplyScalar(Math.cos(th)));
  if(w.length()<1e-6) return null; w.normalize();
  var l=arcLine(c,u,w,r,0,th,color,1), pa=l.geometry.attributes.position, pts=[];
  for(var i=0;i<pa.count;i++) pts.push(V(pa.getX(i),pa.getY(i),pa.getZ(i)));
  l.add(g3Curve(pts,.012,color));
  l.userData.lab=c.clone().addScaledVector(u,r*1.4*Math.cos(th/2)).addScaledVector(w,r*1.4*Math.sin(th/2));
  return l;
}
function g3Right(at,u,v,sz,color){ u=u.clone().normalize().multiplyScalar(sz); v=v.clone().normalize().multiplyScalar(sz);
  return mkLine([at.clone().add(u),at.clone().add(u).add(v),at.clone().add(v)],color||INK,.9); }

/* ---------- exact numbers for the answers ---------- */
function g3gcd(a,b){ a=Math.abs(a); b=Math.abs(b); while(b){ var t=a%b; a=b; b=t; } return a||1; }
function g3sqf(S){ var k=1,s=S,i; for(i=2;i*i<=s;i++){ while(s%(i*i)===0){ s/=i*i; k*=i; } } return [k,s]; }
function g3surd(k,s){ return s===1?String(k):(k===1?'':String(k))+'\\sqrt{'+s+'}'; }
function g3int(x){ return Math.abs(x-Math.round(x))<1e-9; }
/* a/b as a reduced fraction */
function g3frac(a,b){ if(b<0){ a=-a; b=-b; } var g=g3gcd(a,b); a/=g; b/=g; return b===1?String(a):(a<0?'-':'')+'\\frac{'+Math.abs(a)+'}{'+b+'}'; }
/* a/√S, simplified (S > 0) */
function g3fs(a,S){
  if(a===0) return '0'; var ks=g3sqf(S), g=g3gcd(a,ks[0]), num=Math.abs(a/g), den=g3surd(ks[0]/g,ks[1]);
  return (a<0?'-':'')+(den==='1'?String(num):'\\frac{'+num+'}{'+den+'}');
}
/* √C/√B, simplified */
function g3rs(C,B){
  if(C===0) return '0'; var a=g3sqf(C), b=g3sqf(B), g, n, d;
  if(b[1]===1){ g=g3gcd(a[0],b[0]); n=g3surd(a[0]/g,a[1]); d=b[0]/g; }
  else { var p=g3sqf(C*B); g=g3gcd(p[0],B); n=g3surd(p[0]/g,p[1]); d=B/g; }
  return d===1?n:'\\frac{'+n+'}{'+d+'}';
}
function g3num(x,d){ x=cl(x); return g3int(x)?String(Math.round(x)):String(+x.toFixed(d==null?3:d)); }
function g3pt(p){ return '('+p.map(function(x){ return g3num(x,2); }).join(',\\,')+')'; }
/* 2\hat i-\hat j+4\hat k */
function g3vec(v){
  var s='', u=['\\hat i','\\hat j','\\hat k'];
  v.forEach(function(c,i){ c=cl(c); if(!c) return; var a=Math.abs(c), t=(g3int(a)&&Math.round(a)===1?'':g3num(a,2))+u[i];
    s+=(c<0?'-':(s?'+':''))+t; });
  return s||'\\vec 0';
}
/* x-5, y+4, z */
function g3sh(n,c){ c=cl(c); return c===0?n:n+(c<0?'+':'-')+g3num(Math.abs(c),2); }
function g3cart(A,b){ return ['x','y','z'].map(function(n,i){ return '\\frac{'+g3sh(n,A[i])+'}{'+g3num(b[i],2)+'}'; }).join('='); }
function g3m(t){ return '<span class="m" data-tex="'+t.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')+'"></span>'; }
function g3e(t){ return '<div class="eq" data-tex="'+t.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')+'"></div>'; }
/* the live "Try this" box: the question and its worked answer change with the figure */
function g3Q(id,q,steps,title){
  var el=$(id); if(!el) return; var d=el.querySelector('details'), open=!!(d&&d.open);
  el.innerHTML='<b>'+(title||'Try this · changes with the figure')+'</b><p>'+q+'</p><details'+(open?' open':'')+'><summary>Show the solution</summary>'+steps+'</details>';
  el.querySelectorAll('[data-tex]').forEach(renderEq);
  el.querySelectorAll('.eq .eb').forEach(function(b){ fitOne(b,b.querySelector('.katex')); });
}
function g3ang(r){ return g3num(r*DEG,1)+'^\\circ'; }
/* cos of a "nice" angle in exact form, else a decimal */
function g3cos(deg){
  var t={0:'1',30:'\\frac{\\sqrt3}{2}',45:'\\frac{1}{\\sqrt2}',60:'\\frac12',90:'0',120:'-\\frac12',135:'-\\frac{1}{\\sqrt2}',150:'-\\frac{\\sqrt3}{2}',180:'-1'};
  var k=Math.round(deg*1e6)/1e6; return t[k]!==undefined?t[k]:g3num(Math.cos(deg/DEG));
}

/* ================= Fig 11.1: direction cosines (angles α, β, γ with the axes) ================= */
(function(){
  var GA=30, PH=90, RR=2.4, REV=false, dyn=null, fig, sl;
  function rebuild(){
    var d=G3.dirFromPolar(GA/DEG,PH/DEG); if(REV) d=G3.mul(d,-1);
    var a=G3.angles(d), u=g3V(d), P=u.clone().multiplyScalar(RR), O=V(0,0,0);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    dyn.add(g3Rod(u.clone().multiplyScalar(-1.2),u.clone().multiplyScalar(3.3),.012,C3.ink));
    dyn.add(g3Arrow(O,u,RR,C3.navy,.03));
    var X=V(0,0,1), Yv=V(1,0,0), Z=V(0,1,0);
    [[X,P.z],[Yv,P.x],[Z,P.y]].forEach(function(q){ var f=q[0].clone().multiplyScalar(q[1]); if(f.distanceTo(P)>.02) dyn.add(mkLine([P,f],GREY,.9,true)); dyn.add(g3Dot(f,GREY,.045)); });
    var arcs=[g3Arc(O,X,u,.7,C3.red),g3Arc(O,Yv,u,.95,C3.green),g3Arc(O,Z,u,1.2,C3.blue)];
    arcs.forEach(function(l){ if(l) dyn.add(l); });
    g3Guide(dyn,RR);
    [[X,a[0],C3.red],[Yv,a[1],C3.green],[Z,a[2],C3.blue]].forEach(function(q){ if(Math.sin(q[1])>.02) dyn.add(g3Ring(q[0].clone().multiplyScalar(RR*Math.cos(q[1])),q[0],RR*Math.sin(q[1]),.009,q[2],.8)); });
    dyn.add(g3Dot(P,C3.navy,.08));
    fig.root.add(dyn); fig.touch();
    var L=fig.labs, fb=[X,Yv,Z];
    for(var i=0;i<3;i++) L[i].p.copy(arcs[i]?arcs[i].userData.lab:fb[i].clone().multiplyScalar(.8));
    L[3].p.copy(P); L[4].p.copy(u.clone().multiplyScalar(3.3));
    var l=d[0],m=d[1],n=d[2], A=a.map(function(x){ return x*DEG; });
    g3Head('fh1','Direction cosines','l=\\cos\\alpha,\\quad m=\\cos\\beta,\\quad n=\\cos\\gamma',[['\\alpha='+g3num(A[0],1)+'^\\circ','red'],['\\beta='+g3num(A[1],1)+'^\\circ','green'],['\\gamma='+g3num(A[2],1)+'^\\circ','blue'],['l^2+m^2+n^2=1','ink']]);
    setRO('ro1',['\\alpha='+g3num(A[0],1)+'^\\circ,\\ \\beta='+g3num(A[1],1)+'^\\circ,\\ \\gamma='+g3num(A[2],1)+'^\\circ',
      'l=\\cos\\alpha='+g3num(l)+',\\ m='+g3num(m)+',\\ n='+g3num(n),
      'l^2+m^2+n^2='+g3num(l*l+m*m+n*n)+',\\quad P=(lr,mr,nr)='+g3pt([l*RR,m*RR,n*RR])+',\\ r='+g3num(RR,1)]);
    var Ar=A.map(function(x){ return Math.round(x*10)/10; });
    g3Q('q1','A line makes angles '+g3m(Ar[0]+'^\\circ')+', '+g3m(Ar[1]+'^\\circ')+' and '+g3m(Ar[2]+'^\\circ')+' with the x, y and z-axes. Find its direction cosines. What are they for the same line drawn in the opposite direction?',
      '<p>The direction cosines are the cosines of these angles:</p>'+g3e('l=\\cos '+Ar[0]+'^\\circ='+g3cos(Ar[0])+',\\ m=\\cos '+Ar[1]+'^\\circ='+g3cos(Ar[1])+',\\ n=\\cos '+Ar[2]+'^\\circ='+g3cos(Ar[2]))+
      '<p>Check: '+g3m('l^2+m^2+n^2='+g3num(l*l+m*m+n*n))+'. Reversed, the angles become '+g3m('180^\\circ-\\alpha,\\ 180^\\circ-\\beta,\\ 180^\\circ-\\gamma')+', so the d.c.\'s are '+g3m('-l,\\,-m,\\,-n')+' = '+g3m(g3pt([-l,-m,-n]))+'.</p>');
    sl.set('ga',GA); sl.set('ph',PH); sl.set('r',RR);
  }
  fig=new Fig($('cv1'),{az:35,el:22,half:2.1,minHalfW:3.2,target:[.6,.9,.6],
    build:function(s){ g3Axes(s,1.2,3.2); s.add(g3Dot(V(0,0,0),INK,.05)); },
    labels:[{tex:'\\alpha',p:[0,0,1],dx:0,dy:0},{tex:'\\beta',p:[1,0,0],dx:0,dy:0},{tex:'\\gamma',p:[0,1,0],dx:0,dy:0},{tex:'P',p:[1,1,1],dx:12,dy:-10},{tex:'L',p:[2,2,2],dx:10,dy:-6},
      {tex:'O',p:[0,0,0],dx:-12,dy:10},{tex:'X',p:[0,0,3.35],dx:-6,dy:8},{tex:'Y',p:[3.35,0,0],dx:6,dy:6},{tex:'Z',p:[0,3.35,0],dx:10,dy:0}]});
  sl=Sliders('sl1',[{k:'ga',label:'γ',unit:'°',min:0,max:180,step:5,val:GA,fmt:function(v){ return String(Math.round(v)); },on:function(v){ GA=v; REV=false; rebuild(); }},
    {k:'ph',label:'turn about OZ',unit:'°',min:0,max:360,step:5,val:PH,fmt:function(v){ return String(Math.round(v)); },on:function(v){ PH=v; REV=false; rebuild(); }},
    {k:'r',label:'r = OP',unit:'',min:1,max:3,step:.1,val:RR,fmt:function(v){ return (+v).toFixed(1); },on:function(v){ RR=v; rebuild(); }}]);
  chipRow('ch1',[{label:'Example 1',mo:true,fn:function(){ GA=30; PH=90; REV=false; rebuild(); }},
    {label:'Ex 11.1 Q1',mo:true,fn:function(){ GA=45; PH=270; REV=false; rebuild(); }},
    {label:'Equal angles',mo:true,fn:function(){ GA=Math.acos(1/Math.sqrt(3))*DEG; PH=45; REV=false; rebuild(); }},
    {label:'x-axis',mo:true,fn:function(){ GA=90; PH=0; REV=false; rebuild(); }},
    {label:'Reverse the line',mo:true,fn:function(){ REV=!REV; rebuild(); }}],false);
  rebuild();
})();

/* ================= Fig 11.2: the line through two points P and Q ================= */
(function(){
  var P=[2,1,1], Q=[3,3,3], S=.7, dyn=null, fig, sl;
  function rebuild(){
    var p=g3V(P,S), q=g3V(Q,S), Rp=g3V([P[0],P[1],0],S), Sp=g3V([Q[0],Q[1],0],S), N=g3V([Q[0],Q[1],P[2]],S);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    var dir=q.clone().sub(p);
    dyn.add(g3Rod(p.clone().addScaledVector(dir,-.25),q.clone().addScaledVector(dir,.3),.024,C3.navy));
    dyn.add(mkLine([p,Rp],GREY,.9,true)); dyn.add(mkLine([q,Sp],GREY,.9,true)); dyn.add(mkLine([Rp,Sp],GREY,.7,true));
    if(N.distanceTo(p)>.02) dyn.add(g3Rod(p,N,.014,C3.teal));
    if(N.distanceTo(p)>.05&&N.distanceTo(q)>.05) dyn.add(g3Right(N,p.clone().sub(N),q.clone().sub(N),.16,C3.teal));
    var arc=N.distanceTo(q)>.05?g3Arc(q,N.clone().sub(q),p.clone().sub(q),.55,C3.blue):null; if(arc) dyn.add(arc);
    [p,q].forEach(function(x){ dyn.add(g3Dot(x,C3.navy,.08)); }); [Rp,Sp,N].forEach(function(x){ dyn.add(g3Dot(x,GREY,.05)); });
    fig.root.add(dyn); fig.touch();
    var L=fig.labs; L[0].p.copy(p); L[1].p.copy(q); L[2].p.copy(Rp); L[3].p.copy(Sp); L[4].p.copy(N); L[5].p.copy(arc?arc.userData.lab:q);
    var D=G3.sub(Q,P), S2=G3.dot(D,D), PQ=Math.sqrt(S2);
    g3Head('fh2','Line through two points','(l,m,n)=\\left(\\tfrac{x_2-x_1}{PQ},\\tfrac{y_2-y_1}{PQ},\\tfrac{z_2-z_1}{PQ}\\right)',[['PQ='+g3num(PQ),'navy'],['\\gamma='+g3ang(Math.acos(D[2]/PQ)),'blue'],['PN\\parallel\\text{XY-plane}','teal']]);
    setRO('ro2',['PQ=\\sqrt{(x_2-x_1)^2+(y_2-y_1)^2+(z_2-z_1)^2}='+g3surd.apply(null,g3sqf(S2))+(g3int(PQ)?'':'\\approx'+g3num(PQ)),
      'l='+g3fs(D[0],S2)+',\\ m='+g3fs(D[1],S2)+',\\ n='+g3fs(D[2],S2),
      '\\cos\\gamma=\\frac{NQ}{PQ}=\\frac{z_2-z_1}{PQ}='+g3fs(D[2],S2)+',\\quad\\gamma='+g3ang(Math.acos(D[2]/PQ))]);
    g3Q('q2','Find the direction cosines of the line joining '+g3m('P'+g3pt(P))+' and '+g3m('Q'+g3pt(Q))+'.',
      '<p>Direction ratios: '+g3m('x_2-x_1,\\ y_2-y_1,\\ z_2-z_1')+' = '+g3m(D.join(',\\ '))+'.</p>'+
      g3e('PQ=\\sqrt{'+D.map(function(x){ return x<0?'('+x+')^2':x+'^2'; }).join('+')+'}=\\sqrt{'+S2+'}'+(g3sqf(S2)[0]>1?'='+g3surd.apply(null,g3sqf(S2)):''))+
      '<p>So the direction cosines (from P to Q) are</p>'+g3e(g3fs(D[0],S2)+',\\ '+g3fs(D[1],S2)+',\\ '+g3fs(D[2],S2))+
      '<p>From Q to P they are the negatives.</p>');
    sl.set('x1',P[0]); sl.set('y1',P[1]); sl.set('z1',P[2]); sl.set('x2',Q[0]); sl.set('y2',Q[1]); sl.set('z2',Q[2]);
  }
  fig=new Fig($('cv2'),{az:30,el:20,half:1.75,minHalfW:2.6,target:[1.3,1.1,1.5],
    build:function(s){ g3Axes(s,.3,3.9); var pl=new THREE.Mesh(new THREE.PlaneGeometry(5*S,5*S),g3Mat(0xe6ebf1,.5)); pl.material.side=THREE.DoubleSide; pl.rotation.x=-Math.PI/2; pl.position.set(2.5*S,-.002,2.5*S); s.add(pl); var i; for(i=1;i<=5;i++){ s.add(mkLine([V(0,0,i*S),V(5*S,0,i*S)],INK,.08)); s.add(mkLine([V(i*S,0,0),V(i*S,0,5*S)],INK,.08)); } },
    labels:[{tex:'P',p:[0,0,0],dx:-12,dy:-8},{tex:'Q',p:[0,0,0],dx:12,dy:-8},{tex:'R',p:[0,0,0],dx:-10,dy:10},{tex:'S',p:[0,0,0],dx:10,dy:10},{tex:'N',p:[0,0,0],dx:12,dy:6},{tex:'\\gamma',p:[0,0,0],dx:0,dy:0},
      {tex:'O',p:[0,0,0],dx:-12,dy:10},{tex:'X',p:[0,0,4],dx:-6,dy:8},{tex:'Y',p:[4,0,0],dx:6,dy:6},{tex:'Z',p:[0,4,0],dx:10,dy:0}]});
  var f=function(v){ return String(Math.round(v)); };
  sl=Sliders('sl2',[{k:'x1',label:'x<sub>1</sub>',min:0,max:3,step:1,val:P[0],fmt:f,on:function(v){ P[0]=v; rebuild(); }},
    {k:'y1',label:'y<sub>1</sub>',min:0,max:3,step:1,val:P[1],fmt:f,on:function(v){ P[1]=v; rebuild(); }},
    {k:'z1',label:'z<sub>1</sub>',min:0,max:2,step:1,val:P[2],fmt:f,on:function(v){ P[2]=v; rebuild(); }},
    {k:'x2',label:'x<sub>2</sub>',min:0,max:5,step:1,val:Q[0],fmt:f,on:function(v){ Q[0]=v; rebuild(); }},
    {k:'y2',label:'y<sub>2</sub>',min:0,max:5,step:1,val:Q[1],fmt:f,on:function(v){ Q[1]=v; rebuild(); }},
    {k:'z2',label:'z<sub>2</sub>',min:3,max:5,step:1,val:Q[2],fmt:f,on:function(v){ Q[2]=v; rebuild(); }}]);
  chipRow('ch2',[{label:'Reset',mo:true,fn:function(){ P=[2,1,1]; Q=[3,3,3]; rebuild(); }},{label:'P (0, 0, 0)',mo:true,fn:function(){ P=[0,0,0]; rebuild(); }},{label:'PQ vertical',mo:true,fn:function(){ Q[0]=P[0]; Q[1]=P[1]; rebuild(); }}],false);
  rebuild();
})();

/* ================= Example 5: are A, B, C collinear? ================= */
(function(){
  var A=[2,3,-4], B=[1,-2,3], T=-1, K=0, S=.12, C0=[1.5,.5,-.5], dyn=null, fig, sl;
  function C(){ return G3.add(G3.add(A,G3.mul(G3.sub(B,A),T)),G3.mul([5,-1,0],K)); }
  function rebuild(){
    var c=C(), a=g3V(A,S,C0), b=g3V(B,S,C0), cc=g3V(c,S,C0);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    var u=b.clone().sub(a);
    dyn.add(mkLine([a.clone().addScaledVector(u,-2.6),a.clone().addScaledVector(u,3.4)],GREY,.6,true));
    dyn.add(g3Rod(a,b,.026,C3.blue)); dyn.add(g3Rod(b,cc,.026,C3.red));
    [[a,C3.blue],[b,INK],[cc,C3.red]].forEach(function(x){ dyn.add(g3Dot(x[0],x[1],.08)); });
    fig.root.add(dyn); fig.touch();
    var L=fig.labs; L[0].p.copy(a); L[1].p.copy(b); L[2].p.copy(cc);
    var ab=G3.sub(B,A), bc=G3.sub(c,B), col=G3.parallel(ab,bc), k=null;
    for(var i=0;i<3;i++) if(ab[i]){ k=bc[i]/ab[i]; break; }
    g3Head('fh3','Collinear points','\\overrightarrow{BC}=k\\,\\overrightarrow{AB},\\ \\text{B common}',[['AB:\\ '+ab.join(',\\,'),'blue'],['BC:\\ '+bc.join(',\\,'),'red'],[col?'\\text{collinear}':'\\text{not collinear}',col?'green':'red']]);
    setRO('ro3',['A'+g3pt(A)+',\\ B'+g3pt(B)+',\\ C'+g3pt(c),
      '\\text{AB: }'+ab.join(',\\,')+'\\qquad\\text{BC: }'+bc.join(',\\,'),
      col?'\\text{BC}='+g3num(k,2)+'\\times\\text{AB}\\ \\Rightarrow\\ \\text{collinear}':'\\text{not proportional}\\ \\Rightarrow\\ \\text{not collinear}']);
    g3Q('q3','Check whether the points '+g3m('A'+g3pt(A))+', '+g3m('B'+g3pt(B))+' and '+g3m('C'+g3pt(c))+' are collinear.',
      '<p>Direction ratios of AB: '+g3m(ab.join(',\\ '))+'. Direction ratios of BC: '+g3m(bc.join(',\\ '))+'.</p>'+
      (col?'<p>Each ratio of BC is '+g3m(g3num(k,2))+' times that of AB, so AB ∥ BC. The point B is common to both, so <b>A, B, C are collinear</b>.</p>'
          :'<p>'+g3m(bc.map(function(x,i){ return ab[i]?'\\frac{'+x+'}{'+ab[i]+'}':'\\frac{'+x+'}{0}'; }).join(',\\ '))+' are not all equal (equivalently '+g3m('\\overrightarrow{AB}\\times\\overrightarrow{BC}\\ne\\vec 0')+'), so AB is not parallel to BC: <b>A, B, C are not collinear</b>.</p>'));
    sl.set('t',T); sl.set('k',K);
  }
  fig=new Fig($('cv3'),{az:35,el:22,half:1.9,minHalfW:2.9,target:[0,0,0],
    build:function(s){ var o=g3V([0,0,0],S,C0); s.add(mkLine([o.clone().add(V(0,0,-.4)),o.clone().add(V(0,0,1.2))],INK,.35)); s.add(mkLine([o.clone().add(V(-.4,0,0)),o.clone().add(V(1.2,0,0))],INK,.35)); s.add(mkLine([o.clone().add(V(0,-.4,0)),o.clone().add(V(0,1.2,0))],INK,.35)); s.add(g3Dot(o,INK,.04)); },
    labels:[{tex:'A',p:[0,0,0],dx:-12,dy:-8},{tex:'B',p:[0,0,0],dx:12,dy:-8},{tex:'C',p:[0,0,0],dx:12,dy:8}]});
  var f=function(v){ return String(Math.round(v)); };
  sl=Sliders('sl3',[{k:'t',label:'slide C along AB, t',min:-2,max:2,step:1,val:T,fmt:f,on:function(v){ T=v; rebuild(); }},
    {k:'k',label:'push C off the line, k',min:-2,max:2,step:1,val:K,fmt:f,on:function(v){ K=v; rebuild(); }}]);
  chipRow('ch3',[{label:'Example 5',mo:true,fn:function(){ T=-1; K=0; rebuild(); }},{label:'Off the line',mo:true,fn:function(){ K=1; rebuild(); }}],false);
  rebuild();
})();

/* ================= Fig 11.3: r = a + λb ================= */
(function(){
  var A=[2,1,2], b=[-1,3,1], LAM=1, dyn=null, fig, sl;
  function rebuild(){
    var ext=[A,G3.point(A,b,1.6),G3.point(A,b,-1.6),G3.point(A,b,LAM)].map(function(p){ return Math.max.apply(null,p.map(Math.abs)); }), S=2.7/Math.max(2,Math.max.apply(null,ext));
    var Pp=G3.point(A,b,LAM), a=g3V(A,S), p=g3V(Pp,S), u=g3V(b,S), O=V(0,0,0);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    g3Axes(dyn,.5,3.2);
    if(u.length()>1e-6){
      dyn.add(g3Rod(a.clone().addScaledVector(u,-1.6),a.clone().addScaledVector(u,1.6),.012,C3.ink));
      var off=V(0,.7,0); dyn.add(g3Arrow(a.clone().add(off),u,u.length(),C3.purple,.022));
      if(Math.abs(LAM)>.01) dyn.add(g3Arrow(a,u.clone().multiplyScalar(Math.sign(LAM)),u.length()*Math.abs(LAM),C3.red,.02));
      fig.labs[6].p.copy(a.clone().add(off).addScaledVector(u,.55)); fig.labs[5].p.copy(a.clone().addScaledVector(u,1.6));
    }
    if(a.length()>.02) dyn.add(g3Arrow(O,a,a.length(),C3.teal,.024));
    if(p.length()>.02) dyn.add(g3Arrow(O,p,p.length(),C3.navy,.024));
    dyn.add(g3Dot(a,C3.teal,.07)); dyn.add(g3Dot(p,C3.navy,.08));
    fig.root.add(dyn); fig.touch(); fig.v.target.copy(a.clone().add(p).multiplyScalar(.5).lerp(V(.6,.6,.6),.5));
    var L=fig.labs; L[0].p.copy(a); L[1].p.copy(p); L[2].p.copy(a.clone().multiplyScalar(.55)); L[3].p.copy(p.clone().multiplyScalar(.55));
    L[7].p.set(0,0,3.35); L[8].p.set(3.35,0,0); L[9].p.set(0,3.35,0);
    g3Head('fh4','Equation of a line','\\vec r=\\vec a+\\lambda\\vec b',[['\\vec a','teal'],['\\vec b','purple'],['\\lambda\\vec b,\\ \\lambda='+g3num(LAM,2),'red'],['\\vec r','navy']]);
    setRO('ro4',['\\vec r=\\vec a+\\lambda\\vec b=('+g3vec(A)+')+\\lambda('+g3vec(b)+')',
      '\\lambda='+g3num(LAM,2)+':\\quad P='+g3pt(Pp),
      g3cart(A,b)+'\\ (=\\lambda)']);
    var lp=LAM;
    g3Q('q4','Find the vector and the Cartesian equations of the line through '+g3m('A'+g3pt(A))+' parallel to '+g3m('\\vec b='+g3vec(b))+'. Which point of the line has '+g3m('\\lambda='+g3num(lp,2))+'?',
      '<p>Here '+g3m('\\vec a='+g3vec(A))+'. Vector form:</p>'+g3e('\\vec r='+g3vec(A)+'+\\lambda('+g3vec(b)+')')+
      '<p>The point A is '+g3m(g3pt(A))+' and the direction ratios are '+g3m(b.join(',\\ '))+', so the Cartesian form is</p>'+g3e(g3cart(A,b))+
      (b.some(function(x){ return x===0; })?'<p>A zero below a fraction only means that coordinate does not change along the line (that numerator is 0 too).</p>':'')+
      '<p>At '+g3m('\\lambda='+g3num(lp,2))+': '+g3m('x='+g3num(A[0])+(b[0]<0?'':'+')+g3num(b[0])+'('+g3num(lp,2)+')')+' and so on, giving '+g3m('P'+g3pt(Pp))+'.</p>');
    sl.set('lam',LAM); sl.set('a',b[0]); sl.set('b',b[1]); sl.set('c',b[2]); sl.set('x1',A[0]); sl.set('y1',A[1]); sl.set('z1',A[2]);
  }
  fig=new Fig($('cv4'),{az:35,el:20,half:2,minHalfW:2.9,target:[.8,.8,.6],
    build:function(){},
    labels:[{tex:'A',p:[0,0,0],dx:-10,dy:-10},{tex:'P',p:[0,0,0],dx:12,dy:-8},{tex:'\\vec a',p:[0,0,0],dx:-12,dy:0},{tex:'\\vec r',p:[0,0,0],dx:10,dy:8},{tex:'O',p:[0,0,0],dx:-12,dy:10},
      {tex:'l',p:[0,0,0],dx:8,dy:-8},{tex:'\\vec b',p:[0,0,0],dx:0,dy:-14},{tex:'X',p:[0,0,3.3],dx:-6,dy:8},{tex:'Y',p:[3.3,0,0],dx:6,dy:6},{tex:'Z',p:[0,3.3,0],dx:10,dy:0}]});
  var f=function(v){ return String(Math.round(v)); };
  sl=Sliders('sl4',[{k:'x1',label:'x<sub>1</sub>',min:-3,max:5,step:1,val:A[0],fmt:f,on:function(v){ A[0]=v; rebuild(); }},
    {k:'y1',label:'y<sub>1</sub>',min:-3,max:5,step:1,val:A[1],fmt:f,on:function(v){ A[1]=v; rebuild(); }},
    {k:'z1',label:'z<sub>1</sub>',min:-4,max:5,step:1,val:A[2],fmt:f,on:function(v){ A[2]=v; rebuild(); }},
    {k:'a',label:'a',min:-4,max:4,step:1,val:b[0],fmt:f,on:function(v){ b[0]=v; if(!G3.len(b)) b[0]=1; rebuild(); }},
    {k:'b',label:'b',min:-4,max:4,step:1,val:b[1],fmt:f,on:function(v){ b[1]=v; if(!G3.len(b)) b[1]=1; rebuild(); }},
    {k:'c',label:'c',min:-8,max:8,step:1,val:b[2],fmt:f,on:function(v){ b[2]=v; if(!G3.len(b)) b[2]=1; rebuild(); }},
    {k:'lam',label:'λ (move P)',min:-1.5,max:1.5,step:.25,val:LAM,fmt:function(v){ return String(+v); },on:function(v){ LAM=v; rebuild(); }}]);
  chipRow('ch4',[{label:'Reset',mo:true,fn:function(){ A=[2,1,2]; b=[-1,3,1]; LAM=1; rebuild(); }},{label:'Ex 11.2 Q4',mo:true,fn:function(){ A=[1,2,3]; b=[3,2,-2]; LAM=1; rebuild(); }},
    {label:'Example 6',mo:true,fn:function(){ A=[5,2,-4]; b=[3,2,-8]; LAM=.5; rebuild(); }},
    {label:'Ex 11.2 Q5',mo:true,fn:function(){ A=[2,-1,4]; b=[1,2,-1]; LAM=1; rebuild(); }}],false);
  rebuild();
})();

/* ================= Fig 11.4: the angle between two lines ================= */
(function(){
  var b1=[1,2,2], b2=[3,2,6], dyn=null, fig, sl;
  function rebuild(){
    var u=g3V(b1).normalize(), v=g3V(b2).normalize(), O=V(0,0,0), dt=G3.dot(b1,b2), vs=dt<0?v.clone().multiplyScalar(-1):v;
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    dyn.add(g3Rod(u.clone().multiplyScalar(-2.4),u.clone().multiplyScalar(2.8),.013,C3.blue));
    dyn.add(g3Rod(v.clone().multiplyScalar(-2.4),v.clone().multiplyScalar(2.8),.013,C3.red));
    var P=u.clone().multiplyScalar(2), Q=vs.clone().multiplyScalar(2);
    dyn.add(g3Arrow(O,u,2,C3.blue,.024)); dyn.add(g3Arrow(O,vs,2,C3.red,.024));
    var arc=g3Arc(O,u,vs,.9,INK); if(arc) dyn.add(arc);
    g3Guide(dyn,2);
    var thA=Math.acos(clamp(u.dot(vs),-1,1));
    if(thA>.02){ var gp=[]; for(var gi=0;gi<=40;gi++){ var t=gi/40; gp.push(u.clone().multiplyScalar(Math.sin((1-t)*thA)).addScaledVector(vs,Math.sin(t*thA)).multiplyScalar(2.01/Math.sin(thA))); } dyn.add(g3Curve(gp,.018,C3.navy)); }
    if(dt===0) dyn.add(g3Right(O,u,v,.25,INK));
    dyn.add(g3Dot(P,C3.blue,.07)); dyn.add(g3Dot(Q,C3.red,.07));
    fig.root.add(dyn); fig.touch();
    var L=fig.labs; L[0].p.copy(u.clone().multiplyScalar(2.8)); L[1].p.copy(v.clone().multiplyScalar(2.8)); L[2].p.copy(P); L[3].p.copy(Q); L[4].p.copy(arc?arc.userData.lab:O);
    var S1=G3.dot(b1,b1), S2=G3.dot(b2,b2), cx=G3.cross(b1,b2), C=G3.dot(cx,cx), par=C===0;
    var cosT=g3fs(Math.abs(dt),S1*S2), th=Math.acos(Math.min(1,Math.abs(dt)/Math.sqrt(S1*S2)));
    g3Head('fh5','Angle between two lines','\\cos\\theta=\\frac{|\\vec b_1\\cdot\\vec b_2|}{|\\vec b_1|\\,|\\vec b_2|}',[['L_1','blue'],['L_2','red'],['\\theta='+g3ang(th),'ink']]);
    setRO('ro5',['\\cos\\theta=\\left|\\frac{a_1a_2+b_1b_2+c_1c_2}{\\sqrt{a_1^2+b_1^2+c_1^2}\\sqrt{a_2^2+b_2^2+c_2^2}}\\right|='+cosT,
      '\\theta='+g3ang(th)+',\\quad\\sin\\theta='+g3rs(C,S1*S2),
      dt===0?'a_1a_2+b_1b_2+c_1c_2=0\\ \\Rightarrow\\ \\text{perpendicular}':par?'\\frac{a_1}{a_2}=\\frac{b_1}{b_2}=\\frac{c_1}{c_2}\\ \\Rightarrow\\ \\text{parallel}':'\\text{neither perpendicular nor parallel}']);
    var sq=function(b){ return b.map(function(x){ return x<0?'('+x+')^2':x+'^2'; }).join('+'); };
    g3Q('q5','Find the angle between the lines '+g3m(g3cart([0,0,0],b1))+' and '+g3m(g3cart([0,0,0],b2))+'.',
      '<p>Direction ratios: '+g3m(b1.join(',\\ '))+' and '+g3m(b2.join(',\\ '))+'.</p>'+
      g3e('\\cos\\theta=\\left|\\frac{'+b1.map(function(x,i){ return '('+x+')('+b2[i]+')'; }).join('+')+'}{\\sqrt{'+sq(b1)+'}\\,\\sqrt{'+sq(b2)+'}}\\right|=\\frac{'+Math.abs(dt)+'}{\\sqrt{'+S1+'}\\sqrt{'+S2+'}}')+
      '<p>So '+g3m('\\cos\\theta='+cosT)+(dt===0?', i.e. '+g3m('\\theta=90^\\circ')+': the lines are perpendicular.':par?', i.e. '+g3m('\\theta=0')+': the lines are parallel.':' and '+g3m('\\theta=\\cos^{-1}\\left('+cosT+'\\right)\\approx'+g3ang(th))+'.')+'</p>');
    ['a1','b1','c1'].forEach(function(k,i){ sl.set(k,b1[i]); }); ['a2','b2','c2'].forEach(function(k,i){ sl.set(k,b2[i]); });
  }
  fig=new Fig($('cv5'),{az:35,el:22,half:2,minHalfW:3,target:[.3,.4,.3],
    build:function(s){ g3Axes(s,1.4,2.9,.25); s.add(g3Dot(V(0,0,0),INK,.05)); },
    labels:[{tex:'L_1',p:[0,0,0],dx:10,dy:-6},{tex:'L_2',p:[0,0,0],dx:10,dy:-6},{tex:'P',p:[0,0,0],dx:10,dy:8},{tex:'Q',p:[0,0,0],dx:-10,dy:-8},{tex:'\\theta',p:[0,0,0],dx:0,dy:0},
      {tex:'O',p:[0,0,0],dx:-12,dy:10},{tex:'X',p:[0,0,3.05],dx:-6,dy:8},{tex:'Y',p:[3.05,0,0],dx:6,dy:6},{tex:'Z',p:[0,3.05,0],dx:10,dy:0}]});
  var f=function(v){ return String(Math.round(v)); }, mk=function(k,lab,arr,i){ return {k:k,label:lab,min:-6,max:6,step:1,val:arr()[i],fmt:f,on:function(v){ var b=arr(); b[i]=v; if(!G3.len(b)) b[i]=1; rebuild(); }}; };
  sl=Sliders('sl5',[mk('a1','a<sub>1</sub>',function(){ return b1; },0),mk('b1','b<sub>1</sub>',function(){ return b1; },1),mk('c1','c<sub>1</sub>',function(){ return b1; },2),
    mk('a2','a<sub>2</sub>',function(){ return b2; },0),mk('b2','b<sub>2</sub>',function(){ return b2; },1),mk('c2','c<sub>2</sub>',function(){ return b2; },2)]);
  chipRow('ch5',[{label:'Example 7',mo:true,fn:function(){ b1=[1,2,2]; b2=[3,2,6]; rebuild(); }},{label:'Example 8',mo:true,fn:function(){ b1=[3,5,4]; b2=[1,1,2]; rebuild(); }},
    {label:'Perpendicular',mo:true,fn:function(){ b1=[7,-5,1]; b2=[1,2,3]; rebuild(); }},{label:'Parallel',mo:true,fn:function(){ b1=[-2,-4,-4]; b2=[2,4,4]; rebuild(); }}],false);
  rebuild();
})();

/* ================= Fig 11.5: a room; GE (across the ceiling) and DB (down a wall) are skew ================= */
(function(){
  var DL=1, DW=3, DH=2, dyn=null, fig, sl;
  function rebuild(){
    var S=3.4/Math.max(DL,DW,DH,2.5), r=G3.room(DL,DW,DH), P=function(p){ return g3V(p,S); };
    var A=[DL,0,0], B=[DL,DW,0], C=[0,DW,0], F=[0,DW,DH];
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    dyn.add(g3Box(DW*S,DH*S,DL*S,V(DW*S/2,DH*S/2,DL*S/2)));
    g3Axes(dyn,0,Math.max(DL,DW,DH)*S+.7,0);
    var b1=G3.sub(r.E,r.G), b2=G3.sub(r.B,r.D), ft=G3.feet(r.G,b1,r.D,b2);
    var g=P(r.G), e=P(r.E), d=P(r.D), bb=P(r.B), u1=e.clone().sub(g), u2=bb.clone().sub(d);
    dyn.add(g3Rod(g.clone().addScaledVector(u1,-.25),e.clone().addScaledVector(u1,.25),.022,C3.blue));
    dyn.add(g3Rod(d.clone().addScaledVector(u2,-.25),bb.clone().addScaledVector(u2,.25),.022,C3.red));
    var fp=P(ft.P), fq=P(ft.Q); dyn.add(g3Rod(fp,fq,.022,C3.green)); dyn.add(g3Dot(fp,C3.green,.06)); dyn.add(g3Dot(fq,C3.green,.06));
    dyn.add(g3Right(fp,u1.clone(),fq.clone().sub(fp),.14,C3.green)); dyn.add(g3Right(fq,u2.clone(),fp.clone().sub(fq),.14,C3.green));
    fig.root.add(dyn); fig.touch();
    var L=fig.labs, pts=[[0,0,0],A,B,C,r.D,r.E,F,r.G];
    pts.forEach(function(p,i){ L[i].p.copy(P(p)); });
    L[8].p.copy(fp); L[9].p.copy(fq);
    var m=Math.max(DL,DW,DH)*S+.85; L[10].p.set(0,0,m); L[11].p.set(m,0,0); L[12].p.set(0,m,0);
    var n=G3.cross(b1,b2), N2=G3.dot(n,n), num=DL*DW*DH;
    g3Head('fh6','Skew lines in a room','d=\\frac{lwh}{\\sqrt{w^2h^2+l^2h^2+l^2w^2}}',[['GE','blue'],['DB','red'],['d\\approx'+g3num(num/Math.sqrt(N2)),'green']]);
    setRO('ro6',['GE:\\ \\vec r='+g3vec(r.G)+'+\\lambda('+g3vec(b1)+')',
      'DB:\\ \\vec r='+g3vec(r.D)+'+\\mu('+g3vec(b2)+')',
      'd=\\frac{lwh}{\\sqrt{w^2h^2+l^2h^2+l^2w^2}}='+g3fs(num,N2)+(g3int(Math.sqrt(N2))&&g3int(num/Math.sqrt(N2))?'':'\\approx'+g3num(num/Math.sqrt(N2)))]);
    g3Q('q6','A room is '+DL+' unit along x, '+DW+' along y and '+DH+' high (Fig 11.5). Find the shortest distance between the ceiling diagonal GE and the wall diagonal DB.',
      '<p>Take O as the origin. Then '+g3m('G'+g3pt(r.G)+',\\ E'+g3pt(r.E)+',\\ D'+g3pt(r.D)+',\\ B'+g3pt(r.B))+'.</p>'+
      g3e('\\vec a_1='+g3vec(r.G)+',\\ \\vec b_1='+g3vec(b1)+';\\quad \\vec a_2='+g3vec(r.D)+',\\ \\vec b_2='+g3vec(b2))+
      g3e('\\vec b_1\\times\\vec b_2='+g3vec(n)+',\\quad |\\vec b_1\\times\\vec b_2|=\\sqrt{'+N2+'}')+
      g3e('\\vec a_2-\\vec a_1='+g3vec(G3.sub(r.D,r.G))+',\\quad (\\vec b_1\\times\\vec b_2)\\cdot(\\vec a_2-\\vec a_1)='+G3.dot(n,G3.sub(r.D,r.G)))+
      g3e('d=\\left|\\frac{'+G3.dot(n,G3.sub(r.D,r.G))+'}{\\sqrt{'+N2+'}}\\right|='+g3fs(num,N2))+
      '<p>The green segment in the figure is this shortest distance: it is perpendicular to both lines.</p>');
    sl.set('l',DL); sl.set('w',DW); sl.set('h',DH);
  }
  fig=new Fig($('cv6'),{az:38,el:24,half:2.1,minHalfW:3.1,target:[1.6,1,.5],
    build:function(){},
    labels:['O','A','B','C','D','E','F','G'].map(function(t){ return {tex:t,p:[0,0,0],dx:t==='O'?-12:10,dy:t==='O'?10:-8}; })
      .concat([{tex:'P',p:[0,0,0],dx:-10,dy:10},{tex:'Q',p:[0,0,0],dx:12,dy:6},{tex:'X',p:[0,0,3],dx:-6,dy:8},{tex:'Y',p:[3,0,0],dx:6,dy:6},{tex:'Z',p:[0,3,0],dx:10,dy:0}])});
  var f=function(v){ return String(Math.round(v)); };
  sl=Sliders('sl6',[{k:'l',label:'l (along x)',min:1,max:6,step:1,val:DL,fmt:f,on:function(v){ DL=v; rebuild(); }},
    {k:'w',label:'w (along y)',min:1,max:6,step:1,val:DW,fmt:f,on:function(v){ DW=v; rebuild(); }},
    {k:'h',label:'h (height)',min:1,max:6,step:1,val:DH,fmt:f,on:function(v){ DH=v; rebuild(); }}]);
  chipRow('ch6',[{label:'Book room 1 × 3 × 2',mo:true,fn:function(){ DL=1; DW=3; DH=2; rebuild(); }},{label:'Cube 2 × 2 × 2',mo:true,fn:function(){ DL=2; DW=2; DH=2; rebuild(); }}],false);
  rebuild();
})();

/* ================= Fig 11.6: why PQ = ST|cos θ| (skew lines) ================= */
(function(){
  var SETS={ex9:{a1:[1,1,0],b1:[2,-1,1],a2:[2,1,-1],b2:[3,-5,2],name:'Example 9'},q12:{a1:[1,2,1],b1:[1,-1,1],a2:[2,-1,-1],b2:[2,1,2],name:'Ex 11.2 Q12'},
            q14:{a1:[1,2,3],b1:[1,-3,2],a2:[4,5,6],b2:[2,3,1],name:'Ex 11.2 Q14'},m4:{a1:[6,2,2],b1:[1,-2,2],a2:[-4,0,-1],b2:[3,-2,-2],name:'Misc Q4'}};
  var cur=SETS.ex9, sS=-1.2, sT=1.4, dyn=null, fig, sl;
  function rebuild(){
    var L1=cur, ft=G3.feet(L1.a1,L1.b1,L1.a2,L1.b2), d=G3.len(G3.sub(ft.Q,ft.P)), C=G3.mul(G3.add(ft.P,ft.Q),.5);
    var sc=1.5/Math.max(d,.3), u1=G3.mul(L1.b1,1/G3.len(L1.b1)), u2=G3.mul(L1.b2,1/G3.len(L1.b2));
    var Sp=G3.add(ft.P,G3.mul(u1,sS/sc)), Tp=G3.add(ft.Q,G3.mul(u2,sT/sc));
    var P=function(p){ return g3V(p,sc,C); };
    var p=P(ft.P), q=P(ft.Q), s=P(Sp), t=P(Tp), e1=g3V(u1), e2=g3V(u2);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    dyn.add(g3Arrow(p.clone().addScaledVector(e1,-3),e1,6,C3.blue,.022,.22)); dyn.add(g3Arrow(q.clone().addScaledVector(e2,-3),e2,6,C3.red,.022,.22));
    dyn.add(g3Arrow(p,q.clone().sub(p),q.distanceTo(p),C3.green,.022));
    dyn.add(g3Right(p,e1,q.clone().sub(p),.16,C3.green)); dyn.add(g3Right(q,e2,p.clone().sub(q),.16,C3.green));
    dyn.add(g3Rod(s,t,.012,C3.ink));
    var dir=q.clone().sub(p).normalize(); dyn.add(mkLine([s,s.clone().addScaledVector(dir,1.5)],GREY,.8,true));
    var arc=g3Arc(s,dir,t.clone().sub(s),.45,INK); if(arc) dyn.add(arc);
    [s,t].forEach(function(x){ dyn.add(g3Dot(x,INK,.06)); }); [p,q].forEach(function(x){ dyn.add(g3Dot(x,C3.green,.06)); });
    fig.root.add(dyn); fig.touch();
    var L=fig.labs; L[0].p.copy(s); L[1].p.copy(t); L[2].p.copy(p); L[3].p.copy(q); L[4].p.copy(p.clone().addScaledVector(e1,2.3)); L[5].p.copy(q.clone().addScaledVector(e2,2.3)); L[6].p.copy(arc?arc.userData.lab:s);
    var ST=G3.len(G3.sub(Tp,Sp)), cosT=Math.abs(G3.dot(G3.sub(Tp,Sp),G3.sub(ft.Q,ft.P)))/(ST*d||1);
    var n=G3.cross(L1.b1,L1.b2), N2=G3.dot(n,n), w=G3.sub(L1.a2,L1.a1), num=G3.dot(n,w);
    g3Head('fh7','Shortest distance','d=\\left|\\frac{(\\vec b_1\\times\\vec b_2)\\cdot(\\vec a_2-\\vec a_1)}{|\\vec b_1\\times\\vec b_2|}\\right|',[['l_1','blue'],['l_2','red'],['PQ=d\\approx'+g3num(d),'green'],['ST\\,|\\cos\\theta|='+g3num(ST*cosT),'ink']]);
    setRO('ro7',['ST='+g3num(ST)+',\\ \\theta='+g3ang(Math.acos(Math.min(1,cosT)))+',\\ ST\\,|\\cos\\theta|='+g3num(ST*cosT),
      'PQ=d=\\left|\\frac{(\\vec b_1\\times\\vec b_2)\\cdot(\\vec a_2-\\vec a_1)}{|\\vec b_1\\times\\vec b_2|}\\right|='+g3fs(Math.abs(num),N2)+'\\approx'+g3num(d)]);
    g3Q('q7','('+L1.name+') Find the shortest distance between '+g3m('\\vec r='+g3vec(L1.a1)+'+\\lambda('+g3vec(L1.b1)+')')+' and '+g3m('\\vec r='+g3vec(L1.a2)+'+\\mu('+g3vec(L1.b2)+')')+'.',
      g3e('\\vec a_1='+g3vec(L1.a1)+',\\ \\vec b_1='+g3vec(L1.b1)+';\\quad\\vec a_2='+g3vec(L1.a2)+',\\ \\vec b_2='+g3vec(L1.b2))+
      g3e('\\vec a_2-\\vec a_1='+g3vec(w))+
      g3e('\\vec b_1\\times\\vec b_2=\\begin{vmatrix}\\hat i&\\hat j&\\hat k\\\\'+L1.b1.join('&')+'\\\\'+L1.b2.join('&')+'\\end{vmatrix}='+g3vec(n))+
      g3e('|\\vec b_1\\times\\vec b_2|=\\sqrt{'+N2+'},\\quad(\\vec b_1\\times\\vec b_2)\\cdot(\\vec a_2-\\vec a_1)='+num)+
      g3e('d=\\left|\\frac{'+num+'}{\\sqrt{'+N2+'}}\\right|='+g3fs(Math.abs(num),N2))+
      '<p>Move S and T with the sliders: ST changes, but its projection on PQ, '+g3m('ST\\,|\\cos\\theta|')+', always equals d.</p>');
    sl.set('s',sS); sl.set('t',sT);
  }
  fig=new Fig($('cv7'),{az:30,el:20,half:1.9,minHalfW:2.9,target:[0,0,0],
    build:function(){},
    labels:[{tex:'S',p:[0,0,0],dx:-10,dy:10},{tex:'T',p:[0,0,0],dx:-10,dy:-10},{tex:'P',p:[0,0,0],dx:10,dy:10},{tex:'Q',p:[0,0,0],dx:10,dy:-10},{tex:'l_1',p:[0,0,0],dx:10,dy:8},{tex:'l_2',p:[0,0,0],dx:10,dy:-8},{tex:'\\theta',p:[0,0,0],dx:0,dy:0}]});
  sl=Sliders('sl7',[{k:'s',label:'move S along l<sub>1</sub>',min:-2.5,max:2.5,step:.1,val:sS,fmt:function(v){ return (+v).toFixed(1); },on:function(v){ sS=v; rebuild(); }},
    {k:'t',label:'move T along l<sub>2</sub>',min:-2.5,max:2.5,step:.1,val:sT,fmt:function(v){ return (+v).toFixed(1); },on:function(v){ sT=v; rebuild(); }}]);
  chipRow('ch7',Object.keys(SETS).map(function(k){ return {label:SETS[k].name,mo:true,fn:function(){ cur=SETS[k]; rebuild(); }}; }),false);
  rebuild();
})();

/* ================= Fig 11.7: distance between parallel lines ================= */
(function(){
  var a1=[1,2,-4], b=[2,3,6], w0=[2,1,-1], K=1, sT=1.2, dyn=null, fig, sl, aimed=false;
  function rebuild(){
    var a2=G3.add(a1,G3.mul(w0,K)), u=G3.mul(b,1/G3.len(b)), Tp=G3.add(a2,G3.mul(u,sT*2));
    var Pf=G3.point(a1,b,G3.dot(G3.sub(Tp,a1),b)/G3.dot(b,b)), d=G3.len(G3.sub(Tp,Pf));
    var C=G3.mul(G3.add(a1,Tp),.5), sc=.42, P=function(p){ return g3V(p,sc,C); };
    var s=P(a1), t=P(Tp), pf=P(Pf), e=g3V(u), s2=P(a2);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    dyn.add(g3Arrow(s.clone().addScaledVector(e,-1.6),e,5,C3.blue,.022,.22)); dyn.add(g3Arrow(s2.clone().addScaledVector(e,-1.6),e,5,C3.red,.022,.22));
    dyn.add(g3Rod(s,t,.012,C3.ink));
    if(d>1e-6){ dyn.add(g3Rod(t,pf,.02,C3.green)); dyn.add(g3Right(pf,e.clone().multiplyScalar(-1),t.clone().sub(pf),.14,C3.green)); }
    var arc=d>1e-6?g3Arc(s,e,t.clone().sub(s),.5,INK):null; if(arc) dyn.add(arc);
    [s,t].forEach(function(x){ dyn.add(g3Dot(x,INK,.06)); }); dyn.add(g3Dot(pf,C3.green,.06));
    fig.root.add(dyn); fig.touch();
    if(!aimed){ var nv=g3V(G3.cross(b,w0)).normalize(); if(nv.y<0) nv.multiplyScalar(-1); fig.v.pitch=Math.asin(nv.y)+.25; fig.v.yaw=Math.atan2(nv.x,nv.z)+.3; aimed=true; }
    var L=fig.labs; L[0].p.copy(s); L[1].p.copy(t); L[2].p.copy(pf); L[3].p.copy(s.clone().addScaledVector(e,2.8)); L[4].p.copy(s2.clone().addScaledVector(e,2.8)); L[5].p.copy(arc?arc.userData.lab:s);
    var w=G3.sub(a2,a1), cr=G3.cross(b,w), C2=G3.dot(cr,cr), B2=G3.dot(b,b);
    g3Head('fh8','Parallel lines','d=\\frac{|\\vec b\\times(\\vec a_2-\\vec a_1)|}{|\\vec b|}',[['l_1','blue'],['l_2','red'],['TP=d\\approx'+g3num(Math.sqrt(C2/B2)),'green']]);
    setRO('ro8',['\\vec a_2-\\vec a_1='+g3vec(w)+',\\quad\\vec b\\times(\\vec a_2-\\vec a_1)='+g3vec(cr),
      'd=\\left|\\frac{\\vec b\\times(\\vec a_2-\\vec a_1)}{|\\vec b|}\\right|='+g3rs(C2,B2)+'\\approx'+g3num(Math.sqrt(C2/B2))+'\\ \\ (=TP)']);
    g3Q('q8','Find the distance between the lines '+g3m('\\vec r='+g3vec(a1)+'+\\lambda('+g3vec(b)+')')+' and '+g3m('\\vec r='+g3vec(a2)+'+\\mu('+g3vec(b)+')')+'.',
      '<p>The direction vectors are the same, so the lines are parallel.</p>'+
      g3e('\\vec a_2-\\vec a_1='+g3vec(w)+',\\quad|\\vec b|=\\sqrt{'+B2+'}')+
      (C2?g3e('\\vec b\\times(\\vec a_2-\\vec a_1)=\\begin{vmatrix}\\hat i&\\hat j&\\hat k\\\\'+b.join('&')+'\\\\'+w.join('&')+'\\end{vmatrix}='+g3vec(cr))+
        g3e('d=\\frac{\\sqrt{'+C2+'}}{\\sqrt{'+B2+'}}='+g3rs(C2,B2)):'<p>Here '+g3m('\\vec a_2-\\vec a_1')+' is along '+g3m('\\vec b')+', so both equations describe the <b>same line</b>: '+g3m('d=0')+'.</p>'));
    sl.set('k',K); sl.set('t',sT);
  }
  fig=new Fig($('cv8'),{az:30,el:22,half:1.8,minHalfW:2.8,target:[0,0,0],
    build:function(){},
    labels:[{tex:'S(\\vec a_1)',p:[0,0,0],dx:-14,dy:12},{tex:'T',p:[0,0,0],dx:-8,dy:-12},{tex:'P',p:[0,0,0],dx:12,dy:10},{tex:'l_1',p:[0,0,0],dx:10,dy:8},{tex:'l_2',p:[0,0,0],dx:10,dy:-8},{tex:'\\theta',p:[0,0,0],dx:0,dy:0}]});
  sl=Sliders('sl8',[{k:'k',label:'shift l<sub>2</sub>: a<sub>2</sub> = a<sub>1</sub> + k(2î + ĵ − k̂), k',min:-3,max:3,step:1,val:K,fmt:function(v){ return String(Math.round(v)); },on:function(v){ K=v; rebuild(); }},
    {k:'t',label:'move T along l<sub>2</sub>',min:-1.5,max:1.5,step:.1,val:sT,fmt:function(v){ return (+v).toFixed(1); },on:function(v){ sT=v; rebuild(); }}]);
  chipRow('ch8',[{label:'Example 10',mo:true,fn:function(){ K=1; sT=1.2; aimed=false; rebuild(); }}],false);
  rebuild();
})();

/* ================= Practice: a new numerical each tap (worked solution included) ================= */
(function(){
  if(!$('q9')) return;
  var R=rng(20261201), kind='dc';
  function ri(a,b){ return a+Math.floor(R()*(b-a+1)); }
  function nz(a,b){ var x; do{ x=ri(a,b); }while(!x); return x; }
  function vec3(a,b){ var v; do{ v=[ri(a,b),ri(a,b),ri(a,b)]; }while(!G3.len(v)); return v; }
  var sq=function(b){ return b.map(function(x){ return x<0?'('+x+')^2':x+'^2'; }).join('+'); };
  var MAKE={
    dc:function(){ var d=vec3(-9,9), S=G3.dot(d,d);
      return ['Find the direction cosines of a line whose direction ratios are '+g3m(d.join(',\\ '))+'.',
        g3e('\\sqrt{a^2+b^2+c^2}=\\sqrt{'+sq(d)+'}=\\sqrt{'+S+'}')+g3e('l,m,n=\\pm\\left('+d.map(function(x){ return g3fs(x,S); }).join(',\\ ')+'\\right)')]; },
    two:function(){ var P=vec3(-5,5), Q; do{ Q=vec3(-5,5); }while(!G3.len(G3.sub(Q,P))); var D=G3.sub(Q,P), S=G3.dot(D,D);
      return ['Find the direction cosines of the line through '+g3m(g3pt(P))+' and '+g3m(g3pt(Q))+'.',
        '<p>Direction ratios '+g3m(D.join(',\\ '))+', '+g3m('PQ=\\sqrt{'+S+'}')+'.</p>'+g3e(D.map(function(x){ return g3fs(x,S); }).join(',\\ '))]; },
    ang:function(){ var A=vec3(-4,4), B=vec3(-4,4), b1=vec3(-5,5), b2=vec3(-5,5), dt=G3.dot(b1,b2), S1=G3.dot(b1,b1), S2=G3.dot(b2,b2), c=g3fs(Math.abs(dt),S1*S2);
      return ['Find the angle between the lines '+g3m(g3cart(A,b1))+' and '+g3m(g3cart(B,b2))+'.',
        '<p>Direction ratios '+g3m(b1.join(',\\ '))+' and '+g3m(b2.join(',\\ '))+'.</p>'+g3e('\\cos\\theta=\\frac{|'+dt+'|}{\\sqrt{'+S1+'}\\sqrt{'+S2+'}}='+c)+
        '<p>'+(dt===0?'So '+g3m('\\theta=90^\\circ')+'.':G3.parallel(b1,b2)?'So the lines are parallel.':g3m('\\theta=\\cos^{-1}\\left('+c+'\\right)\\approx'+g3ang(Math.acos(Math.abs(dt)/Math.sqrt(S1*S2)))))+'</p>']; },
    perp:function(){ var a1=nz(-5,5), c1=nz(-5,5), a2=nz(-5,5), b2=nz(-5,5), c2=nz(-5,5), A=vec3(-4,4), B=vec3(-4,4);
      return ['Find '+g3m('p')+' so that the lines '+g3m('\\frac{'+g3sh('x',A[0])+'}{'+a1+'}=\\frac{'+g3sh('y',A[1])+'}{p}=\\frac{'+g3sh('z',A[2])+'}{'+c1+'}')+' and '+g3m(g3cart(B,[a2,b2,c2]))+' are perpendicular.',
        '<p>Perpendicular lines: '+g3m('a_1a_2+b_1b_2+c_1c_2=0')+'.</p>'+g3e('('+a1+')('+a2+')+p('+b2+')+('+c1+')('+c2+')=0\\ \\Rightarrow\\ '+(a1*a2+c1*c2)+(b2<0?'':'+')+b2+'p=0')+g3e('p='+g3frac(-(a1*a2+c1*c2),b2))]; },
    col:function(){ var A=vec3(-4,4), d=vec3(-3,3), t=nz(-2,2), yes=R()<.5, C=G3.add(G3.add(A,G3.mul(d,1+t)),yes?[0,0,0]:[1,0,-1]), B=G3.add(A,d);
      var ab=G3.sub(B,A), bc=G3.sub(C,B), ok=G3.parallel(ab,bc);
      return ['Are the points '+g3m('A'+g3pt(A))+', '+g3m('B'+g3pt(B))+', '+g3m('C'+g3pt(C))+' collinear?',
        '<p>AB: '+g3m(ab.join(',\\ '))+'; BC: '+g3m(bc.join(',\\ '))+'.</p><p>'+(ok?'BC is a multiple of AB and B is common, so they <b>are collinear</b>.':'The ratios are not proportional, so they are <b>not collinear</b>.')+'</p>']; },
    skew:function(){ var a1,b1,a2,b2,n; do{ a1=vec3(-4,4); b1=vec3(-3,3); a2=vec3(-4,4); b2=vec3(-3,3); n=G3.cross(b1,b2); }while(!G3.len(n)||!G3.dot(n,G3.sub(a2,a1)));
      var N2=G3.dot(n,n), num=G3.dot(n,G3.sub(a2,a1));
      return ['Find the shortest distance between '+g3m('\\vec r='+g3vec(a1)+'+\\lambda('+g3vec(b1)+')')+' and '+g3m('\\vec r='+g3vec(a2)+'+\\mu('+g3vec(b2)+')')+'.',
        g3e('\\vec b_1\\times\\vec b_2='+g3vec(n)+',\\ |\\vec b_1\\times\\vec b_2|=\\sqrt{'+N2+'}')+g3e('\\vec a_2-\\vec a_1='+g3vec(G3.sub(a2,a1))+',\\ (\\vec b_1\\times\\vec b_2)\\cdot(\\vec a_2-\\vec a_1)='+num)+g3e('d='+g3fs(Math.abs(num),N2))]; },
    par:function(){ var a1=vec3(-4,4), b=vec3(-3,3), w, cr; do{ w=vec3(-3,3); cr=G3.cross(b,w); }while(!G3.len(cr)); var a2=G3.add(a1,w), C2=G3.dot(cr,cr), B2=G3.dot(b,b);
      return ['Find the distance between '+g3m('\\vec r='+g3vec(a1)+'+\\lambda('+g3vec(b)+')')+' and '+g3m('\\vec r='+g3vec(a2)+'+\\mu('+g3vec(b)+')')+'.',
        g3e('\\vec a_2-\\vec a_1='+g3vec(w)+',\\ \\vec b\\times(\\vec a_2-\\vec a_1)='+g3vec(cr))+g3e('d=\\frac{\\sqrt{'+C2+'}}{\\sqrt{'+B2+'}}='+g3rs(C2,B2))]; }
  };
  var NAMES={dc:'D.c. from d.r.',two:'Two points',ang:'Angle',perp:'Find p (⟂)',col:'Collinear?',skew:'Skew lines SD',par:'Parallel lines'};
  function show(){ var x=MAKE[kind](); g3Q('q9',x[0],x[1],'Practice · '+NAMES[kind]); var d=$('q9').querySelector('details'); if(d) d.open=false; }
  chipRow('ch9',Object.keys(NAMES).map(function(k,i){ return {label:NAMES[k],on:!i,fn:function(){ kind=k; show(); }}; }),true);
  chipRow('ch9b',[{label:'New question ↻',mo:true,fn:function(){ show(); }}],false);
  show();
})();
