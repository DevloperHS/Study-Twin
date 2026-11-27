/* Resultant of two forces — the formulas (pure functions; checked by notes-src/check.mjs) */
var NW={
  /* F1 along +x, F2 at angle th (radians) from F1, in the table plane (x, −z) */
  vectors:function(F1,F2,th){ return {A:[F1,0],B:[F2*Math.cos(th),-F2*Math.sin(th)]}; },
  resultant:function(F1,F2,th){ return Math.sqrt(F1*F1+F2*F2+2*F1*F2*Math.cos(th)); },            /* Eq. (1) */
  direction:function(F1,F2,th){ return Math.atan2(F2*Math.sin(th),F1+F2*Math.cos(th)); }       /* Eq. (2): tan φ = F2 sin θ / (F1 + F2 cos θ) */
};
