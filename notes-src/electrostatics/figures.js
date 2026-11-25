/* ================= Electrostatics: figures (same drawings as the original notes; geometry from ES) ================= */
function A3(a){ return V(a[0],a[1],a[2]); }

/* ---- Figure 1: charged ring ---- */
(function(){
  var R=1.3, px=2.1, L=1.5, phi=1.9, g=ES.ringGeometry(R,px,phi);
  var O=V(0,0,0), P=V(px,0,0), e1=A3(g.e1), e2=A3(g.e2), u1=A3(g.u1), u2=A3(g.u2);
  var c=g.cosTheta*L, foot=V(px+c,0,0), t1=P.clone().addScaledVector(u1,L), t2=P.clone().addScaledVector(u2,L);
  var w=V(0,u1.y,u1.z).normalize(), th=Math.acos(g.cosTheta);
  var arcMid=P.clone().addScaledVector(V(1,0,0),.95*Math.cos(th/2)).addScaledVector(w,.95*Math.sin(th/2));
  new Fig($('cv1'),{
    az:30, el:18, half:2.3, minHalfW:3.8, target:[1.7,0,0],
    build:function(s){
      s.add(mkLine([V(-1.9,0,0),V(4.9,0,0)],INK,.5,true));
      var rg=ring(R,.022,RED); rg.rotation.y=Math.PI/2; s.add(rg);
      for(var i=0;i<20;i++){ var a=i/20*Math.PI*2; s.add(dot(V(0,R*Math.sin(a),R*Math.cos(a)),.04,RED)); }
      s.add(dot(e1,.09,RED)); s.add(dot(e2,.07,GREY));
      s.add(mkLine([O,e1],INK,.8,true));
      s.add(mkLine([e1,P],INK,.95));
      s.add(mkLine([e2,P],GREY,.6,true));
      s.add(dot(P,.06,INK)); s.add(dot(O,.04,INK));
      s.add(arrow(P,u1,L,BLUE,.03));
      s.add(arrow(P,u2,L,GREY,.022));
      s.add(mkLine([foot,t1],BLUE,.9,true));
      s.add(mkLine([foot,t2],GREY,.8,true));
      /* the two axial parts add: 2 L cos θ along +x; the perpendicular parts (dashed) cancel */
      s.add(arrow(P,V(1,0,0),2*c,NAVY,.036));
      s.add(arcLine(P,V(1,0,0),w,.6,0,th,INK,1));
    },
    labels:[
      {tex:'dq',p:[e1.x,e1.y,e1.z],dx:-16,dy:-8},
      {tex:'R',p:[e1.x*.5,e1.y*.5,e1.z*.5],dx:-11,dy:2},
      {tex:'r',p:[(e1.x+P.x)/2,(e1.y+P.y)/2,(e1.z+P.z)/2],dx:4,dy:-11},
      {tex:'x',p:[px/2,0,0],dx:0,dy:14},
      {tex:'P',p:[P.x,P.y,P.z],dx:-10,dy:13},
      {tex:'\\theta',p:[arcMid.x,arcMid.y,arcMid.z],dx:9,dy:-1},
      {tex:'d\\vec E',p:[t1.x,t1.y,t1.z],dx:16,dy:10},
      {tex:'d\\vec E\'',p:[t2.x,t2.y,t2.z],dx:18,dy:-8},
      {tex:'dE\\sin\\theta',p:[(foot.x+t1.x)/2,(foot.y+t1.y)/2,(foot.z+t1.z)/2],dx:40,dy:8},
      {tex:'\\vec E',p:[px+2*c,0,0],dx:16,dy:-10}
    ]
  });
})();

/* ---- Figure 2(a): dipole, axial point ---- */
(function(){
  var a=.7, P=V(2.6,0,0);
  /* arrow lengths drawn as in the original (E+ longer than E−, net along p) */
  new Fig($('cv2a'),{
    az:22, el:16, half:1.9, minHalfW:3.15, target:[1.55,0,0],
    build:function(s){
      s.add(mkLine([V(-1.6,0,0),V(5.0,0,0)],INK,.45,true));
      s.add(tube(V(-a,0,0),V(a,0,0),.02,INK));
      s.add(dot(V(a,0,0),.17,RED)); s.add(dot(V(-a,0,0),.17,STEEL));
      s.add(arrow(V(-a,-.55,0),V(1,0,0),2*a,INK,.028));
      s.add(dot(P,.06,INK));
      s.add(arrow(P,V(1,0,0),1.5,BLUE,.03));
      s.add(arrow(P,V(-1,0,0),.5,BLUE,.03));
      s.add(mkLine([P,V(P.x,.55,0)],INK,.5,true));
      s.add(arrow(V(P.x,.55,0),V(1,0,0),1.0,NAVY,.036));
      s.add(dimLine(V(0,-1.05,0),V(P.x,-1.05,0),V(0,1,0),.08,INK));
    },
    labels:[
      {tex:'+q',p:[a,0,0],dx:0,dy:-17},
      {tex:'-q',p:[-a,0,0],dx:0,dy:-17},
      {tex:'\\vec p',p:[0,-.55,0],dx:0,dy:15},
      {tex:'P',p:[P.x,0,0],dx:-2,dy:16},
      {tex:'r',p:[P.x/2,-1.05,0],dx:0,dy:14},
      {tex:'E_{+}',p:[4.1,0,0],dx:6,dy:15},
      {tex:'E_{-}',p:[2.1,0,0],dx:-4,dy:-15},
      {tex:'\\vec E',p:[3.6,.55,0],dx:14,dy:-4}
    ]
  });
})();

