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
