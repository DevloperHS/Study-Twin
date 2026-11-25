/* ================= Resultant of two forces: figure (same drawing as the original; numbers from NW) ================= */
(function(){
  var S=10, F1=30, F2=20, TH=60, lock=false, dyn=null, fig, sl;
  var A=V(3,0,0), B=V(1,0,-1.7321);
  function f1(x){ return (Math.round(x*10)/10).toString(); }
  function rebuild(){
    var v=NW.vectors(F1/S,F2/S,TH/DEG); A.set(v.A[0],0,v.A[1]); B.set(v.B[0],0,v.B[1]);
    if(dyn) fig.root.remove(dyn); dyn=new THREE.Group();
    var R=A.clone().add(B), O=V(0,0,0), th=TH/DEG;
    dyn.add(mkLine([A,R],GREY,.95,true)); dyn.add(mkLine([B,R],GREY,.95,true));
    dyn.add(arrow(O,B,B.length(),RED,.04)); dyn.add(arrow(O,A,A.length(),BLUE,.04)); if(R.length()>.02) dyn.add(arrow(O,R,R.length(),NAVY,.052));
    var u=A.clone().normalize(), w=B.clone().normalize().sub(u.clone().multiplyScalar(Math.cos(th)));
    var mid=u.clone();
    if(w.length()>1e-3){ w.normalize(); dyn.add(arcLine(O,u,w,.85,0,th,INK,1)); mid=u.clone().multiplyScalar(Math.cos(th/2)).add(w.clone().multiplyScalar(Math.sin(th/2))); }
    else if(th>3){ mid=V(0,0,-1); }
    [A,B].forEach(function(p,i){ var h=new THREE.Mesh(new THREE.SphereGeometry(.17,16,12),faint(i?RED:BLUE,.28)); h.position.copy(p); dyn.add(h); });
    fig.root.add(dyn); fig.touch();
    var L=fig.labs; L[0].p.copy(A); L[1].p.copy(B); L[2].p.copy(R); L[3].p.copy(mid.multiplyScalar(1.25));
    var Rm=NW.resultant(F1,F2,th), phi=NW.direction(F1,F2,th)*DEG;
    katex.render('F_1='+f1(F1)+'\\ \\text{N},\\quad F_2='+f1(F2)+'\\ \\text{N},\\quad \\theta='+Math.round(TH)+'^\\circ',$('ro1'),{throwOnError:false});
    katex.render('R=\\sqrt{F_1^{2}+F_2^{2}+2F_1F_2\\cos\\theta}='+f1(Rm)+'\\ \\text{N},\\quad \\varphi='+Math.round(phi)+'^\\circ',$('ro2'),{throwOnError:false});
    fitOne($('ro1'),$('ro1').querySelector('.katex')); fitOne($('ro2'),$('ro2').querySelector('.katex'));
    sl.set('f1',F1); sl.set('f2',F2); sl.set('th',TH);
  }
  fig=new Fig($('cv1'),{az:-28, el:46, half:2.6, minHalfW:3.7, target:[1.6,0,-.7],
    build:function(s){ var i; for(i=-4;i<=4;i++){ s.add(mkLine([V(i,0,-4),V(i,0,4)],INK,i?.1:.35)); s.add(mkLine([V(-4,0,i),V(4,0,i)],INK,i?.1:.35)); } },
    labels:[{tex:'F_1',p:[3,0,0],dx:20,dy:10},{tex:'F_2',p:[1,0,-1.7],dx:-18,dy:-8},{tex:'R',p:[4,0,-1.7],dx:20,dy:-8},{tex:'\\theta',p:[1,0,-.5],dx:0,dy:0}]});
  sl=Sliders('sl1',[{k:'f1',label:'F<sub>1</sub>',unit:'N',min:4,max:39,step:.5,val:F1,fmt:function(v){return f1(v);},on:function(v){ F1=v; rebuild(); }},
    {k:'f2',label:'F<sub>2</sub>',unit:'N',min:4,max:39,step:.5,val:F2,fmt:function(v){return f1(v);},on:function(v){ F2=v; rebuild(); }},
    {k:'th',label:'θ',unit:'°',min:0,max:180,step:1,val:TH,fmt:function(v){return String(Math.round(v));},on:function(v){ TH=v; rebuild(); }}]);
  rebuild();
  chipRow('ch1',[{label:'Reset',mo:true,fn:function(){ F1=30; F2=20; TH=60; rebuild(); }},
    {label:'θ = 0°',mo:true,fn:function(){ TH=0; rebuild(); }},{label:'θ = 90°',mo:true,fn:function(){ TH=90; rebuild(); }},{label:'θ = 180°',mo:true,fn:function(){ TH=180; rebuild(); }},
    {label:'Lock lengths',mo:true,fn:function(b){ lock=!lock; b.classList.toggle('on',lock); sl.enable('f1',!lock); sl.enable('f2',!lock); }}],false);
})();