/* ---- Figure 2(b): dipole, equatorial point ---- */
(function(){
  var a=.7, S=V(0,1.8,0), f=ES.dipoleEquatorialField(1,a,S.y), AL=.9;
  var Ep=A3(f.Ep).normalize(), Em=A3(f.Em).normalize();
  var tp=S.clone().addScaledVector(Ep,AL), tm=S.clone().addScaledVector(Em,AL);
  var thv=Math.acos(f.cosTheta), netL=2*AL*f.cosTheta;                 /* E = 2 E+ cos θ, along −x (opposite p) */
  var am=S.clone().addScaledVector(V(-1,0,0),.6*Math.cos(thv/2)).addScaledVector(V(0,1,0),.6*Math.sin(thv/2));
  new Fig($('cv2b'),{
    az:28, el:20, half:2.95, minHalfW:2.4, target:[0,.35,0],
    build:function(s){
      var disc=new THREE.Mesh(new THREE.CircleGeometry(2.1,64),faint(GREY,.10)); disc.rotation.y=Math.PI/2; s.add(disc);
      var pts=[]; for(var i=0;i<=72;i++){ var t=i/72*Math.PI*2; pts.push(V(0,2.1*Math.sin(t),2.1*Math.cos(t))); }
      s.add(mkLine(pts,GREY,.9,true));
      s.add(tube(V(-a,0,0),V(a,0,0),.02,INK));
      s.add(dot(V(a,0,0),.17,RED)); s.add(dot(V(-a,0,0),.17,STEEL));
      s.add(arrow(V(-a,-.5,0),V(1,0,0),2*a,INK,.028));
      s.add(mkLine([V(a,0,0),S],INK,.6,true)); s.add(mkLine([V(-a,0,0),S],INK,.6,true));
      s.add(dot(S,.06,INK));
      s.add(arrow(S,Ep,AL,BLUE,.03)); s.add(arrow(S,Em,AL,BLUE,.03));
      s.add(arrow(S,V(-1,0,0),netL,NAVY,.036));
      s.add(arcLine(S,V(-1,0,0),V(0,1,0),.6,0,thv,INK,1));
      s.add(dimLine(V(-1.6,0,0),V(-1.6,S.y,0),V(1,0,0),.08,INK));
    },
    labels:[
      {tex:'+q',p:[a,0,0],dx:24,dy:0},
      {tex:'-q',p:[-a,0,0],dx:-24,dy:0},
      {tex:'\\vec p',p:[0,-.5,0],dx:0,dy:15},
      {tex:'S',p:[S.x,S.y,S.z],dx:13,dy:10},
      {tex:'r',p:[-1.6,S.y/2,0],dx:-11,dy:0},
      {tex:'\\sqrt{r^{2}+a^{2}}',p:[a/2,S.y/2,0],dx:50,dy:-4},
      {tex:'E_{+}',p:[tp.x,tp.y,tp.z],dx:-6,dy:-14},
      {tex:'E_{-}',p:[tm.x,tm.y,tm.z],dx:-17,dy:4},
      {tex:'\\vec E',p:[S.x-netL,S.y,S.z],dx:-14,dy:-4},
      {tex:'\\theta',p:[am.x,am.y,am.z],dx:-9,dy:-8},
      {text:'equatorial plane',p:[0,-2.1,0],dx:0,dy:14,cls:'hi'}
    ]
  });
})();

