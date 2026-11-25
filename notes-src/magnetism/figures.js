/* ================= Magnetism and Matter: figures (formulas as in the original notes) ================= */
function barMag(L,t,op){ var g=new THREE.Group();
  [[-L/4,BLUE],[L/4,RED]].forEach(function(h){ var half=new THREE.Group(), geo=new THREE.BoxGeometry(L/2,t,t);
    half.add(new THREE.Mesh(geo,faint(h[1],op==null?.5:op)));
    half.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),new THREE.LineBasicMaterial({color:INK,transparent:true,opacity:.85})));
    half.position.x=h[0]; g.add(half); });
  return g; }
function needle(len,r,cN,cS){ var g=new THREE.Group();
  var n=new THREE.Mesh(new THREE.ConeGeometry(r,len/2,10),new THREE.MeshBasicMaterial({color:cN})); n.rotation.z=-Math.PI/2; n.position.x=len/4;
  var s=new THREE.Mesh(new THREE.ConeGeometry(r,len/2,10),new THREE.MeshBasicMaterial({color:cS})); s.rotation.z=Math.PI/2; s.position.x=-len/4;
  g.add(n); g.add(s); return g; }
/* field of a finite solenoid (N loops of radius a over length L along x), Biot-Savart summed numerically, normalised to 1 at the centre */
function makeSol(N,a,L,eps,M){ eps=eps||.05; M=M||36; var xs=[],i,j,cs=[],ss=[];
  for(i=0;i<N;i++) xs.push(-L/2+L*i/(N-1));
  for(j=0;j<M;j++){ cs.push(Math.cos(j/M*Math.PI*2)); ss.push(Math.sin(j/M*Math.PI*2)); }
  function raw(P){ var bx=0,by=0,bz=0,k,e2=eps*eps;
    for(k=0;k<N;k++){ var rx=P.x-xs[k];
      for(j=0;j<M;j++){ var ry=P.y-a*cs[j], rz=P.z-a*ss[j], d2=rx*rx+ry*ry+rz*rz+e2, inv=1/(d2*Math.sqrt(d2)), dly=-ss[j], dlz=cs[j];
        bx+=(dly*rz-dlz*ry)*inv; by+=dlz*rx*inv; bz+=-dly*rx*inv; } }
    return V(bx,by,bz); }
  var b0=raw(V(0,0,0)).x;
  return {N:N,a:a,L:L,xs:xs,B:function(P){ return raw(P).multiplyScalar(1/b0); }}; }
function walk(fn,seed,sg,h,maxSteps,rmax,closeAtSeed){ var pts=[],P=seed.clone(),i;
  for(i=0;i<maxSteps;i++){ var b1=fn(P), l1=b1.length(); if(l1<1e-9) break;
    var Pm=P.clone().addScaledVector(b1,sg*h/2/l1), b2=fn(Pm), l2=b2.length(); if(l2<1e-9) break;
    P.addScaledVector(b2,sg*h/l2); pts.push(P.clone());
    if(P.length()>rmax) break;
    if(closeAtSeed && i>25 && P.distanceTo(seed)<h*1.5){ pts.push(seed.clone()); return {pts:pts,closed:true}; } }
  return {pts:pts,closed:false}; }
function trace(fn,seed,h,maxSteps,rmax,closeAtSeed){
  var f=walk(fn,seed,1,h,maxSteps,rmax,closeAtSeed);
  if(f.closed) return [seed.clone()].concat(f.pts);
  var b=walk(fn,seed,-1,h,maxSteps,rmax,false).pts.reverse();
  return b.concat([seed.clone()],f.pts); }
function lineArrows(s,pts,color,op,fracs,size){ s.add(mkLine(pts,color,op)); var n=pts.length;
  fracs.forEach(function(f){ var i=Math.max(1,Math.min(n-2,Math.round(n*f))), t=pts[i+1].clone().sub(pts[i-1]); if(t.lengthSq()>0) s.add(cone(pts[i],t,size||.16,color)); }); }
function fieldLines(s,fn,seeds,nAz,color,op,hstep,rmax){ seeds.forEach(function(y0){ var t=trace(fn,V(0,y0,0),hstep||.06,2500,rmax||7,true); for(var k=0;k<nAz;k++){ var ph=k*Math.PI*2/nAz; var pts=t.map(function(p){return rotX(p,ph);}); lineArrows(s,pts,color,op,[.2,.5,.8],.15); } }); }

