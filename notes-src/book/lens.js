 /* ============ Lens: hold a word, slide the finger over the text, and a shutter explains it ============
    Gemini explains the selection through the app's own server route (/api/lens). The server sends Gemini a
    concept pack built from this chapter only (its rule data, <script id="rules">, from notes-src/book/rules.mjs):
    the matching paragraphs, the section's key formulas and the chapter's own common-doubt notes, with pages.
    The student can ask follow-ups, edit a question they sent, and stop an answer. A tap outside closes it. */
 function richHTML(t){var out='',parts=t.split(/(\$[^$]+\$)/g);parts.forEach(function(p){if(p.length>2&&p[0]==='$'&&p[p.length-1]==='$'){var tex=p.slice(1,-1);try{out+=window.katex?katex.renderToString(tex,{throwOnError:false}):esc(tex)}catch(e){out+=esc(tex)}}else out+=esc(p)});return out}
 /* AI answers: a little Markdown (paragraphs, numbered or dashed lists, **bold**) plus $maths$; a leading
    filler sentence ("Sure!", "Arre friend, ...") is dropped. */
 function mdHTML(t){t=t.replace(/^\s*(sure|okay|ok|of course|great question|arre|hey|hi|hello|dekho)\b[^.!?\n]*[.!?]\s*/i,'');
  var out='',list=null;t.split(/\n/).forEach(function(line){var m=line.match(/^\s*(\d+[.)]|[-*•])\s+(.*)$/),txt=m?m[2]:line.trim();
   var html=richHTML(txt).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<i>$2</i>');
   if(m){var tag=/\d/.test(m[1])?'ol':'ul';if(list!==tag){if(list)out+='</'+list+'>';out+='<'+tag+'>';list=tag}out+='<li>'+html+'</li>'}
   else{if(list){out+='</'+list+'>';list=null}if(txt)out+='<p>'+html+'</p>'}});if(list)out+='</'+list+'>';return out}
 function esc(s){return s.replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}

 /* Shutter UI */
 var lens=document.createElement('div');lens.id='lens';lens.setAttribute('role','dialog');lens.setAttribute('aria-label','Explain');lens.hidden=true;stack.appendChild(lens);
 var ctx=null,BOOK=(location.pathname.split('/').pop()||'').replace(/\.html$/,''),AUTO='Explain the selected text simply, in this chapter\'s context.';
 var SEND='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
     STOPI='<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
     EDITI='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/></svg>';
 function openLens(sel,blockId,eq){
  var now=Date.now();
  if(!lens.hidden&&ctx&&ctx.sel===sel&&now-ctx.t<1500)return; // one gesture opens the Lens once, however many events it fires
  hidePill();
  if(ctx&&ctx.abort)ctx.abort.abort();
  ctx={sel:sel,blockId:blockId,turns:[],abort:null,t:now};
  lens.innerHTML='<button type="button" class="lh" aria-label="Make the panel bigger or smaller"></button><div class="lqr"><p class="lq">“'+esc(sel.length>140?sel.slice(0,140)+'…':sel)+'”</p>'+(framed()?'<button type="button" class="ladd" aria-label="Add to notes">'+PLUS+'</button>':'')+'</div><p class="lsave" hidden></p>'+
   '<div class="lthread" aria-live="polite"></div>'+
   '<form class="lask"><input type="text" maxlength="500" enterkeyhint="send" placeholder="Ask a doubt about this…" aria-label="Ask a doubt about this"><button type="submit" class="lsend" aria-label="Ask">'+SEND+'</button></form>';
  lens.classList.remove('big');lens.hidden=false;lens.scrollTop=0;requestAnimationFrame(function(){lens.classList.add('up')});
  lens.querySelector('.lh').onclick=function(){lens.classList.toggle('big')};
  var form=lens.querySelector('.lask'),inp=form.querySelector('input');
  inp.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Escape')closeLens()});
  form.onsubmit=function(e){e.preventDefault();if(ctx.abort){ctx.abort.abort();return}var q=inp.value.trim();if(!q)return;inp.value='';ask(q,false)};
  var sv=lens.querySelector('.lsave');
  var pay=savePayload(blockId,sel),nid=noteOut('lens',pay.t,pay.f);if(nid)PEND[nid]=function(d){if(!d.ok||ctx.sel!==sel)return;sv.textContent=d.dup?'Already in your notes':'Saved to your notes as a doubt';sv.hidden=false};
  var ad=lens.querySelector('.ladd');if(ad)ad.onclick=function(){var id=noteOut('add',pay.t,pay.f);if(!id)return;ad.disabled=true;sv.hidden=false;sv.textContent='Adding…';
   var wait=setTimeout(function(){delete PEND[id];ad.disabled=false;sv.textContent='Could not save. Try again'},20000);
   PEND[id]=function(d){clearTimeout(wait);ad.disabled=false;if(d.ok){ad.innerHTML=TICK;sv.textContent=d.dup?'Already in your notes':'Added to your notes'}else sv.textContent='Could not save. Try again'}};
  ask(AUTO,true)}
 function token(){try{var a=JSON.parse(localStorage.getItem('studytwin.auth')||'null');return a&&(a.access_token||(a.currentSession&&a.currentSession.access_token))||''}catch(e){return''}}
 function setBusy(on){var b=lens.querySelector('.lsend');if(!b)return;b.innerHTML=on?STOPI:SEND;b.setAttribute('aria-label',on?'Stop':'Ask');b.classList.toggle('stop',on)}
 /* One turn = the student's question (none for the automatic explanation) and Gemini's answer. Editing a question
    removes it and everything after it, then asks the edited question. */
 function ask(q,auto){
  var th=lens.querySelector('.lthread');if(!th||!ctx)return;if(ctx.abort)ctx.abort.abort();
  var turn={q:q,auto:auto,a:'',el:document.createElement('div')};turn.el.className='lturn';ctx.turns.push(turn);th.appendChild(turn.el);
  if(!auto){lens.classList.add('big');var me=document.createElement('div');me.className='lme';me.innerHTML='<span></span><button type="button" class="led" aria-label="Edit this question">'+EDITI+'</button>';me.firstChild.textContent=q;turn.el.appendChild(me);
   me.querySelector('.led').onclick=function(){edit(turn)}}
  var box=document.createElement('div');box.className='lai';box.innerHTML='<p class="lk">AI explanation</p><div class="lt"><span class="ldots" aria-label="Thinking"><i></i><i></i><i></i></span></div>';turn.el.appendChild(box);
  var out=box.querySelector('.lt'),full='',ERR='\u0000ERR:',END='\u0000END',ab=new AbortController();ctx.abort=ab;setBusy(true);lens.scrollTop=lens.scrollHeight;
  function shown(){var t=full.replace(/^​/,''),i=t.indexOf('\u0000');return i<0?t:t.slice(0,i)}
  var history=ctx.turns.slice(0,-1).filter(function(t){return t.a}).map(function(t){return{q:t.auto?'Explain the selection':t.q,a:t.a}});
  var payload={book:BOOK,blockId:ctx.blockId,selection:ctx.sel,question:q,history:history};
  function post(extra){return fetch('/api/lens',{method:'POST',signal:ab.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},body:JSON.stringify(Object.assign({},payload,extra||{}))})}
  function apiError(r){return r.json().catch(function(){return{}}).then(function(j){var e=new Error((j.error&&j.error.message)||('The server answered HTTP '+r.status+'. Is npm run dev running with the latest code?'));e.api=true;throw e})}
  function finish(text,pages){turn.a=text;out.innerHTML=mdHTML(text||'No answer.');
   if(pages&&pages.length){var f=document.createElement('p');f.className='lsrc';f.textContent='From this chapter · page'+(pages.length>1?'s ':' ')+pages.join(', ');box.appendChild(f)}
   lens.scrollTop=lens.scrollHeight}
  var pagesHdr=[];
  post().then(function(r){
   if(!r.ok)return apiError(r);
   pagesHdr=(r.headers.get('X-Lens-Pages')||'').split(',').filter(Boolean);var rd=r.body.getReader(),dec=new TextDecoder();
   return(function read(){return rd.read().then(function(x){
     if(!x.done)full+=dec.decode(x.value,{stream:true});
     var ei=full.indexOf(ERR);if(ei>=0){rd.cancel().catch(function(){});var e={};try{e=JSON.parse(full.slice(ei+ERR.length))}catch(_){}var er=new Error(e.message||'The AI could not answer right now.');er.api=true;throw er}
     if(full.indexOf(END)>=0||x.done){rd.cancel().catch(function(){});finish(shown(),pagesHdr);return}
     var t=shown();if(t)out.innerHTML=mdHTML(t);lens.scrollTop=lens.scrollHeight;return read()})})()})
  .catch(function(err){
   if(err&&err.name==='AbortError'){var t=shown();turn.a=t;out.innerHTML=(t?mdHTML(t):'')+'<p class="lstop">Stopped.</p>';return}
   if(err&&err.api){out.innerHTML='<span class="lerr">'+esc(err.message)+'</span>';return}
   // The connection broke (a proxy cut the stream). Keep what arrived; with nothing yet, ask once more in one piece.
   var got=shown().trim();
   if(got){finish(got,pagesHdr);var n=document.createElement('p');n.className='lstop';n.textContent='The connection dropped, so the answer may be cut short. Ask again for the rest.';box.appendChild(n);return}
   return post({full:true}).then(function(r){if(!r.ok)return apiError(r);return r.json()}).then(function(j){finish(String(j.text||'').replace(/\u0000[\s\S]*$/,''),(j.pages||[]).map(String))})
    .catch(function(e2){if(e2&&e2.name==='AbortError'){out.innerHTML='<p class="lstop">Stopped.</p>';return}
     out.innerHTML='<span class="lerr">'+esc(e2&&e2.api?e2.message:'Could not reach the Study Twin server. Check your internet and try again.')+'</span>'})})
  .then(function(){if(ctx&&ctx.abort===ab){ctx.abort=null;setBusy(false)}})}
 function edit(turn){if(!ctx)return;var i=ctx.turns.indexOf(turn);if(i<0)return;if(ctx.abort)ctx.abort.abort();
  ctx.turns.splice(i).forEach(function(t){t.el.remove()});var inp=lens.querySelector('.lask input');inp.value=turn.q;inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length)}
 function closeLens(){if(lens.hidden)return;if(ctx&&ctx.abort)ctx.abort.abort();lens.classList.remove('up');setTimeout(function(){lens.hidden=true},180);try{window.getSelection().removeAllRanges()}catch(e){}unpaint()}
 lens.addEventListener('pointerdown',function(e){e.stopPropagation()});lens.addEventListener('pointerup',function(e){e.stopPropagation()});
 document.addEventListener('keydown',function(e){if(e.key==='Escape')closeLens()});

 /* Notes: the book asks the app that frames it to save a note (the app owns sign-in and the notes API) and hears back. */
 var NID=0,PEND={};
 function framed(){return window.parent!==window}
 function bookTitle(){return document.title.replace(/\s*[\u2014-]\s*Class.*$/,'')}
 function noteOut(kind,text,formula){if(!framed())return 0;var id=++NID;try{window.parent.postMessage({source:'studytwin-notes',book:BOOK,notes:[{id:id,kind:kind,page:cur+1,text:String(text).slice(0,600),title:bookTitle(),formula:!!formula}]},location.origin)}catch(e){return 0}return id}
 /* What is kept for a selection: the words, or for a formula block its TeX (not the words "this formula"). */
 function savePayload(blockId,sel){var b=document.querySelector('[data-r="'+blockId+'"]');if(b&&b.classList.contains('eq')&&b.getAttribute('data-tex'))return{t:b.getAttribute('data-tex'),f:true};return{t:sel,f:false}}
 window.addEventListener('message',function(e){if(e.origin!==location.origin||e.source!==window.parent)return;var d=e.data;if(!d||d.source!=='studytwin-app'||d.type!=='note-result')return;var f=PEND[d.id];if(f){delete PEND[d.id];f(d)}});
 /* The small + tooltip: shown over selected text. + adds it to the notes; holding it (or the hint) opens the Lens. */
 var PLUS='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
     TICK='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
 var pill=document.createElement('div');pill.id='lplus';pill.hidden=true;pill.setAttribute('role','toolbar');pill.setAttribute('aria-label','Selected text');
 pill.innerHTML='<button type="button" class="pa" aria-label="Add to notes">'+PLUS+'</button><button type="button" class="ph" aria-label="Explain this selection. Hold to open.">Hold to explain</button>';stack.appendChild(pill);
 var pillSel=null,pillT=null,pillOff=null;
 function hidePill(){clearTimeout(pillT);clearTimeout(pillOff);pill.hidden=true;pill.classList.remove('up','done','bad');pillSel=null}
 function showPill(rect,text,eq){if(!lens.hidden||!rect||!text)return;hidePill();pillSel={t:text,eq:eq};
  var a=pill.querySelector('.pa'),h=pill.querySelector('.ph');a.hidden=!framed();a.innerHTML=PLUS;a.setAttribute('aria-label','Add to notes');h.textContent='Hold to explain';
  pill.hidden=false;var sr=stack.getBoundingClientRect(),w=pill.offsetWidth,ph=pill.offsetHeight,x=rect.left+rect.width/2-sr.left-w/2,y=rect.top-sr.top-ph-12,below=false;
  if(y<8){y=rect.bottom-sr.top+14;below=true}x=Math.max(8,Math.min(sr.width-w-8,x));
  pill.style.left=x+'px';pill.style.top=y+'px';pill.style.setProperty('--ax',Math.max(14,Math.min(w-14,rect.left+rect.width/2-sr.left-x))+'px');pill.classList.toggle('below',below);
  requestAnimationFrame(function(){pill.classList.add('up')});pillOff=setTimeout(hidePill,9000)}
 function pillSay(a,ok,msg){a.innerHTML=ok?TICK:PLUS;pill.classList.toggle('done',ok);pill.classList.toggle('bad',!ok);pill.querySelector('.ph').textContent=msg;a.setAttribute('aria-label',msg);clearTimeout(pillOff);pillOff=setTimeout(hidePill,ok?1600:2600)}
 pill.addEventListener('pointerdown',function(e){e.stopPropagation();e.preventDefault()});pill.addEventListener('mousedown',function(e){e.preventDefault()});
 pill.addEventListener('contextmenu',function(e){e.preventDefault()});
 pill.querySelector('.pa').addEventListener('click',function(){var a=this;if(!pillSel||a.disabled)return;var pay=savePayload(pillSel.blk,pillSel.t),id=noteOut('add',pay.t,pay.f);if(!id)return pillSay(a,false,'Open this in the app to save notes');
  a.disabled=true;clearTimeout(pillOff);pill.querySelector('.ph').textContent='Adding…';
  var wait=setTimeout(function(){delete PEND[id];a.disabled=false;pillSay(a,false,'Could not save. Try again')},20000);
  PEND[id]=function(d){clearTimeout(wait);a.disabled=false;pillSay(a,!!d.ok,d.ok?(d.dup?'Already in your notes':'Added to notes'):'Could not save. Try again')}});
 (function(){var h=pill.querySelector('.ph'),go=function(){if(pillSel)openLens(pillSel.t,pillSel.blk||0,pillSel.eq)};
  h.addEventListener('pointerdown',function(){clearTimeout(pillT);pillT=setTimeout(go,420)});['pointerup','pointercancel','pointerleave'].forEach(function(n){h.addEventListener(n,function(){clearTimeout(pillT)})});h.addEventListener('click',go)})();
 document.addEventListener('keydown',function(e){if(e.key==='Escape')hidePill()});
 stack.addEventListener('scroll',function(){if(!pill.hidden)hidePill()},true);
 window.addEventListener('hashchange',hidePill);

 /* Selection: hold ~0.4 s on a word, then slide. Page turning and scrolling pause while selecting.
    On a touch screen the app's own selection is the only one: the browser's long-press selection and menu are held
    off (nosel) and the selected words are painted with the page highlight, so one hold is one selection. */
 var lastType='',lastTouchAt=0,nosel=null;
 function touchOn(){clearTimeout(nosel);stack.classList.add('nosel')}
 function touchOff(){clearTimeout(nosel);nosel=setTimeout(function(){stack.classList.remove('nosel')},350)}
 function paint(r){try{if(window.CSS&&CSS.highlights&&window.Highlight){CSS.highlights.set('lens-sel',new Highlight(r));return}}catch(e){}var s=window.getSelection();s.removeAllRanges();s.addRange(r)}
 function unpaint(){try{if(window.CSS&&CSS.highlights)CSS.highlights.delete('lens-sel')}catch(e){}}
 function caret(x,y){if(document.caretRangeFromPoint)return document.caretRangeFromPoint(x,y);var p=document.caretPositionFromPoint&&document.caretPositionFromPoint(x,y);if(!p)return null;var r=document.createRange();r.setStart(p.offsetNode,p.offset);return r}
 function wordAt(r){if(!r||r.startContainer.nodeType!==3)return r;var t=r.startContainer.data,i=r.startOffset,a=i,z=i;while(a>0&&/\w/.test(t[a-1]))a--;while(z<t.length&&/\w/.test(t[z]))z++;var w=document.createRange();w.setStart(r.startContainer,a);w.setEnd(r.startContainer,z);return w}
 function selText(rng){var f=rng.cloneContents();f.querySelectorAll&&f.querySelectorAll('[data-tex]').forEach(function(n){n.replaceWith('$'+n.getAttribute('data-tex')+'$')});f.querySelectorAll&&f.querySelectorAll('.katex-mathml').forEach(function(n){n.remove()});var d=document.createElement('div');d.appendChild(f);return d.textContent.replace(/\s+/g,' ').trim()}
 function onGlyph(x,y){var r=caret(x,y);if(!r||r.startContainer.nodeType!==3||!r.startContainer.parentElement||!r.startContainer.parentElement.closest('[data-r]'))return false;var t=r.startContainer,o=r.startOffset,k,rg=document.createRange();
  for(k=Math.max(0,o-1);k<=Math.min(t.data.length-1,o);k++){rg.setStart(t,k);rg.setEnd(t,k+1);var rs=rg.getClientRects();for(var i=0;i<rs.length;i++){var q=rs[i];if(x>=q.left-1&&x<=q.right+1&&y>=q.top-1&&y<=q.bottom+1)return true}}return false}
 var hold=null,selecting=null;
 stack.addEventListener('pointerdown',function(e){
  lastType=e.pointerType||'mouse';if(lastType==='touch'){lastTouchAt=Date.now();touchOn()}
  var closing=false;
  if(!pill.contains(e.target)){closing=!pill.hidden;hidePill()}
  if(!lens.hidden&&!lens.contains(e.target)){closeLens();closing=true}
  if(closing&&e.target.closest&&e.target.closest('.page')){e.stopPropagation();return} // closing the Lens or tooltip must not also turn the page
  if(fl||e.button>0||!e.target.closest||!e.target.closest('.page')||e.target.closest('.cv,.fig,input,select,button,label,#menu,#mb'))return;
  if(lastType==='mouse'&&onGlyph(e.clientX,e.clientY))e.stopPropagation(); // pressing on a word is a selection (also at the page edges), never a page turn
  var x=e.clientX,y=e.clientY,el=e.target;clearTimeout(hold&&hold.t);
  hold={x:x,y:y,t:setTimeout(function(){var r=wordAt(caret(x,y));var blk=el.closest('[data-r]');if(!r||!blk)return;
   var tch=lastType==='touch';selecting={a:r,blk:blk,id:e.pointerId,touch:tch,cur:r};if(tch)paint(r);else{var s=window.getSelection();s.removeAllRanges();s.addRange(r)}if(navigator.vibrate)try{navigator.vibrate(8)}catch(_){}},420)}},true);
 function extendTo(x,y){var r=wordAt(caret(x,y));if(!r||!selecting)return;var a=selecting.a,s=window.getSelection(),rng=document.createRange();
  if(a.compareBoundaryPoints(Range.START_TO_START,r)<=0){rng.setStart(a.startContainer,a.startOffset);rng.setEnd(r.endContainer,r.endOffset)}else{rng.setStart(r.startContainer,r.startOffset);rng.setEnd(a.endContainer,a.endOffset)}
  if(selecting.touch){selecting.cur=rng;paint(rng)}else{s.removeAllRanges();s.addRange(rng)}}
 stack.addEventListener('pointermove',function(e){
  if(hold&&!selecting&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>8){clearTimeout(hold.t);hold=null}
  if(!selecting)return;e.stopPropagation();e.preventDefault();extendTo(e.clientX,e.clientY)},true);
 function endSelect(e){if(hold){clearTimeout(hold.t);hold=null}if(!selecting){if(lastType==='touch')touchOff();return}var S=selecting;selecting=null;if(e){e.stopPropagation();e.preventDefault()}
  if(S.touch)touchOff();var s=window.getSelection(),rg=S.touch?S.cur:(s.rangeCount?s.getRangeAt(0):null);if(!rg)return;var eq=S.blk.classList.contains('eq'),t=eq?'this formula':selText(rg).slice(0,600);if(t)openLens(t,+S.blk.dataset.r,eq)}
 stack.addEventListener('pointerup',endSelect,true);// When the browser starts a scroll it cancels the pointer; touch events keep coming, so selection follows them.
 stack.addEventListener('pointercancel',function(){if(!selecting&&hold){clearTimeout(hold.t);hold=null}if(!selecting&&lastType==='touch')touchOff()},true);
 stack.addEventListener('touchend',function(e){if(selecting)endSelect(e)},true);
 stack.addEventListener('dragstart',function(e){if(e.target.closest&&e.target.closest('.page'))e.preventDefault()},true);
 document.addEventListener('mouseup',function(){if(selecting)endSelect(null)},true);
 stack.addEventListener('touchmove',function(e){if(!selecting){if(hold&&e.touches[0]&&Math.hypot(e.touches[0].clientX-hold.x,e.touches[0].clientY-hold.y)>8){clearTimeout(hold.t);hold=null}return}e.preventDefault();var t=e.touches[0];if(t)extendTo(t.clientX,t.clientY)},{passive:false,capture:true});
  /* Mouse: right-click on a word (or on selected text) opens the Lens; so does letting go after selecting text. */
 function selectionIn(){var s=window.getSelection();if(!s||s.isCollapsed||!s.rangeCount)return null;var r=s.getRangeAt(0),n=r.commonAncestorContainer,el=n.nodeType===1?n:n.parentElement;
  var blk=el&&el.closest&&(el.closest('[data-r]')||(r.startContainer.parentElement&&r.startContainer.parentElement.closest('[data-r]')));if(!blk||!el.closest('.page'))return null;
  var t=blk.classList.contains('eq')?'this formula':selText(r).slice(0,600);return t?{t:t,blk:blk}:null}
 stack.addEventListener('contextmenu',function(e){if(!e.target.closest||!e.target.closest('.page')||e.target.closest('.cv,.fig,#menu,#lens'))return;e.preventDefault();
  if(lastType==='touch'||selecting||hold||Date.now()-lastTouchAt<1200)return; // a finger's long-press is the app's hold gesture; the browser's menu event must not open a second Lens
  var cur=selectionIn();if(cur){openLens(cur.t,+cur.blk.dataset.r,cur.blk.classList.contains('eq'));return}
  var blk=e.target.closest('[data-r]');if(!blk)return;if(blk.classList.contains('eq')){openLens('this formula',+blk.dataset.r,true);return}
  var r=wordAt(caret(e.clientX,e.clientY));if(!r)return;var s=window.getSelection();s.removeAllRanges();s.addRange(r);var t=selText(r);if(t)openLens(t,+blk.dataset.r,false)});
 document.addEventListener('mouseup',function(e){if(e.button!==0||selecting||!lens.hidden||lastType==='touch'||Date.now()-lastTouchAt<1200||(e.target.closest&&e.target.closest('#lens,#lplus,#menu,#mb,.cv,.fig')))return;
  setTimeout(function(){var c=selectionIn();if(c&&c.t.length>1&&lens.hidden){var r=window.getSelection().getRangeAt(0),eq=c.blk.classList.contains('eq');showPill(r.getBoundingClientRect(),c.t,eq);if(pillSel)pillSel.blk=+c.blk.dataset.r}},10)});
 /* A double-click (mouse) on a word or formula opens it too. */
 stack.addEventListener('dblclick',function(e){if(e.target.closest('.cv,.fig,#menu,#lens'))return;var blk=e.target.closest('[data-r]');if(!blk)return;var eq=blk.classList.contains('eq');
  var t=eq?'':String(window.getSelection()).trim();if(eq||t)openLens(eq?'this formula':t.slice(0,600),+blk.dataset.r,eq)});
