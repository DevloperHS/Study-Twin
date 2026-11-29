 /* ============ Lens: hold a word, slide the finger over the text, and a shutter explains it ============
    Answers come only from this chapter's rule data (<script id="rules">, built from its own pages by
    notes-src/book/rules.mjs): the term's definition sentence in the book, the formula with its number and the
    text that introduces it, the book's own notes on common doubts, and where it is in the chapter.
    Nothing is invented and nothing is sent anywhere. A tap outside the shutter closes it. */
 var RULES=null;try{RULES=JSON.parse(document.getElementById('rules').textContent)}catch(e){}
 var STOP={the:1,a:1,an:1,of:1,to:1,and:1,or:1,is:1,are:1,in:1,on:1,at:1,by:1,for:1,from:1,with:1,it:1,its:1,this:1,that:1,as:1,be:1,so:1,we:1,its:1};
 function norm(s){return(s||'').toLowerCase().replace(/\$[^$]*\$/g,' ').replace(/[^a-z0-9' -]+/g,' ').replace(/\s+/g,' ').trim()}
 function words(s){return norm(s).split(' ').filter(function(w){return w.length>2&&!STOP[w]})}
 function sentences(t){return t.split(/(?<=[.!?])\s+(?=[A-Z($])/)}
 function richHTML(t){var out='',parts=t.split(/(\$[^$]+\$)/g);parts.forEach(function(p){if(p.length>2&&p[0]==='$'&&p[p.length-1]==='$'){var tex=p.slice(1,-1);try{out+=window.katex?katex.renderToString(tex,{throwOnError:false}):esc(tex)}catch(e){out+=esc(tex)}}else out+=esc(p)});return out}
 /* AI answers: a little Markdown (paragraphs, numbered or dashed lists, **bold**) plus $maths$; a leading
    filler sentence ("Sure!", "Arre friend, ...") is dropped. */
 function mdHTML(t){t=t.replace(/^\s*(sure|okay|ok|of course|great question|arre|hey|hi|hello|dekho)\b[^.!?\n]*[.!?]\s*/i,'');
  var out='',list=null;t.split(/\n/).forEach(function(line){var m=line.match(/^\s*(\d+[.)]|[-*•])\s+(.*)$/),txt=m?m[2]:line.trim();
   var html=richHTML(txt).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<i>$2</i>');
   if(m){var tag=/\d/.test(m[1])?'ol':'ul';if(list!==tag){if(list)out+='</'+list+'>';out+='<'+tag+'>';list=tag}out+='<li>'+html+'</li>'}
   else{if(list){out+='</'+list+'>';list=null}if(txt)out+='<p>'+html+'</p>'}});if(list)out+='</'+list+'>';return out}
 function esc(s){return s.replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}

 /* The rule engine: selection + the block it is in -> answer cards. */
 function answer(sel,blockId,inFormula){
  var R=RULES,cards=[],b=R&&R.blocks[blockId];if(!R)return cards;
  var sw=words(sel),ns=norm(sel),own=R.doubts.filter(function(d){return d.b===blockId})[0];
  if(own){cards.push({h:'Common doubt: '+own.q,t:b.t.replace(/^[^.:?]{1,40}[.:?]\s*/,''),page:b.p,go:own.b});sw=sw.filter(function(w){return norm(own.q).indexOf(w)<0})}
  if(inFormula){var f=R.formulas.filter(function(x){return x.b===blockId})[0];
   if(f){var intro=R.blocks[f.intro];cards.push({h:'Formula'+(f.no?' ('+f.no+')':''),tex:f.tex,t:intro&&intro.t?lastSentence(intro.t):'',page:R.blocks[f.b].p})}}
  // Terms: phrase match first, then word overlap.
  var scored=R.terms.map(function(t){var nt=norm(t.n),s=0;if(!nt)return[t,0];
   if(ns===nt)s=100;else if((' '+ns+' ').indexOf(' '+nt+' ')>=0)s=60+nt.length;else if(nt.indexOf(ns)>=0&&ns.length>=4)s=40+ns.length;
   else{var tw=words(t.n),hit=tw.filter(function(w){return sw.indexOf(w)>=0}).length;if(hit)s=hit/tw.length*30}
   return[t,s]}).filter(function(x){return x[1]>=15}).sort(function(a,b){return b[1]-a[1]}).slice(0,2);
  scored.forEach(function(x){var t=x[0],bi=t.d[0],bb=R.blocks[bi];var sent=bestSentence(bb.t,t.n);
   cards.push({h:cap(t.n)+' — in this chapter',t:sent,page:bb.p,sec:bb.s,go:bi})});
  // The book's own notes on common doubts that mention the selection.
  R.doubts.forEach(function(d){if(cards.length>=4||!sw.length)return;var bt=R.blocks[d.b].t,nb=norm(bt),hit=sw.filter(function(w){return nb.indexOf(w)>=0}).length;
   if(sw.length&&hit/sw.length>=.5&&cards.every(function(c){return c.go!==d.b}))cards.push({h:'Common doubt: '+d.q,t:bt.replace(/^[^.:?]{1,40}[.:?]\s*/,''),page:R.blocks[d.b].p,go:d.b})});
  // Always: the sentence you selected, in its place in the chapter.
  if(b&&b.t&&!inFormula){var s=bestSentence(b.t,sel);if(cards.every(function(c){return c.t!==s}))cards.push({h:'From this page'+(b.s?' · '+b.s:''),t:s,page:b.p})}
  return cards}
 function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
 function lastSentence(t){var s=sentences(t);return s[s.length-1]}
 function bestSentence(t,q){var ss=sentences(t.replace(/^(Problem|Task|How to use|Step \d+)\s*:?\s*/,'')),qn=norm(q),qw=words(q),best=ss[0],bs=-1;
  ss.forEach(function(s){var n=norm(s),sc=(n.indexOf(qn)>=0?10:0)+qw.filter(function(w){return n.indexOf(w)>=0}).length+(/\b(is|are|means|called)\b/.test(s)?.5:0);if(sc>bs){bs=sc;best=s}});return best}

 /* Shutter UI */
 var lens=document.createElement('div');lens.id='lens';lens.setAttribute('role','dialog');lens.setAttribute('aria-label','Explain');lens.hidden=true;stack.appendChild(lens);
 var ctx=null,BOOK=(location.pathname.split('/').pop()||'').replace(/\.html$/,'');
 function cardsHTML(cards){var cur=window.__book?window.__book.cur()+1:0,h='';
  cards.forEach(function(c){h+='<div class="lc"><p class="lk">'+esc(c.h)+'</p>'+(c.tex?'<div class="lx">'+(window.katex?katex.renderToString(c.tex,{displayMode:true,throwOnError:false}):esc(c.tex))+'</div>':'')+(c.t?'<p class="lt">'+richHTML(c.t)+'</p>':'')+
   (c.page&&c.page!==cur?'<button type="button" class="lg" data-p="'+c.page+'">Read it on page '+c.page+' →</button>':'')+'</div>'});return h}
 function wirePages(root){root.querySelectorAll('.lg').forEach(function(btn){btn.onclick=function(){var p=+btn.dataset.p;closeLens();if(window.__book)window.__book.go(p-1)}})}
 /* The Lens opens with just the selection and Gemini's explanation of it; the chapter's own text goes to Gemini
    as context (server side). The book's lines (rule engine) are shown only as a backup when the AI cannot answer. */
 function openLens(sel,blockId,inFormula){
  ctx={sel:sel,blockId:blockId,history:[],backup:answer(sel,blockId,inFormula)};
  var h='<button type="button" class="lh" aria-label="Make the panel bigger or smaller"></button><p class="lq">“'+esc(sel.length>140?sel.slice(0,140)+'…':sel)+'”</p>'+
   '<div class="lthread" aria-live="polite"></div>'+
   '<form class="lask"><input type="text" maxlength="500" enterkeyhint="send" placeholder="Ask a doubt about this…" aria-label="Ask a doubt about this"><button type="submit" aria-label="Ask"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>';
  lens.innerHTML=h;lens.classList.remove('big');lens.hidden=false;lens.scrollTop=0;requestAnimationFrame(function(){lens.classList.add('up')});
  lens.querySelector('.lh').onclick=function(){lens.classList.toggle('big')};
  var form=lens.querySelector('.lask'),inp=form.querySelector('input');
  inp.addEventListener('keydown',function(e){e.stopPropagation();if(e.key==='Escape')closeLens()});
  form.onsubmit=function(e){e.preventDefault();var q=inp.value.trim();if(!q)return;inp.value='';askAI(q,false)};
  askAI('Explain the selected text simply, in this chapter\'s context.',true)}
 /* Live answer from Gemini through the app's own server route (/api/lens): the key never reaches the browser,
    and the server sends Gemini only this chapter's text. Labelled "AI explanation". */
 function token(){try{var a=JSON.parse(localStorage.getItem('studytwin.auth')||'null');return a&&(a.access_token||(a.currentSession&&a.currentSession.access_token))||''}catch(e){return''}}
 function askAI(q,auto){
  var th=lens.querySelector('.lthread');if(!th||!ctx)return;if(!auto){lens.classList.add('big');var me=document.createElement('p');me.className='lme';me.textContent=q;th.appendChild(me)}
  var box=document.createElement('div');box.className='lai';box.innerHTML='<p class="lk">AI explanation</p><div class="lt"><span class="ldots" aria-label="Thinking"><i></i><i></i><i></i></span></div>';th.appendChild(box);
  var out=box.querySelector('.lt'),full='';lens.scrollTop=lens.scrollHeight;
  fetch('/api/lens',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token()},
   body:JSON.stringify({book:BOOK,blockId:ctx.blockId,selection:ctx.sel,question:q,history:ctx.history})})
  .then(function(r){
   if(!r.ok)return r.json().catch(function(){return{}}).then(function(j){throw new Error((j.error&&j.error.message)||('The server answered HTTP '+r.status+'. Is npm run dev running with the latest code?'))});
   var pages=(r.headers.get('X-Lens-Pages')||'').split(',').filter(Boolean),rd=r.body.getReader(),dec=new TextDecoder();
   var ERR='\u0000ERR:';
   function shown(){var t=full.replace(/^\u200b/,''),i=t.indexOf(ERR);return i<0?t:t.slice(0,i)}
   return(function read(){return rd.read().then(function(x){if(x.done){var ei=full.indexOf(ERR);
     if(ei>=0){var e={};try{e=JSON.parse(full.slice(ei+ERR.length))}catch(_){}var pre=shown().trim();throw new Error((pre?'':'')+(e.message||'The AI could not answer right now.'))}
     out.innerHTML=mdHTML(shown()||'No answer.');
     if(pages.length){var f=document.createElement('p');f.className='lsrc';f.textContent='From this chapter · page'+(pages.length>1?'s ':' ')+pages.join(', ');box.appendChild(f)}
     ctx.history.push({q:auto?'Explain the selection':q,a:shown()});lens.scrollTop=lens.scrollHeight;return}
    full+=dec.decode(x.value,{stream:true});var t=shown();if(t)out.innerHTML=mdHTML(t);lens.scrollTop=lens.scrollHeight;return read()})})()})
  .catch(function(err){var m=err&&err.message||'';if(/failed to fetch|networkerror|load failed/i.test(m))m='Could not reach the Study Twin server. Check your internet.';out.innerHTML='<span class="lerr">'+esc(m||'The AI could not answer right now.')+'</span>';
   if(auto&&ctx.backup&&ctx.backup.length){var bk=document.createElement('div');bk.className='lbk';bk.innerHTML='<p class="lk">Meanwhile, from the book</p>'+cardsHTML(ctx.backup);box.after(bk);wirePages(bk)}})}
 function closeLens(){if(lens.hidden)return;lens.classList.remove('up');setTimeout(function(){lens.hidden=true},180);try{window.getSelection().removeAllRanges()}catch(e){}}
 lens.addEventListener('pointerdown',function(e){e.stopPropagation()});lens.addEventListener('pointerup',function(e){e.stopPropagation()});
 document.addEventListener('keydown',function(e){if(e.key==='Escape')closeLens()});

 /* Selection: hold ~0.4 s on a word, then slide. Page turning and scrolling pause while selecting. */
 function caret(x,y){if(document.caretRangeFromPoint)return document.caretRangeFromPoint(x,y);var p=document.caretPositionFromPoint&&document.caretPositionFromPoint(x,y);if(!p)return null;var r=document.createRange();r.setStart(p.offsetNode,p.offset);return r}
 function wordAt(r){if(!r||r.startContainer.nodeType!==3)return r;var t=r.startContainer.data,i=r.startOffset,a=i,z=i;while(a>0&&/\w/.test(t[a-1]))a--;while(z<t.length&&/\w/.test(t[z]))z++;var w=document.createRange();w.setStart(r.startContainer,a);w.setEnd(r.startContainer,z);return w}
 function selText(rng){var f=rng.cloneContents();f.querySelectorAll&&f.querySelectorAll('.katex-mathml').forEach(function(n){n.remove()});var d=document.createElement('div');d.appendChild(f);return d.textContent.replace(/\s+/g,' ').trim()}
 var hold=null,selecting=null;
 stack.addEventListener('pointerdown',function(e){
  if(!lens.hidden&&!lens.contains(e.target)){closeLens()}
  if(fl||e.button>0||!e.target.closest||!e.target.closest('.page')||e.target.closest('.cv,.fig,input,select,button,label,#menu,#mb'))return;
  var x=e.clientX,y=e.clientY,el=e.target;clearTimeout(hold&&hold.t);
  hold={x:x,y:y,t:setTimeout(function(){var r=wordAt(caret(x,y));var blk=el.closest('[data-r]');if(!r||!blk)return;
   selecting={a:r,blk:blk,id:e.pointerId};var s=window.getSelection();s.removeAllRanges();s.addRange(r);if(navigator.vibrate)try{navigator.vibrate(8)}catch(_){}},420)}},true);
 function extendTo(x,y){var r=wordAt(caret(x,y));if(!r||!selecting)return;var a=selecting.a,s=window.getSelection(),rng=document.createRange();
  if(a.compareBoundaryPoints(Range.START_TO_START,r)<=0){rng.setStart(a.startContainer,a.startOffset);rng.setEnd(r.endContainer,r.endOffset)}else{rng.setStart(r.startContainer,r.startOffset);rng.setEnd(a.endContainer,a.endOffset)}
  s.removeAllRanges();s.addRange(rng)}
 stack.addEventListener('pointermove',function(e){
  if(hold&&!selecting&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>8){clearTimeout(hold.t);hold=null}
  if(!selecting)return;e.stopPropagation();e.preventDefault();extendTo(e.clientX,e.clientY)},true);
 function endSelect(e){if(hold){clearTimeout(hold.t);hold=null}if(!selecting)return;var S=selecting;selecting=null;if(e){e.stopPropagation();e.preventDefault()}
  var s=window.getSelection();if(!s.rangeCount)return;var eq=S.blk.classList.contains('eq'),t=eq?'this formula':selText(s.getRangeAt(0)).slice(0,600);if(t)openLens(t,+S.blk.dataset.r,eq)}
 stack.addEventListener('pointerup',endSelect,true);// When the browser starts a scroll it cancels the pointer; touch events keep coming, so selection follows them.
 stack.addEventListener('pointercancel',function(){if(!selecting&&hold){clearTimeout(hold.t);hold=null}},true);
 stack.addEventListener('touchend',function(e){if(selecting)endSelect(e)},true);
 stack.addEventListener('dragstart',function(e){if(e.target.closest&&e.target.closest('.page'))e.preventDefault()},true);
 document.addEventListener('mouseup',function(){if(selecting)endSelect(null)},true);
 stack.addEventListener('touchmove',function(e){if(!selecting){if(hold&&e.touches[0]&&Math.hypot(e.touches[0].clientX-hold.x,e.touches[0].clientY-hold.y)>8){clearTimeout(hold.t);hold=null}return}e.preventDefault();var t=e.touches[0];if(t)extendTo(t.clientX,t.clientY)},{passive:false,capture:true});
  /* Mouse: right-click on a word (or on selected text) opens the Lens; so does letting go after selecting text. */
 function selectionIn(){var s=window.getSelection();if(!s||s.isCollapsed||!s.rangeCount)return null;var r=s.getRangeAt(0),n=r.commonAncestorContainer,el=n.nodeType===1?n:n.parentElement;
  var blk=el&&el.closest&&(el.closest('[data-r]')||(r.startContainer.parentElement&&r.startContainer.parentElement.closest('[data-r]')));if(!blk||!el.closest('.page'))return null;
  var t=blk.classList.contains('eq')?'this formula':selText(r).slice(0,600);return t?{t:t,blk:blk}:null}
 stack.addEventListener('contextmenu',function(e){if(!e.target.closest||!e.target.closest('.page')||e.target.closest('.cv,.fig,#menu,#lens'))return;e.preventDefault();
  var cur=selectionIn();if(cur){openLens(cur.t,+cur.blk.dataset.r,cur.blk.classList.contains('eq'));return}
  var blk=e.target.closest('[data-r]');if(!blk)return;if(blk.classList.contains('eq')){openLens('this formula',+blk.dataset.r,true);return}
  var r=wordAt(caret(e.clientX,e.clientY));if(!r)return;var s=window.getSelection();s.removeAllRanges();s.addRange(r);var t=selText(r);if(t)openLens(t,+blk.dataset.r,false)});
 document.addEventListener('mouseup',function(e){if(e.button!==0||selecting||!lens.hidden||(e.target.closest&&e.target.closest('#lens,#menu,#mb,.cv,.fig')))return;
  setTimeout(function(){var cur=selectionIn();if(cur&&cur.t.length>1)openLens(cur.t,+cur.blk.dataset.r,cur.blk.classList.contains('eq'))},10)});
 /* A double-click (mouse) on a word or formula opens it too. */
 stack.addEventListener('dblclick',function(e){if(e.target.closest('.cv,.fig,#menu,#lens'))return;var blk=e.target.closest('[data-r]');if(!blk)return;var eq=blk.classList.contains('eq');
  var t=eq?'':String(window.getSelection()).trim();if(eq||t)openLens(eq?'this formula':t.slice(0,600),+blk.dataset.r,eq)});