/* ===== FIG A : bar magnet, field lines, compass ===== */
var figA=(function(){
  var sol=makeSol(16,.36,4,.1,32), fig, pos=V(2.9,0,0), cg, nd, linesG, filG;
  function Bat(p){ return sol.B(p); }
  function upd(){
    var b=Bat(pos), d=V(b.x,0,b.z), mag=d.length(), dir=d.clone().normalize();
    cg.position.copy(pos); nd.quaternion.setFromUnitVectors(V(1,0,0),dir);
    fig.labs[2].p.copy(pos); fig.touch();
    var psi=Math.round(Math.atan2(-dir.z,dir.x)*DEG); if(psi===-0) psi=0; if(psi===-180) psi=180;
    var where='';
    if(Math.abs(pos.z)<.04&&Math.abs(pos.x)>2.05) where='\\text{on the axis: needle along } \\mathbf m';
    else if(Math.abs(pos.x)<.04&&Math.abs(pos.z)>.45) where='\\text{on the equator: needle opposite } \\mathbf m';
    else if(Math.abs(pos.x)<2&&Math.abs(pos.z)<.3) where='\\text{inside: } \\mathbf B \\text{ runs S}\\to\\text{N}';
    setRO('ro1',['r='+r1(pos.length()/4,2)+'\\,l\\quad(l=\\text{magnet length})','|\\mathbf B|='+tx(mag,2)+'\\,B_{c}\\quad(B_c=\\text{field at centre})','\\text{needle angle from axis: }\\psi='+psi+'^\\circ'].concat(where?[where]:[]));
  }
  fig=new Fig($('cv1'),{az:-28,el:40,half:3.9,minHalfW:5.4,target:[0,0,0],
    build:function(s){
      tableGrid(s,-5,5,-3.5,3.5,.07);
      s.add(barMag(4,.72,.55));
      linesG=new THREE.Group(); filG=new THREE.Group(); s.add(linesG); s.add(filG);
      fieldLines(linesG,Bat,[.27,.31,.335],8,STEEL,.75,.06,7);
      linesG.add(mkLine([V(-4.6,0,0),V(-2,0,0)],STEEL,.75,true)); linesG.add(mkLine([V(2,0,0),V(4.6,0,0)],STEEL,.75,true));
      var r=rng(11), seg=[], n=0, g=0;
      while(n<1150&&g<20000){ g++; var x=(r()*2-1)*5, z=(r()*2-1)*3.5; if(Math.abs(x)<2.02&&Math.abs(z)<.4) continue; if(r()>1.25/(1+(x*x+z*z)*.3)) continue;
        var b=Bat(V(x,0,z)), d=V(b.x,0,b.z).normalize(); seg.push(V(x-d.x*.11,0,z-d.z*.11),V(x+d.x*.11,0,z+d.z*.11)); n++; }
      filG.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg),new THREE.LineBasicMaterial({color:INK,transparent:true,opacity:.7})));
      filG.visible=false;
      cg=new THREE.Group(); nd=needle(.66,.075,RED,BLUE); cg.add(nd); cg.add(circleY(.4,0,GREY,.9)); cg.add(dot(V(0,0,0),.035,INK)); cg.add(new THREE.Mesh(new THREE.SphereGeometry(.5,16,10),faint(AMBER,.12))); s.add(cg);
    },
    labels:[{tex:'\\mathrm N',p:[1,.52,0]},{tex:'\\mathrm S',p:[-1,.52,0]},{text:'compass',p:[2.9,0,0],dy:-26,cls:'hi'},{tex:'\\mathbf m',p:[0,.62,0],dy:-4}]
  });
  var slA=Sliders('slA',[{k:'x',label:'compass x',unit:'',min:-5,max:5,step:.05,val:2.9,fmt:function(v){return v.toFixed(2);},on:function(v){ pos.x=v; if(Math.abs(pos.x)<2.05&&Math.abs(Math.abs(pos.z)-.36)<.07) pos.z=(pos.z<0?-1:1)*.43; upd(); }},
    {k:'z',label:'compass z',unit:'',min:-3.4,max:3.4,step:.05,val:0,fmt:function(v){return v.toFixed(2);},on:function(v){ pos.z=v; if(Math.abs(pos.x)<2.05&&Math.abs(Math.abs(pos.z)-.36)<.07) pos.z=(pos.z<0?-1:1)*.43; upd(); }}]);
  var upd0=upd; upd=function(){ upd0(); slA.set('x',+pos.x.toFixed(2)); slA.set('z',+pos.z.toFixed(2)); };
  upd();
  chipRow('chA2',[{label:'Field lines',on:true,fn:function(){ linesG.visible=true; filG.visible=false; fig.touch(); }},
    {label:'Iron filings',fn:function(){ linesG.visible=false; filG.visible=true; fig.touch(); }},
    {label:'Compass → axis',mo:true,fn:function(){ pos.set(3.2,0,0); upd(); }},
    {label:'→ equator',mo:true,fn:function(){ pos.set(0,0,1.6); upd(); }},
    {label:'→ near N pole',mo:true,fn:function(){ pos.set(2.5,0,.9); upd(); }}],true);
  return fig;
})();

/* ===== FIG B : equivalent solenoid, axial field ===== */
var figB=(function(){
  var fig,dyn,scene,sl,r=6, mu0=4e-7*Math.PI, N=800, I=3.0, A=2.5e-4, aS=Math.sqrt(A/Math.PI), lS=.04, mm=N*I*A;
  function Bex(x){ return MAG.solenoidAxial(x,N,I,lS,aS); }
  function Bdip(x){ return MAG.dipoleAxial(mm,x); }
  function upd(){
    if(dyn) scene.remove(dyn); dyn=new THREE.Group();
    var P=V(r,0,0), x=r/100, be=Bex(x), bd=Bdip(x), ref=Bdip(.06);
    var len=function(b){ return Math.max(.5,Math.min(4,1.5*Math.cbrt(b/ref))); };
    var le=len(be), ld=len(bd);
    dyn.add(arrow(V(r,0,-.5),V(1,0,0),le,NAVY,.05)); dyn.add(arrow(V(r,0,.5),V(1,0,0),ld,RED,.05));
    dyn.add(dimLine(V(0,0,1.7),V(r,0,1.7),V(0,0,1),.18,INK));
    var h=new THREE.Mesh(new THREE.SphereGeometry(.26,16,12),faint(RED,.35)); h.position.copy(P); dyn.add(h); dyn.add(dot(P,.09,INK));
    scene.add(dyn);
    var L=fig.labs; L[0].p.copy(P); L[1].p.set(r/2,0,1.7); L[2].p.set(r+le,0,-.5); L[3].p.set(r+ld,0,.5); fig.touch();
    if(sl) sl.set('r',+r.toFixed(1));
    setRO('ro2',['r='+tx(r,3)+'\\ \\text{cm}\\quad (r/l='+r1(r/4,2)+')','m=NIA=800\\times3.0\\times2.5\\times10^{-4}='+tx(mm,3)+'\\ \\text{J\\,T}^{-1}',
      'B_{\\text{dipole}}=\\dfrac{\\mu_0}{4\\pi}\\dfrac{2m}{r^{3}}='+tx(bd,3)+'\\ \\text{T}','B_{\\text{exact}}=\\dfrac{\\mu_0 nI}{2}\\Big[\\cdots\\Big]='+tx(be,3)+'\\ \\text{T}','B_{\\text{exact}}\\big/B_{\\text{dipole}}='+(be/bd).toFixed(3)]);
  }
  fig=new Fig($('cv2'),{az:-24,el:34,half:3.0,minHalfW:7.8,target:[4.6,0,0],
    build:function(s){
      scene=s; var k;
      s.add(mkLine([V(-3,0,0),V(15.4,0,0)],GREY,.7,true));
      for(k=0;k<12;k++){ var xk=-2+4*k/11, rg=ring(.89,.03,STEEL); rg.rotation.y=Math.PI/2; rg.position.x=xk; s.add(rg);
        if(k%2==0) s.add(cone(V(xk,.89,0),V(0,0,1),.3,AMBER)); }
      s.add(dimLine(V(-2,0,-1.7),V(2,0,-1.7),V(0,0,1),.18,INK));
    },
    labels:[{tex:'P',p:[6,0,0],dy:-18},{tex:'r',p:[3,0,1.7],dy:14},{tex:'B_{\\text{exact}}',p:[10,0,-.5],dx:36,dy:18},{tex:'B_{\\text{dip}}',p:[10,0,.5],dx:32,dy:-16},{tex:'l',p:[0,0,-1.7],dy:14},{text:'solenoid (bar magnet)',p:[0,.95,0],dy:-18,cls:'hi'}]
  });
  sl=Sliders('slB',[{k:'r',label:'r',unit:'cm',min:3,max:11,step:.1,val:6,fmt:function(v){return v.toFixed(1);},on:function(v){ r=v; upd(); }}]);
  upd();
  chipRow('chB2',[3,6,9,11].map(function(v){ return {label:'r = '+v+' cm',mo:true,fn:function(){ r=v; upd(); }}; }),true);
  return fig;
})();

