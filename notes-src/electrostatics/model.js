/* Electrostatics — the formulas and figure geometry (pure functions, no drawing; checked by notes-src/check.mjs) */
var ES={
  k:8.9875517923e9, eps0:8.8541878128e-12,
  /* page 2, Eq. (4): field on the axis of a ring */
  ringE:function(Q,x,R){ return this.k*Q*x/Math.pow(x*x+R*R,1.5); },
  /* Fig. 1 geometry: ring of radius R in the y-z plane, P at (px,0,0), element dq at angle phi.
     Returns the element, its opposite, and the unit field directions at P (for Q>0 they point away from dq). */
  ringGeometry:function(R,px,phi){
    var e1=[0,R*Math.sin(phi),R*Math.cos(phi)], e2=[0,-e1[1],-e1[2]];
    function unit(a){ var v=[px-a[0],-a[1],-a[2]], n=Math.hypot(v[0],v[1],v[2]); return [v[0]/n,v[1]/n,v[2]/n]; }
    var u1=unit(e1), u2=unit(e2);
    return {e1:e1,e2:e2,u1:u1,u2:u2,cosTheta:u1[0],r:Math.hypot(px,R)};
  },
  /* page 3, Eq. (2)/(3): exact axial field of a dipole (charges ±q at ±a) and its far form */
  dipoleAxialExact:function(q,a,r){ return this.k*q*(1/Math.pow(r-a,2)-1/Math.pow(r+a,2)); },
  dipoleAxialFormula:function(p,a,r){ return this.k*2*p*r/Math.pow(r*r-a*a,2); },
  /* page 4, Eqs. (4)–(6): equatorial point S=(0,r,0); fields of +q at (a,0,0) and −q at (−a,0,0) */
  dipoleEquatorialField:function(q,a,r){
    var d=Math.hypot(r,a), E1=this.k*q/(d*d);
    var Ep=[(0-a)/d*E1,(r-0)/d*E1,0];          /* away from +q */
    var Em=[(-a-0)/d*E1,(0-r)/d*E1,0];         /* towards −q */
    return {Ep:Ep,Em:Em,net:[Ep[0]+Em[0],Ep[1]+Em[1],0],cosTheta:a/d};
  },
  dipoleEquatorialFormula:function(p,a,r){ return this.k*p/Math.pow(r*r+a*a,1.5); },
  /* page 5: dipole in a uniform field E along +x, p in the x-y plane at angle th */
  coupleArm:function(a,th){ return 2*a*Math.sin(th); },
  torqueVec:function(p,E,th){ var px=p*Math.cos(th), py=p*Math.sin(th); return [0,0,-py*E]; },   /* p × E with E = (E,0,0) */
  torque:function(p,E,th){ return p*E*Math.sin(th); },
  energy:function(p,E,th){ return -p*E*Math.cos(th); },
  /* page 6: parallel-plate capacitor */
  capacitance:function(A,d,K){ return (K||1)*this.eps0*A/d; },
  plateField:function(Q,A){ return Q/(this.eps0*A); }
};
