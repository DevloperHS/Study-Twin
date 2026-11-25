/* Magnetism and Matter — the formulas behind every figure (pure functions, no drawing; checked by notes-src/check.mjs) */
var MAG={
  mu0:4e-7*Math.PI,
  /* exact axial field of a finite solenoid (Fig. 5.3a), SI units */
  solenoidAxial:function(x,N,I,l,a){ var h=l/2; return this.mu0*N*I/(2*l)*((x+h)/Math.hypot(x+h,a)-(x-h)/Math.hypot(x-h,a)); },
  /* Eq. (5.1)/(5.5) and (5.4) */
  dipoleAxial:function(m,r){ return 1e-7*2*m/(r*r*r); },
  dipoleEquatorial:function(m,r){ return 1e-7*m/(r*r*r); },
  /* general dipole field, m along +x, P at angle alpha from the axis in the table plane (x, -z):
     direction (unnormalised) = 3(m·r̂)r̂ − m, returned as [Bx, Bz]; magnitude = μ0 m √(1+3cos²α) / 4πr³ */
  dipoleDir:function(alpha){ var c=Math.cos(alpha), s=Math.sin(alpha); return [3*c*c-1,-3*c*s]; },
  dipoleMag:function(m,r,alpha){ var c=Math.cos(alpha); return 1e-7*m/(r*r*r)*Math.sqrt(1+3*c*c); },
  /* Eqs. (5.2), (5.3): m = (cos θ, 0, −sin θ), B along +x; τ = m × B has only a y part, −mB sin θ */
  torque:function(m,B,th){ return m*B*Math.sin(th); },
  torqueY:function(m,B,th){ var mx=Math.cos(th), mz=-Math.sin(th); return mz*B*m; },
  energy:function(m,B,th){ return -m*B*Math.cos(th); },
  /* Example 5.2: field of P (moment along −z, unit size) at q (x,z), scaled so that |B| on the equator at distance rc is 1 */
  fieldOfP:function(x,z,rc){ var d=Math.hypot(x,z), rx=x/d, rz=z/d, mdotr=-rz, k=Math.pow(rc/d,3); return [k*(3*mdotr*rx),k*(3*mdotr*rz+1)]; },
  verdict:function(q,m,rc){ var B=this.fieldOfP(q[0],q[1],rc), tau=Math.abs(m[1]*B[0]-m[0]*B[1]), U=-(m[0]*B[0]+m[1]*B[1]);
    return {tau:tau,U:U,v:tau>1e-6?'x':(U<0?'s':'u')}; },
  /* Eqs. (5.8)–(5.15) for a core of relative permeability mur in a solenoid (n turns/m, current I) */
  core:function(n,I,mur){ var H=n*I, M=(mur-1)*H; return {H:H,M:M,B:this.mu0*mur*H,IM:(mur-1)*I}; },
  /* exact field inside a sphere of permeability mur in a uniform field (Fig. 5.7) */
  sphereInside:function(mur){ return 3*mur/(mur+2); }
};