/* ===== DipFig : dipole in a uniform field (torque, energy) ===== */
function DipFig(o){
  var st={m:o.m,B:o.B,th:(o.th||0)/DEG}, fig, scene, dyn, plot, magG, sl;
  var pspec={lg:'c',x0:-180,x1:180,y0:-1,y1:1,tx:[-180,-90,0,90,180],ty:[-1,0,1],xl:'θ (degrees)',fmt:function(t){return tx(t,2);},curves:[]};
  function upd(){
    var th=wrapPi(st.th), mB=st.m*st.B, md=V(Math.cos(th),0,-Math.sin(th)), sn=Math.sin(th), cs=Math.cos(th);
    magG.rotation.y=th; if(dyn) scene.remove(dyn); dyn=new THREE.Group();
    var u=V(1,0,0), v=V(0,0,-1);
    if(Math.abs(th)>.02) dyn.add(arcLine(V(0,0,0),u,v,1.7,0,th,INK,1));
    dyn.add(arrow(V(0,.34,0),md,1.9,NAVY,.03));
    var hh=new THREE.Mesh(new THREE.SphereGeometry(.24,14,10),faint(NAVY,.3)); hh.position.copy(md).multiplyScalar(1.9); hh.position.y=.34; dyn.add(hh);
    /* tau = m x B with B along +x: for m=(cos th,0,-sin th), tau = (0,-sin th·mB,0) */
    var tY=MAG.torqueY(1,1,th);
    if(Math.abs(tY)>.03) dyn.add(arrow(V(0,0,0),V(0,tY<0?-1:1,0),2.3*Math.abs(tY),PURPLE,.05));
    dyn.add(arrow(md.clone().multiplyScalar(1.1),V(1,0,0),.95,AMBER,.035)); dyn.add(arrow(md.clone().multiplyScalar(-1.1),V(-1,0,0),.95,AMBER,.035));
    scene.add(dyn);
    var L=fig.labs;
    L[0].p.copy(md).multiplyScalar(.55).setY(.45); L[1].p.copy(md).multiplyScalar(-.55).setY(.45);
    L[2].p.set(Math.cos(th/2)*2.1,0,-Math.sin(th/2)*2.1);
    L[3].p.set(0,-(sn>0?1:-1)*(2.3*Math.abs(sn)+.15),0); L[3].el.style.display=Math.abs(sn)>.03?'':'none';
    L[4].p.copy(md).multiplyScalar(1.1).add(V(1.0,0,0)); L[5].p.copy(md).multiplyScalar(-1.1).add(V(-1.0,0,0));
    L[7].p.copy(md).multiplyScalar(2.15).setY(.34);
    fig.touch();
    var td=Math.round(th*DEG);
    if(sl) sl.set('th',td);
    var tau=Math.abs(MAG.torque(st.m,st.B,th)), U=MAG.energy(st.m,st.B,th);
    setRO(o.ro,['m='+tx(st.m,3)+'\\ \\text{J\\,T}^{-1},\\ B='+tx(st.B,3)+'\\ \\text{T},\\ \\theta='+td+'^\\circ','\\tau=mB\\sin\\theta='+tx(cl(tau),3)+'\\ \\text{N\\,m}','U=-mB\\cos\\theta='+tx(cl(U),3)+'\\ \\text{J}\\qquad F_{\\text{net}}=0']);
    pspec.y0=-mB*1.3; pspec.y1=mB*1.3; pspec.ty=[-mB,0,mB];
    pspec.curves=[{name:'U = −mB cosθ',color:'#c0392b',f:function(x){return -mB*Math.cos(x/DEG);}},{name:'|τ| = mB|sinθ|',color:'#0b685f',f:function(x){return mB*Math.abs(Math.sin(x/DEG));}}];
    plot.set(td);
  }
  fig=new Fig($(o.cv),{az:-28,el:42,half:3.3,minHalfW:4.9,target:[0,-.2,0],
    build:function(s){
      scene=s; tableGrid(s,-5,5,-3.2,3.2,.07);
      var z; for(z=-2.4;z<=2.41;z+=1.2){ s.add(arrow(V(-4.6,0,z),V(1,0,0),1.9,BLUE,.03)); s.add(arrow(V(2.7,0,z),V(1,0,0),1.9,BLUE,.03)); }
      magG=barMag(2.2,.5,.6); s.add(magG);
    },
    labels:[{tex:'\\mathrm N',p:[0,0,0]},{tex:'\\mathrm S',p:[0,0,0]},{tex:'\\theta',p:[0,0,0]},{tex:'\\boldsymbol\\tau',p:[0,0,0],dx:14},{tex:'\\mathbf F',p:[0,0,0],dy:16,dx:6},{tex:'-\\mathbf F',p:[0,0,0],dy:16,dx:-6},{tex:'\\mathbf B',p:[-3.6,0,2.9],dy:0},{tex:'\\mathbf m',p:[0,0,0],dx:16,dy:-14}]
  });
  plot=new Plot($(o.pl),pspec);
  if(o.sl) sl=Sliders(o.sl,[{k:'th',label:'θ',unit:'°',min:-180,max:180,step:1,val:o.th||0,fmt:function(v){return String(Math.round(v));},on:function(v){ st.th=v/DEG; upd(); }}]);
  upd();
  return {fig:fig,set:function(m,B,thDeg){ if(m!=null) st.m=m; if(B!=null) st.B=B; if(thDeg!=null) st.th=thDeg/DEG; upd(); }};
}
var dip3=DipFig({cv:'cv3',ro:'ro3',pl:'pl3',chv:'chC',sl:'slC',m:1.5,B:.22,th:30});
chipRow('chC2',[0,30,90,180].map(function(v){ return {label:'θ = '+v+'°',mo:true,fn:function(){ dip3.set(null,null,v); }}; }),true);

/* ===== FIG J : cutting a magnet ===== */
var figJ=(function(){
  var fig, gs=[];
  var P=[
    [[1,.55,0,'\\mathrm N'],[-1,.55,0,'\\mathrm S']],
    [[-1.6,.55,0,'\\mathrm S'],[-.7,.55,0,'\\mathrm N'],[.7,.55,0,'\\mathrm S'],[1.6,.55,0,'\\mathrm N']],
    [[1,.4,-.5,'\\mathrm N'],[-1,.4,-.5,'\\mathrm S'],[1,.4,.5,'\\mathrm N'],[-1,.4,.5,'\\mathrm S']]
  ];
  var TXT=['\\text{One magnet: 1 N pole + 1 S pole}','\\text{Cut across: 2 magnets, each N + S}','\\text{Cut along: 2 thinner magnets, each N + S}'];
  function mag(L,t,cx,cz){ var g=barMag(L,t,.55); g.position.set(cx,0,cz); return g; }
  function show(k){ gs.forEach(function(g,i){ g.visible=i==k; });
    fig.labs.forEach(function(l,i){ var q=P[k][i]; if(q){ l.el.style.display=''; l.p.set(q[0],q[1],q[2]); katex.render(q[3],l.el,{throwOnError:false}); } else l.el.style.display='none'; });
    fig.touch(); setRO('ro3b',[TXT[k],'\\text{N and S always come in pairs}']); }
  fig=new Fig($('cv3b'),{az:-28,el:34,half:2.0,minHalfW:4.2,target:[0,0,0],
    build:function(s){
      var A=new THREE.Group(); A.add(mag(4,.8,0,0));
      var B=new THREE.Group(); B.add(mag(1.8,.8,-1.15,0)); B.add(mag(1.8,.8,1.15,0));
      var C=new THREE.Group(); C.add(mag(4,.36,0,-.5)); C.add(mag(4,.36,0,.5));
      gs=[A,B,C]; gs.forEach(function(g){ s.add(g); }); },
    labels:[{tex:'N',p:[0,0,0]},{tex:'S',p:[0,0,0]},{tex:'N',p:[0,0,0]},{tex:'S',p:[0,0,0]}]
  });
  show(0);
  chipRow('chJ',[['Uncut',0],['Cut across',1],['Cut along',2]].map(function(c,i){ return {label:c[0],on:i==0,fn:function(){ show(c[1]); }}; }),true);
  return fig;
})();