/* ---- Figure 3: dipole in a uniform field ---- */
(function(){
  var a=1.1, th=40*Math.PI/180, d=V(Math.cos(th),Math.sin(th),0);
  var qp=d.clone().multiplyScalar(a), qm=d.clone().multiplyScalar(-a);
  var O=V(0,0,0), pTip=d.clone().multiplyScalar(.8), tau=A3(ES.torqueVec(1,1,th)).normalize();
  new Fig($('cv3'),{
    az:-35, el:20, half:2.9, minHalfW:3.4, target:[0,0,0],
    build:function(s){
      var pl=new THREE.Mesh(new THREE.PlaneGeometry(5.4,5.2),faint(GREY,.08)); s.add(pl);
      s.add(mkLine([V(-2.7,-2.6,0),V(2.7,-2.6,0),V(2.7,2.6,0),V(-2.7,2.6,0),V(-2.7,-2.6,0)],GREY,.8,true));
      [-2.1,-1.5,1.5,2.1].forEach(function(y){ s.add(arrow(V(-2.4,y,0),V(1,0,0),4.8,BLUE,.014,.24)); });
      s.add(mkLine([V(-2.4,qp.y,0),V(2.4,qp.y,0)],INK,.4,true));
      s.add(mkLine([V(-2.4,qm.y,0),V(2.4,qm.y,0)],INK,.4,true));
      s.add(tube(qm,qp,.02,INK));
      s.add(dot(qp,.17,RED)); s.add(dot(qm,.17,STEEL)); s.add(dot(O,.045,INK));
      s.add(arrow(qp,V(1,0,0),1.0,AMBER,.035));
      s.add(arrow(qm,V(-1,0,0),1.0,AMBER,.035));
      s.add(arrow(O,d,.8,INK,.03));
      s.add(arcLine(O,V(1,0,0),V(0,1,0),.65,0,th,INK,1));
      /* the arm of the couple: qp.y − qm.y = 2a sin θ */
      s.add(dimLine(V(2.5,qm.y,0),V(2.5,qp.y,0),V(1,0,0),.08,INK));
      s.add(arrow(O,tau,2.0,PURPLE,.036));
    },
    labels:[
      {tex:'+q',p:[qp.x,qp.y,qp.z],dx:-17,dy:-10},
      {tex:'-q',p:[qm.x,qm.y,qm.z],dx:-17,dy:-10},
      {tex:'\\vec p',p:[pTip.x,pTip.y,0],dx:-15,dy:-6},
      {tex:'\\theta',p:[.95*Math.cos(th/2),.95*Math.sin(th/2),0],dx:12,dy:10},
      {tex:'\\vec F_{+}',p:[qp.x+1.0,qp.y,0],dx:14,dy:-12},
      {tex:'\\vec F_{-}',p:[qm.x-1.0,qm.y,0],dx:-14,dy:14},
      {tex:'2a\\sin\\theta',p:[2.5,0,0],dx:-40,dy:-12},
      {tex:'\\vec E',p:[2.4,2.1,0],dx:14,dy:-6},
      {tex:'\\vec\\tau',p:[tau.x*2,tau.y*2,tau.z*2],dx:12,dy:-10}
    ]
  });
})();

/* ---- Figure 4: parallel-plate capacitor ---- */
(function(){
  var yt=1.01, yb=-1.01, pw=4.6, pd=3.2;
  var bx=.9, bz=.7, bh=.55, by=yt-.11-bh/2+.12;
  new Fig($('cv4'),{
    az:30, el:22, half:2.7, minHalfW:3.45, target:[0,0,0],
    build:function(s){
      s.add(slab(pw,.22,pd,RED,.10,V(0,yt,0)));
      s.add(slab(pw,.22,pd,STEEL,.10,V(0,yb,0)));
      var xs=[-1.8,-.9,0,.9,1.8], zs=[-1,0,1];
      xs.forEach(function(x){ zs.forEach(function(z){
        s.add(dot(V(x,yt-.11,z),.05,RED)); s.add(dot(V(x,yb+.11,z),.05,STEEL));
        if(Math.abs(x-bx)<1.0&&Math.abs(z-bz)<1.05) return;
        s.add(arrow(V(x,yt-.2,z),V(0,-1,0),1.55,BLUE,.022,.22));
      }); });
      s.add(pillbox(.5,bh,TEAL,bx,by,bz));
      s.add(arrow(V(bx,by-bh/2,bz),V(0,-1,0),1.3,NAVY,.034,.24));
      s.add(dimLine(V(2.65,yb+.11,0),V(2.65,yt-.11,0),V(1,0,0),.08,INK));
    },
    labels:[
      {tex:'+Q',p:[-2.0,yt+.11,1.6],dx:-4,dy:-14},
      {tex:'-Q',p:[-2.0,yb-.11,1.6],dx:-4,dy:16},
      {tex:'A',p:[1.6,yt+.11,-.9],dx:0,dy:-2},
      {tex:'d',p:[2.65,0,0],dx:12,dy:0},
      {tex:'\\vec E',p:[-1.8,0,1.0],dx:-12,dy:0},
      {tex:'\\Delta A',p:[bx+.5,by+bh/2,bz],dx:20,dy:0},
      {text:'pillbox',p:[bx,yt+.11,bz],dx:0,dy:-18,cls:'hi'}
    ]
  });
})();
