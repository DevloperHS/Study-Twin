/* Three Dimensional Geometry — the formulas (pure functions on [x,y,z] arrays; checked by notes-src/check.mjs) */
var G3={
  sub:function(a,b){ return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]; },
  add:function(a,b){ return [a[0]+b[0],a[1]+b[1],a[2]+b[2]]; },
  mul:function(a,k){ return [a[0]*k,a[1]*k,a[2]*k]; },
  dot:function(a,b){ return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; },
  cross:function(a,b){ return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]; },
  len:function(a){ return Math.sqrt(a[0]*a[0]+a[1]*a[1]+a[2]*a[2]); },
  /* d.c.'s from the angles α, β, γ (radians) the line makes with the axes: l = cos α, m = cos β, n = cos γ */
  dcFromAngles:function(al,be,ga){ return [Math.cos(al),Math.cos(be),Math.cos(ga)]; },
  /* a direction given by γ (angle with OZ) and φ (angle of its shadow on the XY-plane from OX) */
  dirFromPolar:function(ga,ph){ return [Math.sin(ga)*Math.cos(ph),Math.sin(ga)*Math.sin(ph),Math.cos(ga)]; },
  /* the angles α, β, γ (radians) of a direction */
  angles:function(d){ var r=G3.len(d); return [Math.acos(d[0]/r),Math.acos(d[1]/r),Math.acos(d[2]/r)]; },
  /* d.c.'s from direction ratios a, b, c: l = a/√(a²+b²+c²) … (the + sign; the − sign gives the opposite sense) */
  dcFromRatios:function(d){ var r=G3.len(d); return [d[0]/r,d[1]/r,d[2]/r]; },
  /* the line through P and Q: PQ and the d.c.'s (x2−x1)/PQ, (y2−y1)/PQ, (z2−z1)/PQ */
  dist:function(P,Q){ return G3.len(G3.sub(Q,P)); },
  dcTwoPoints:function(P,Q){ return G3.dcFromRatios(G3.sub(Q,P)); },
  /* proportional direction ratios (parallel lines, collinear points) */
  parallel:function(a,b){ return G3.len(G3.cross(a,b))<1e-9*Math.max(1,G3.len(a)*G3.len(b)); },
  collinear:function(A,B,C){ return G3.parallel(G3.sub(B,A),G3.sub(C,B)); },
  /* r = a + λb */
  point:function(a,b,lam){ return G3.add(a,G3.mul(b,lam)); },
  /* acute angle between two lines with direction ratios b1, b2: cos θ = |b1·b2| / (|b1||b2|) */
  cosAngle:function(b1,b2){ return Math.abs(G3.dot(b1,b2))/(G3.len(b1)*G3.len(b2)); },
  sinAngle:function(b1,b2){ return G3.len(G3.cross(b1,b2))/(G3.len(b1)*G3.len(b2)); },
  angle:function(b1,b2){ return Math.acos(Math.min(1,G3.cosAngle(b1,b2))); },
  /* shortest distance between r = a1 + λb1 and r = a2 + μb2 (skew or intersecting): |(b1×b2)·(a2−a1)| / |b1×b2| */
  sdSkew:function(a1,b1,a2,b2){ var n=G3.cross(b1,b2); return Math.abs(G3.dot(n,G3.sub(a2,a1)))/G3.len(n); },
  /* distance between parallel lines r = a1 + λb and r = a2 + μb: |b×(a2−a1)| / |b| */
  sdParallel:function(a1,a2,b){ return G3.len(G3.cross(b,G3.sub(a2,a1)))/G3.len(b); },
  /* any pair: parallel lines use the second formula */
  sd:function(a1,b1,a2,b2){ return G3.parallel(b1,b2)?G3.sdParallel(a1,a2,b1):G3.sdSkew(a1,b1,a2,b2); },
  /* the feet of the common perpendicular: P on line 1 (λ) and Q on line 2 (μ) with PQ ⟂ b1 and PQ ⟂ b2 */
  feet:function(a1,b1,a2,b2){
    var w=G3.sub(a1,a2), A=G3.dot(b1,b1), B=G3.dot(b1,b2), C=G3.dot(b2,b2), D=G3.dot(b1,w), E=G3.dot(b2,w), den=A*C-B*B;
    var lam=den?(B*E-C*D)/den:0, mu=den?(A*E-B*D)/den:E/C;
    return {lam:lam,mu:mu,P:G3.point(a1,b1,lam),Q:G3.point(a2,b2,mu)};
  },
  /* Fig 11.5: a room l × w × h; GE runs across the ceiling, DB down the wall. Their shortest distance. */
  room:function(l,w,h){ return {G:[0,0,h],E:[l,w,h],D:[l,0,h],B:[l,w,0]}; },
  roomSD:function(l,w,h){ var r=G3.room(l,w,h); return G3.sdSkew(r.G,G3.sub(r.E,r.G),r.D,G3.sub(r.B,r.D)); },
  /* the 3×3 determinant of the Cartesian shortest-distance formula */
  det3:function(r1,r2,r3){ return G3.dot(r1,G3.cross(r2,r3)); }
};