/* ===== DipField : field of a short magnet at (r, alpha) ===== */
function DipField(o){
  var m=o.m, rcm=o.r, al=(o.a||0)/DEG, U=2.5, fig, scene, dyn, sl;
  /* B direction for m along +x at angle alpha: 3(m·r̂)r̂ − m */
  function Bv(a){ var d=MAG.dipoleDir(a); return V(d[0],0,d[1]); }
  function upd(){
    if(dyn) scene.remove(dyn); dyn=new THREE.Group();
    var rU=rcm/U, P=V(rU*Math.cos(al),0,-rU*Math.sin(al)), bv=Bv(al), bl=bv.length(), dir=bv.clone().normalize();
    var Bm=MAG.dipoleMag(m,rcm/100,al), ref=MAG.dipoleEquatorial(m,.1);
    var len=Math.max(.5,Math.min(3.2,1.7*Math.cbrt(Bm/ref)));
    dyn.add(mkLine([V(0,0,0),P],INK,.8,true));
    if(Math.abs(al)>.03) dyn.add(arcLine(V(0,0,0),V(1,0,0),V(0,0,-1),1.15,0,al,INK,1));
    var rho=rU*Math.abs(Math.sin(al)), x0=P.x, pts=[],i;
    if(rho>.05){ for(i=0;i<=72;i++){ var a=i/72*Math.PI*2; pts.push(V(x0,rho*Math.cos(a),rho*Math.sin(a))); } dyn.add(mkLine(pts,GREY,.7,true));
      [Math.PI/2,Math.PI,1.5*Math.PI].forEach(function(ph){ dyn.add(arrow(rotX(P,ph),rotX(dir,ph),len,0x7aa2e0,.03)); }); }
    dyn.add(arrow(P,dir,len,NAVY,.05));
    var h=new THREE.Mesh(new THREE.SphereGeometry(.27,16,12),faint(RED,.35)); h.position.copy(P); dyn.add(h); dyn.add(dot(P,.09,INK));
    scene.add(dyn);
    var L=fig.labs; L[2].p.copy(P); L[3].p.copy(P).multiplyScalar(.5); L[4].p.set(Math.cos(al/2)*1.5,0,-Math.sin(al/2)*1.5); L[4].el.style.display=Math.abs(al)>.05?'':'none';
    L[5].p.copy(P).addScaledVector(dir,len); fig.touch();
    var ad=Math.round(al*DEG), kA=MAG.dipoleAxial(m,rcm/100), kE=MAG.dipoleEquatorial(m,rcm/100);
    if(sl){ sl.set('r',+rcm.toFixed(1)); sl.set('a',ad); }
    var beta=Math.round(Math.atan2(-dir.z,dir.x)*DEG);
    setRO(o.ro,['r='+tx(rcm,3)+'\\ \\text{cm},\\quad \\alpha='+ad+'^\\circ','|\\mathbf B|=\\dfrac{\\mu_0 m}{4\\pi r^{3}}\\sqrt{1+3\\cos^{2}\\alpha}='+tx(Bm,3)+'\\ \\text{T}','\\text{direction of }\\mathbf B:\\ '+beta+'^\\circ\\ \\text{from the axis}','B_{A}=\\dfrac{\\mu_0}{4\\pi}\\dfrac{2m}{r^{3}}='+tx(kA,3)+'\\ \\text{T (axis)}','B_{E}=-\\dfrac{\\mu_0}{4\\pi}\\dfrac{m}{r^{3}}=-'+tx(kE,3)+'\\ \\text{T (equator)}']);
  }
  fig=new Fig($(o.cv),{az:-28,el:40,half:4.0,minHalfW:7.6,target:[0,0,0],
    build:function(s){
      scene=s; tableGrid(s,-9,9,-5,5,.06);
      var mg=barMag(.9,.3,.6); s.add(mg);
      var az,pts,th;
      [2.2,4.2,6.5].forEach(function(r0){ var base=[]; for(th=.1;th<Math.PI-.09;th+=.05){ var rr=r0*Math.sin(th)*Math.sin(th); base.push(V(rr*Math.cos(th),rr*Math.sin(th),0)); }
        for(az=0;az<8;az++){ pts=base.map(function(p){return rotX(p,az*Math.PI/4);}); lineArrows(s,pts,GREY,.45,[.3,.7],.13); } });
    },
    labels:[{tex:'\\mathrm N',p:[.25,.28,0],dy:-2},{tex:'\\mathrm S',p:[-.25,.28,0],dy:-2},{tex:'P',p:[0,0,0],dy:-16},{tex:'r',p:[0,0,0],dy:10},{tex:'\\alpha',p:[0,0,0]},{tex:'\\mathbf B',p:[0,0,0],dx:14,dy:-6}]
  });
  if(o.sl) sl=Sliders(o.sl,[{k:'r',label:'r',unit:'cm',min:5,max:16,step:.1,val:rcm,fmt:function(v){return v.toFixed(1);},on:function(v){ rcm=v; upd(); }},
    {k:'a',label:'α',unit:'°',min:-180,max:180,step:1,val:o.a||0,fmt:function(v){return String(Math.round(v));},on:function(v){ al=v/DEG; upd(); }}]);
  upd();
  return {fig:fig,set:function(r,a,mm){ if(r!=null) rcm=r; if(a!=null) al=a/DEG; if(mm!=null) m=mm; upd(); }};
}
var dipD=DipField({cv:'cv4',ro:'ro4',chv:'chD',sl:'slD',m:.48,r:10,a:0});
chipRow('chD2',[['Axis α = 0°',0],['Equator α = 90°',90],['α = 45°',45],['α = 135°',135]].map(function(c){ return {label:c[0],mo:true,fn:function(){ dipD.set(null,c[1]); }}; }),true);

