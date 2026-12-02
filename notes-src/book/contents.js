 /* ============ Contents: the page list, drawn in the book's own look inside the ⋮ menu ============
    The template's Contents control is a hidden <select> over a label, so the browser draws its own grey list.
    The select stays (it keeps the template's page sync and is the no-script fallback), but taps on the row
    open this list instead. Picking a page turns to it and closes the menu. */
 var tocRow=bar.querySelector('.ic'),toc=document.createElement('div');
 toc.id='toc';toc.setAttribute('role','listbox');toc.setAttribute('aria-label','Contents');toc.hidden=true;bar.insertBefore(toc,tocRow.nextSibling);
 tocRow.tabIndex=0;tocRow.setAttribute('role','button');tocRow.setAttribute('aria-haspopup','listbox');tocRow.setAttribute('aria-expanded','false');sel.tabIndex=-1;
 function tocBuild(){toc.innerHTML='';pages.forEach(function(p,i){var b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',i===cur);
  b.innerHTML='<span class="tn"></span><span class="tt"></span>';b.firstChild.textContent=i+1;b.lastChild.textContent=p.querySelector('h1').textContent;
  b.onclick=function(){tocOpen(false);openMenu(false);go(i)};toc.appendChild(b)})}
 function tocOpen(on){if(on)tocBuild();toc.hidden=!on;tocRow.setAttribute('aria-expanded',on);if(on){var c=toc.querySelector('[aria-selected="true"]');if(c){toc.scrollTop=Math.max(0,c.offsetTop-toc.offsetTop-toc.clientHeight/2+c.offsetHeight/2)}}}
 tocRow.addEventListener('click',function(e){e.preventDefault();tocOpen(toc.hidden)});
 tocRow.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '||e.key==='ArrowDown'){e.preventDefault();tocOpen(true);var c=toc.querySelector('[aria-selected="true"]');if(c)c.focus()}});
 toc.addEventListener('keydown',function(e){var o=[].slice.call(toc.children),i=o.indexOf(document.activeElement);
  if(e.key==='ArrowDown'&&i<o.length-1){e.preventDefault();o[i+1].focus()}else if(e.key==='ArrowUp'&&i>0){e.preventDefault();o[i-1].focus()}
  else if(e.key==='Escape'){e.stopPropagation();tocOpen(false);tocRow.focus()}});
 mb.addEventListener('click',function(){tocOpen(false)});

/* Metal sliders: --p is how far the knob is (0–100 %), so the blue fill stops at the knob. Kept in step when a
   student drags, when a script sets .value, and when a slider is added or its min/max change. */
(function(){
 function fill(i){var a=i.min===''?0:+i.min,b=i.max===''?100:+i.max,v=+i.value;i.style.setProperty('--p',(b>a?Math.max(0,Math.min(1,(v-a)/(b-a)))*100:0)+'%')}
 var d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
 if(d&&d.set)Object.defineProperty(HTMLInputElement.prototype,'value',{configurable:true,enumerable:d.enumerable,get:function(){return d.get.call(this)},set:function(v){d.set.call(this,v);if(this.type==='range')fill(this)}});
 document.addEventListener('input',function(e){if(e.target&&e.target.type==='range')fill(e.target)},true);
 function scan(n){if(n.nodeType!==1)return;if(n.matches('input[type=range]'))fill(n);else n.querySelectorAll('input[type=range]').forEach(fill)}
 scan(document.documentElement);
 new MutationObserver(function(ms){ms.forEach(function(m){if(m.type==='attributes'){if(m.target.type==='range')fill(m.target)}else m.addedNodes.forEach(scan)})}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['min','max','value']});
})();