/* ===== FIG E : Example 5.2 (needle Q near needle P) ===== */
var figE=(function(){
  var fig, scene, dyn, sel=-1, rc=3;
  var mP=V(0,0,-1);
  var Q0=[ {n:'Q_1',p:V(-1,0,0),m:V(1,0,0)},{n:'Q_2',p:V(1,0,0),m:V(1,0,0)},{n:'Q_3',p:V(rc,0,0),m:V(0,0,1)},{n:'Q_4',p:V(0,0,-rc),m:V(0,0,1)},{n:'Q_5',p:V(-rc,0,0),m:V(0,0,-1)},{n:'Q_6',p:V(0,0,rc),m:V(0,0,-1)} ];
  var Q=[], needles=[];
  function reset(){ Q=Q0.map(function(q){ return {n:q.n,p:q.p.clone(),m:q.m.clone()}; }); }
  function eval1(q){ var b=MAG.fieldOfP(q.p.x,q.p.z,rc), B=V(b[0],0,b[1]), r=MAG.verdict([q.p.x,q.p.z],[q.m.x,q.m.z],rc);
    return {B:B,tau:r.tau,U:r.U,ang:ang3(q.m,B)*DEG,v:r.v}; }
  var COL={x:AMBER,s:TEAL,u:RED};
  var NAME={x:'not in equilibrium',s:'stable',u:'unstable'};
  function upd(){
    if(dyn) scene.remove(dyn); dyn=new THREE.Group(); var rows='';
    Q.forEach(function(q,i){ var e=eval1(q); needles[i].position.copy(q.p); needles[i].rotation.y=Math.atan2(-q.m.z,q.m.x);
      var rg=ring(.55,.025,COL[e.v]); rg.rotation.x=Math.PI/2; rg.position.copy(q.p); dyn.add(rg);
      if(i==sel){ var r2=ring(.7,.02,INK); r2.rotation.x=Math.PI/2; r2.position.copy(q.p); dyn.add(r2); }
      if(e.tau<1e-6) dyn.add(arrow(q.p.clone().add(V(0,.3,0)),e.B.clone().setLength(1),.85,0x7aa2e0,.025));
      rows+='<tr><td>'+q.n.replace('_','<sub>')+'</sub></td><td>'+Math.round(e.ang)+'°</td><td>'+(e.tau<1e-6?'0':e.tau.toFixed(2).replace(/\.?0+$/,''))+'</td><td>'+(Math.abs(e.U)<1e-6?'0':(e.U>0?'+':'−')+Math.abs(e.U).toFixed(2).replace(/\.?0+$/,''))+'</td><td><span class="dotc" style="background:#'+('000000'+COL[e.v].toString(16)).slice(-6)+'"></span>'+NAME[e.v]+'</td></tr>'; });
    scene.add(dyn);
    $('ro5').innerHTML='<table class="tb sm"><tr><th>Needle</th><th>angle (m<sub>Q</sub>, B<sub>P</sub>)</th><th>|τ| / U₀</th><th>U / U₀</th><th>verdict</th></tr>'+rows+'</table><div class="unit">U₀ = μ₀m²/(4πr³), r = radius of the dashed circle. Q₁ and Q₂ sit at r/3, so B<sub>P</sub> there is 27 times larger.</div>';
    fig.touch();
  }
  fig=new Fig($('cv5'),{az:-24,el:44,half:4.2,minHalfW:5.4,target:[0,0,0],
    build:function(s){
      scene=s; reset(); tableGrid(s,-5,5,-4,4,.06);
      s.add(circleY(rc,0,GREY,.8,true));
      var p=barMag(.9,.3,.6); p.rotation.y=Math.PI/2; s.add(p); s.add(arrow(V(0,.3,0),V(0,0,-1),1.4,NAVY,.03));
      Q.forEach(function(){ var g=barMag(.8,.26,.6); s.add(g); needles.push(g); });
    },
    labels:[{tex:'P',p:[.0,.3,0],dx:18,dy:-4},{tex:'Q_1',p:[-1,0,0],dy:26,dx:-4},{tex:'Q_2',p:[1,0,0],dy:26,dx:4},{tex:'Q_3',p:[rc,0,0],dx:26},{tex:'Q_4',p:[0,0,-rc],dy:-28},{tex:'Q_5',p:[-rc,0,0],dx:-26},{tex:'Q_6',p:[0,0,rc],dy:28},{tex:'\\mathbf m_P',p:[0,0,-1],dx:-22,dy:-8}]
  });
  var slE=Sliders('slE',[{k:'a',label:'direction of the chosen Q',unit:'°',min:-180,max:180,step:1,val:0,fmt:function(v){return String(Math.round(v));},on:function(v){ if(sel<0) sel=0; var a=v/DEG; Q[sel].m.set(Math.cos(a),0,-Math.sin(a)); upd(); }}]);
  function pick(i){ sel=i; slE.set('a',Math.round(Math.atan2(-Q[i].m.z,Q[i].m.x)*DEG)); upd(); }
  pick(0);
  chipRow('chE2',['Q₁','Q₂','Q₃','Q₄','Q₅','Q₆'].map(function(n,i){ return {label:n,on:i==0,fn:function(){ pick(i); }}; }).concat([{label:'Reset to Fig. 5.4',mo:true,fn:function(){ reset(); pick(sel); }}]),true);
  return fig;
})();

/* ===== FIG F : Gauss's law for magnetism ===== */
var figF=(function(){
  var sol=makeSol(16,.36,4,.1,24), fig, scene, C=V(2,0,0), R=1.0, mode='mag', gMag, gQ, sph, geo, unit=[], nT=16, nP=32, handle, sl;
  function fieldFn(p){ if(mode=='mag') return sol.B(p); var d=p.length(), r3=d*d*d; return p.clone().divideScalar(r3); }
  function compute(){
    var n=unit.length, col=geo.attributes.color.array, f=new Float32Array(n), i, iy, ix, out=0, inn=0, vmax=1e-12;
    for(i=0;i<n;i++){ var u=unit[i], P=V(C.x+R*u.x,C.y+R*u.y,C.z+R*u.z); f[i]=fieldFn(P).dot(u); vmax=Math.max(vmax,Math.abs(f[i])); }
    var dA=(Math.PI/nT)*(2*Math.PI/nP)*R*R;
    for(iy=0;iy<=nT;iy++){ var w=Math.sin(iy/nT*Math.PI)*dA; for(ix=0;ix<nP;ix++){ var q=f[iy*(nP+1)+ix]*w; if(q>0) out+=q; else inn+=q; } }
    for(i=0;i<n;i++){ var t=Math.pow(Math.abs(f[i])/vmax,.6), b=f[i]>=0?[.80,.22,.17]:[.12,.36,.75], k=.2+.8*t;
      col[3*i]=.99+(b[0]-.99)*k; col[3*i+1]=.98+(b[1]-.98)*k; col[3*i+2]=.94+(b[2]-.94)*k; }
    geo.attributes.color.needsUpdate=true;
    return {out:out,inn:inn,net:out+inn};
  }
  function fx(x){ return (x>=0?'+':'−')+Math.abs(x).toFixed(3); }
  function upd(){
    sph.position.copy(C); sph.scale.setScalar(R); handle.position.copy(C);
    if(sl){ sl.set('R',+R.toFixed(2)); sl.set('x',+C.x.toFixed(2)); sl.set('z',+C.z.toFixed(2)); }
    var r=compute(), lines;
    if(mode=='mag'){
      var inN=C.distanceTo(V(2,0,0))<R, inS=C.distanceTo(V(-2,0,0))<R, enc=(inN&&inS)?'the whole magnet':inN?'only the N pole':inS?'only the S pole':'no pole';
      lines=['\\text{sphere encloses: '+enc+'}','\\Phi_{\\text{out}}='+fx(r.out)+',\\ \\Phi_{\\text{in}}='+fx(r.inn),'\\Phi_B=\\sum \\mathbf B\\cdot\\Delta\\mathbf S='+fx(r.net)+'\\approx0'];
    } else {
      var inQ=C.length()<R;
      lines=['\\text{sphere encloses the charge: '+(inQ?'yes':'no')+'}','\\Phi_{\\text{out}}='+fx(r.out)+',\\ \\Phi_{\\text{in}}='+fx(r.inn),'\\Phi_E=\\sum \\mathbf E\\cdot\\Delta\\mathbf S='+fx(r.net)+(inQ?'=4\\pi q':'\\approx0')];
    }
    setRO('ro6',lines.concat(['\\text{(flux in units of }B_c\\,l^2/16\\text{; sphere radius }R='+R.toFixed(2)+'\\text{)}'])); fig.touch();
  }
  function setMode(m,c,r){ mode=m; gMag.visible=m=='mag'; gQ.visible=m!='mag'; C.copy(c); R=r; upd(); }
  fig=new Fig($('cv6'),{az:-28,el:38,half:3.8,minHalfW:5.2,target:[0,0,0],
    build:function(s){
      scene=s; tableGrid(s,-5,5,-3.5,3.5,.06);
      gMag=new THREE.Group(); gMag.add(barMag(4,.72,.55)); fieldLines(gMag,function(p){return sol.B(p);},[.27,.31,.335],8,STEEL,.6,.06,7); s.add(gMag);
      gQ=new THREE.Group(); gQ.add(dot(V(0,0,0),.16,RED)); var i;
      for(i=0;i<26;i++){ var z=1-2*(i+.5)/26, rr=Math.sqrt(1-z*z), a=i*2.399963, d=V(rr*Math.cos(a),z,rr*Math.sin(a)); gQ.add(arrow(d.clone().multiplyScalar(.25),d,3.6,RED,.012,.2)); }
      gQ.visible=false; s.add(gQ);
      geo=new THREE.SphereGeometry(1,nP,nT); var pa=geo.attributes.position, c=new Float32Array(pa.count*3);
      for(i=0;i<pa.count;i++) unit.push(V(pa.getX(i),pa.getY(i),pa.getZ(i)).normalize());
      geo.setAttribute('color',new THREE.BufferAttribute(c,3));
      sph=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.5,side:THREE.DoubleSide,depthWrite:false})); s.add(sph);
      handle=dot(V(0,0,0),.1,INK); s.add(handle);
    },
    labels:[{tex:'\\mathrm N',p:[1,.52,0]},{tex:'\\mathrm S',p:[-1,.52,0]}]
  });
  sl=Sliders('slF',[{k:'R',label:'sphere radius R',unit:'',min:.4,max:3,step:.05,val:1,fmt:function(v){return v.toFixed(2);},on:function(v){ R=v; upd(); }},
    {k:'x',label:'centre x',unit:'',min:-5,max:5,step:.05,val:2,fmt:function(v){return v.toFixed(2);},on:function(v){ C.x=v; upd(); }},
    {k:'z',label:'centre z',unit:'',min:-3.4,max:3.4,step:.05,val:0,fmt:function(v){return v.toFixed(2);},on:function(v){ C.z=v; upd(); }}]);
  upd();
  chipRow('chF2',[{label:'Magnet: B',on:true,fn:function(){ setMode('mag',V(2,0,0),1.0); }},{label:'Electric charge: E',fn:function(){ setMode('el',V(.7,0,0),1.3); }},
    {label:'Small sphere',mo:true,fn:function(){ R=.6; upd(); }},{label:'Large sphere',mo:true,fn:function(){ R=2.2; upd(); }},{label:'Around N pole',mo:true,fn:function(){ if(mode=='mag'){ C.set(2,0,0); R=1.0; upd(); } }},{label:'Whole magnet',mo:true,fn:function(){ if(mode=='mag'){ C.set(0,0,0); R=3.0; upd(); } }}],true);
  return fig;
})();

/* ===== FIG G : solenoid with a core (H, M, B) ===== */
var figG=(function(){
  var fig, scene, dyn, core, coreMat, mur=400, I=2.0, n=1000, mu0=4e-7*Math.PI, SC, sl;
  var COREC={dia:0x5b8a9a, para:0xd98a1c, sup:0x9ad0ff};
  function vals(){ return MAG.core(n,I,mur); }
  function upd(){
    if(dyn) scene.remove(dyn); dyn=new THREE.Group();
    var v=vals(), B0=mu0*v.H, mM=mu0*v.M, x0=-3, L0=B0*SC, LM=mM*SC, LB=v.B*SC;
    function ar(from,len,color,z,r){ if(Math.abs(len)<.02) return; dyn.add(arrow(V(from,0,z),V(len>0?1:-1,0,0),Math.abs(len),color,r||.06,Math.min(.3,Math.abs(len)*.5))); }
    ar(x0,L0,BLUE,2.0); ar(x0+L0,LM,AMBER,2.0); ar(x0,LB,NAVY,2.9,.075);
    dyn.add(mkLine([V(x0,0,1.6),V(x0,0,3.2)],GREY,.6,true));
    var kx=-3+6*I/4, kh=new THREE.Mesh(new THREE.SphereGeometry(.26,16,12),faint(RED,.4)); kh.position.set(kx,0,5.0); dyn.add(kh); dyn.add(dot(V(kx,0,5.0),.1,INK));
    core.visible=mur!=1; coreMat.color.setHex(mur==0?COREC.sup:mur<1?COREC.dia:COREC.para);
    scene.add(dyn);
    var L=fig.labs; L[0].p.set(x0,0,2.0); L[1].p.set(x0+L0+LM,0,2.0); L[2].p.set(x0+LB,0,2.9); L[3].p.set(kx,0,5.0); L[1].el.style.display=Math.abs(LM)>.15?'':'none'; L[0].el.style.display=Math.abs(L0)>.15?'':'none';
    katex.render('I='+I.toFixed(1)+'\\ \\text{A}',L[3].el,{throwOnError:false}); fig.touch();
    if(sl) sl.set('I',+I.toFixed(1));
    var chi=mur-1;
    setRO('ro8',['H=nI='+n+'\\times'+I.toFixed(1)+'='+tx(v.H,3)+'\\ \\text{A/m}','M=(\\mu_r-1)H='+tx(chi,3)+'\\times'+tx(v.H,3)+'='+tx(v.M,3)+'\\ \\text{A/m}','B=\\mu_0\\mu_rH=\\mu_0(H+M)='+tx(v.B,4)+'\\ \\text{T}','I_M=(\\mu_r-1)I='+tx(chi*I,3)+'\\ \\text{A}']);
  }
  fig=new Fig($('cv8'),{az:-26,el:38,half:4.0,minHalfW:5.5,target:[0,0,2.4],
    build:function(s){
      scene=s; var k;
      SC=5.0/(mu0*400*n*4);
      for(k=0;k<15;k++){ var rg=ring(1.0,.03,STEEL); rg.rotation.y=Math.PI/2; rg.position.x=-3.2+6.4*k/14; s.add(rg); if(k%3==0) s.add(cone(V(-3.2+6.4*k/14,1.0,0),V(0,0,1),.3,AMBER)); }
      coreMat=faint(COREC.para,.28); core=new THREE.Mesh(new THREE.CylinderGeometry(.78,.78,6.4,32,1,true),coreMat); core.rotation.z=Math.PI/2; s.add(core);
      s.add(mkLine([V(-3,0,5.0),V(3,0,5.0)],GREY,.8)); s.add(mkLine([V(-3,0,4.9),V(-3,0,5.1)],GREY,.8)); s.add(mkLine([V(3,0,4.9),V(3,0,5.1)],GREY,.8));
    },
    labels:[{tex:'B_0',p:[0,0,0],dx:-18},{tex:'\\mu_0M',p:[0,0,0],dx:26},{tex:'B',p:[0,0,0],dx:16},{tex:'I',p:[0,0,5.0],dy:22},{text:'0 A',p:[-3,0,5.0],dy:-14,cls:'hi'},{text:'4 A',p:[3,0,5.0],dy:-14,cls:'hi'},{text:'solenoid with core',p:[0,1.0,0],dy:-16,cls:'hi'}]
  });
  sl=Sliders('slG',[{k:'I',label:'current I',unit:'A',min:0,max:4,step:.1,val:2,fmt:function(v){return v.toFixed(1);},on:function(v){ I=v; upd(); }}]);
  upd();
  chipRow('chG2',[['μ<sub>r</sub> = 400 (Ex. 5.5)',400],['μ<sub>r</sub> = 5',5],['vacuum μ<sub>r</sub> = 1',1],['diamagnet μ<sub>r</sub> = 0.7 ✱',.7],['superconductor μ<sub>r</sub> = 0',0]].map(function(c,i){ return {label:c[0],on:i==0,fn:function(){ mur=c[1]; upd(); }}; }),true);
  return fig;
})();

/* ===== FIG H : sphere in a uniform field (dia / para / ferro) ===== */
var figH=(function(){
  var fig, scene, g=null, sphM, mur=1.5, a=1.0;
  /* exact field of a sphere (radius a, permeability mu_r) in a uniform field B0 along x, B0 = 1 */
  function Bf(p,mu){ var r=p.length(); if(r<a) return V(3*mu/(mu+2),0,0); var k=(mu-1)/(mu+2), c=p.x/r, f=k*a*a*a/(r*r*r); return V(1+f*(3*c*c-1),f*3*c*p.y/r,f*3*c*p.z/r); }
  function lineFrom(y0,mu){ var P=V(-4.6,y0,0), pts=[P.clone()], i; for(i=0;i<600;i++){ var b1=Bf(P,mu), l1=b1.length(); if(l1<1e-9) break; var Pm=P.clone().addScaledVector(b1,.04/l1), b2=Bf(Pm,mu), l2=b2.length(); if(l2<1e-9) break; P.addScaledVector(b2,.08/l2); pts.push(P.clone()); if(P.x>4.6||Math.abs(P.y)>5) break; } return pts; }
  function build(){
    if(g) scene.remove(g); g=new THREE.Group();
    [.0001,.5,1.0,1.5,2.1].forEach(function(y0){ var t=lineFrom(y0,mur); for(var k=0;k<4;k++){ var ph=k*Math.PI/2; lineArrows(g,t.map(function(p){return rotX(p,ph);}),STEEL,.7,[.15,.85],.15); } });
    scene.add(g);
    sphM.material.color.setHex(mur<1?0x5b8a9a:mur==1?0xaaaaaa:mur>50?0xb5472b:0xd98a1c); sphM.material.opacity=mur==1?.06:.28; fig.touch();
  }
  function setChi(chi){ mur=1+chi; build();
    var Bin=MAG.sphereInside(mur), bar=mur;
    function f7(x){ return Math.abs(x-1)<1e-3?x.toFixed(7):x.toFixed(3); }
    var tend=chi<0?'\\text{moves to weaker field (repelled)}':chi>0?'\\text{moves to stronger field (attracted)}':'\\text{no force}';
    setRO('ro9',['\\chi='+tx(chi,3)+',\\ \\mu_r=1+\\chi='+(Math.abs(chi)<1e-3&&chi!==0?(1+chi).toFixed(5):tx(mur,4)),'\\text{sphere: }B_{\\text{in}}/B_0=\\dfrac{3\\mu_r}{\\mu_r+2}='+f7(Bin),'\\text{long bar: }B/B_0=\\mu_r='+f7(bar),tend]); }
  fig=new Fig($('cv9'),{az:-22,el:34,half:3.6,minHalfW:5.6,target:[0,0,0],
    build:function(s){ scene=s; sphM=new THREE.Mesh(new THREE.SphereGeometry(a,32,20),faint(0xd98a1c,.28)); s.add(sphM);
      [[1,0,0],[0,1,0],[0,0,1]].forEach(function(ax){ var pts=[],i; for(i=0;i<=72;i++){ var t=i/72*Math.PI*2, c=Math.cos(t)*a, sn=Math.sin(t)*a; pts.push(ax[0]?V(0,c,sn):ax[1]?V(c,0,sn):V(c,sn,0)); } s.add(mkLine(pts,INK,.5)); }); },
    labels:[{tex:'\\mathbf B_0',p:[-4.3,0,0],dy:-18},{text:'material sphere',p:[0,1.0,0],dy:-16,cls:'hi'}]
  });
  setChi(.5);
  var C=[['Superconductor χ = −1',-1],['Diamagnet χ = −0.5 ✱',-.5],['Vacuum χ = 0',0],['Paramagnet χ = +0.5 ✱',.5],['Ferromagnet μ<sub>r</sub> = 400',399],['Real diamagnet −10⁻⁵',-1e-5],['Real paramagnet +10⁻⁵',1e-5]];
  chipRow('chH2',C.map(function(c,i){ return {label:c[0],on:i==3,fn:function(){ setChi(c[1]); }}; }),true);
  return fig;
})();

/* ===== FIG I : ferromagnetic domains (toy model) ===== */
var figI=(function(){
  var fig, scene, dyn, plot, sl, nC=6, n=30, phi=[], phi2=[], h=0, psi=0, peak=0, psiPk=0, mat='soft', hot=false, tip=V(0,0,0), RMAX=3.2;
  var r=rng(5); function perm(){ var a=[],i; for(i=0;i<n;i++) a.push(i); for(i=n-1;i>0;i--){ var j=Math.floor(r()*(i+1)), t=a[i]; a[i]=a[j]; a[j]=t; } return a.map(function(k){ return 2*Math.PI*k/n; }); }
  phi=perm(); phi2=perm();
  function sOf(x){ return (1-Math.exp(-4*x))/(1-Math.exp(-4)); }
  function eff(hh){ var s=sOf(hh), p=psi; if(mat=='hard'){ var sr=.82*sOf(peak); if(sr>s){ s=sr; p=psiPk; } } if(hot) s*=.12; return {s:s,psi:p}; }
  function Mof(hh){ var e=eff(hh), P=hot?phi2:phi, sum=0,i; for(i=0;i<n;i++) sum+=Math.cos((1-e.s)*wrapPi(P[i]-e.psi)); return sum/n; }
  var pspec={x0:0,x1:1,y0:-.1,y1:1.05,tx:[0,.25,.5,.75,1],ty:[0,.5,1],xl:'applied field B₀ / B_sat',fmt:function(t){return String(t);},curves:[]};
  function upd(){
    if(dyn) scene.remove(dyn); dyn=new THREE.Group();
    var e=eff(h), P=hot?phi2:phi, i, M=0;
    for(i=0;i<n;i++){ var cx=-2.5+(i%nC), cz=-2+Math.floor(i/nC), ang=e.psi+(1-e.s)*wrapPi(P[i]-e.psi), al=Math.cos(ang-e.psi); M+=al;
      var w=hot?.62:.6+.3*Math.max(0,al), col=hot?0xb8b2a0:(al>.5?0xe9a23b:al>-.3?0xc9c2a8:0x6b87b8);
      var b=new THREE.Mesh(new THREE.BoxGeometry(1,.1,1),faint(col,hot?.35:.55)); b.scale.set(w,1,w); b.position.set(cx,0,cz); dyn.add(b);
      var d=V(Math.cos(ang),0,-Math.sin(ang)); dyn.add(arrow(V(cx,.08,cz).addScaledVector(d,hot?-.18:-.3),d,hot?.36:.6,INK,.035,.2)); }
    M/=n;
    var Lh=h*RMAX, d0=V(Math.cos(psi),0,-Math.sin(psi)); tip.copy(d0).multiplyScalar(Lh).setY(.55);
    if(Lh>.15) dyn.add(arrow(V(0,.55,0),d0,Lh,NAVY,.06,Math.min(.35,Lh*.5)));
    var hn=new THREE.Mesh(new THREE.SphereGeometry(.3,16,12),faint(NAVY,.35)); hn.position.copy(tip); dyn.add(hn);
    scene.add(dyn); fig.labs[0].p.copy(tip).add(V(0,0,.55)); fig.touch();
    if(sl) sl.set('h',+h.toFixed(2));
    setRO('ro10',['B_0='+r1(h,2)+'\\,B_{\\text{sat}},\\ \\ M/M_s='+r1(M,2),(hot?'\\text{high T: domains destroyed, weak response}':(mat=='hard'?'\\text{Alnico: alignment stays when }B_0\\to0':'\\text{soft iron: alignment lost when }B_0\\to0'))]);
    pspec.curves=[{name:'M / Ms',color:'#0b685f',f:function(x){ return Mof(x); }}]; plot.set(h);
  }
  fig=new Fig($('cv10'),{az:-24,el:44,half:4.1,minHalfW:4.8,target:[0,0,0],
    build:function(s){ scene=s; tableGrid(s,-4,4,-3.4,3.4,.05); },
    labels:[{tex:'\\mathbf B_0',p:[0,0,0],dx:18}]
  });
  plot=new Plot($('pl10'),pspec);
  sl=Sliders('slI',[{k:'h',label:'B<sub>0</sub> / B<sub>sat</sub>',unit:'',min:0,max:1,step:.01,val:0,fmt:function(v){return v.toFixed(2);},on:function(v){ h=v; if(h>peak){ peak=h; psiPk=psi; } upd(); }}]);
  upd();
  function preset(v){ psi=0; h=v; if(h>peak){ peak=h; psiPk=0; } upd(); }
  chipRow('chI2',[{label:'B₀ = 0',mo:true,fn:function(){ preset(0); }},{label:'weak',mo:true,fn:function(){ preset(.25); }},{label:'strong',mo:true,fn:function(){ preset(.6); }},{label:'saturation',mo:true,fn:function(){ preset(1); }}],true);
  chipRow('chI3',[{label:'Soft iron',on:true,fn:function(){ mat='soft'; peak=0; upd(); }},{label:'Alnico (hard)',fn:function(){ mat='hard'; peak=0; upd(); }},{label:'Heat above T<sub>c</sub>',mo:true,fn:function(b){ hot=!hot; b.classList.toggle('on',hot); upd(); }}],true);
  return fig;
})();

/* ===== Exercises: reuse the dipole figures ===== */
var dip11=DipFig({cv:'cv11',ro:'ro11',pl:'pl11',chv:'chX',sl:'slX',m:.36,B:.25,th:30});
chipRow('chX2',[['Ex 5.1',.36,.25,30],['Ex 5.2 stable',.32,.15,0],['Ex 5.2 unstable',.32,.15,180],['Ex 5.4',.6,.25,30],['Ex 5.5 (i) 90°',1.5,.22,90],['Ex 5.5 (ii) 180°',1.5,.22,180],['Ex 5.6',1.28,.075,30]].map(function(c){ return {label:c[0],mo:true,fn:function(){ dip11.set(c[1],c[2],c[3]); }}; }),true);
var dip12=DipField({cv:'cv12',ro:'ro12',chv:'chY',sl:'slY',m:.48,r:10,a:0});
chipRow('chY2',[['(a) axis α = 0°',0],['(b) equator α = 90°',90]].map(function(c){ return {label:c[0],mo:true,fn:function(){ dip12.set(10,c[1]); }}; }),true);
