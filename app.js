/* anonymousRXM picture board - static, no backend. Posts come from posts.json */
(function(){
'use strict';
var $ = function(s, el){ return (el || document).querySelector(s); };
var PAGE = 30;
var S = { posts: [], list: [], shown: 0, tag: '', q: '', liked: false, cols: 0, colEls: [], heights: [] };

/* ---------- likes (kept in this browser only) ---------- */
var likes = {};
try { likes = JSON.parse(localStorage.getItem('rxm-likes') || '{}') || {}; } catch(e){}
function saveLikes(){ try { localStorage.setItem('rxm-likes', JSON.stringify(likes)); } catch(e){} }

function el(tag, cls, text){
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
var HEART = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3 5.5 6.2 5.5c2 0 3.4 1.1 5.8 3.3 2.4-2.2 3.8-3.3 5.8-3.3 3.2 0 5 3.1 3.7 6.3C19.5 16.4 12 21 12 21z"/></svg>';
var STACK = '<svg viewBox="0 0 24 24"><rect x="8" y="3" width="13" height="13" rx="2.5"/><path d="M16 20H6a3 3 0 0 1-3-3V8"/></svg>';

function heartBtn(id){
  var b = el('button', 'heart' + (likes[id] ? ' on' : ''));
  b.type = 'button'; b.innerHTML = HEART; b.setAttribute('aria-label', 'Like');
  b.addEventListener('click', function(ev){
    ev.preventDefault(); ev.stopPropagation();
    if (likes[id]) { delete likes[id]; } else { likes[id] = 1; }
    saveLikes();
    document.querySelectorAll('.heart[data-id="' + id + '"]').forEach(function(h){ h.classList.toggle('on', !!likes[id]); });
    if (S.liked && !likes[id]) { applyFilter(); }
  });
  b.setAttribute('data-id', id);
  return b;
}

/* ---------- load ---------- */
fetch('posts.json', { cache: 'no-cache' }).then(function(r){ return r.json(); }).then(function(d){
  var site = d.site || {};
  if (site.title) { $('#site-title a').textContent = site.title; document.title = site.title; $('.footer').textContent = site.title; }
  if (site.description) { $('#site-desc').textContent = site.description; }
  S.site = site;
  S.posts = (d.posts || []).filter(function(p){ return p.images && p.images.length; })
    .sort(function(a, b){ return String(b.date || '').localeCompare(String(a.date || '')); });
  buildTags();
  applyFilter();
  route();
}).catch(function(){
  $('#empty').hidden = false; $('#empty').textContent = 'Could not load posts.json (check the commas and quotes)';
});

function buildTags(){
  var count = {};
  S.posts.forEach(function(p){ (p.tags || []).forEach(function(t){ count[t] = (count[t] || 0) + 1; }); });
  var box = $('#tags'); box.textContent = '';
  Object.keys(count).sort().forEach(function(t){
    var b = el('button', 'chip', t); b.type = 'button';
    b.addEventListener('click', function(){
      S.tag = (S.tag === t) ? '' : t;
      box.querySelectorAll('.chip').forEach(function(c){ c.classList.toggle('on', c.textContent === S.tag); });
      applyFilter();
    });
    box.appendChild(b);
  });
}

/* ---------- filtering ---------- */
function applyFilter(){
  var q = S.q.trim().toLowerCase();
  S.list = S.posts.filter(function(p){
    if (S.tag && (p.tags || []).indexOf(S.tag) < 0) return false;
    if (S.liked && !likes[p.id]) return false;
    if (q) {
      var hay = (p.title + ' ' + (p.tags || []).join(' ')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  });
  S.shown = 0;
  resetBoard();
  more();
}
$('#q').addEventListener('input', function(){ S.q = this.value; applyFilter(); });
$('#liked-btn').addEventListener('click', function(){
  S.liked = !S.liked; this.setAttribute('aria-pressed', S.liked); applyFilter();
});
$('#more').addEventListener('click', more);

/* ---------- masonry board ---------- */
function colCount(){
  var w = window.innerWidth;
  return w >= 1900 ? 6 : w > 1500 ? 5 : w > 1100 ? 4 : w > 760 ? 3 : w > 400 ? 2 : 1;
}
function resetBoard(){
  var board = $('#board'); board.textContent = '';
  S.cols = colCount(); S.colEls = []; S.heights = [];
  for (var i = 0; i < S.cols; i++) {
    var c = el('div', 'col'); board.appendChild(c); S.colEls.push(c); S.heights.push(0);
  }
}
function ratio(p){
  var im = p.images[0];
  return (im.w && im.h) ? im.h / im.w : 1.25;
}
function card(p){
  var a = el('a', 'card'); a.href = '#/p/' + encodeURIComponent(p.id);
  var th = el('div', 'thumb shimmer');
  th.style.aspectRatio = '1 / ' + ratio(p).toFixed(4);
  var img = new Image(); img.alt = p.title || ''; img.loading = 'lazy'; img.decoding = 'async';
  img.src = p.images[0].src;
  img.onload = function(){ img.classList.add('ok'); th.classList.remove('shimmer'); if (!p.images[0].w && img.naturalWidth) { th.style.aspectRatio = img.naturalWidth + ' / ' + img.naturalHeight; } };
  img.onerror = function(){ th.classList.remove('shimmer'); };
  th.appendChild(img);
  if (p.images.length > 1) {
    var bd = el('span', 'badge'); bd.innerHTML = STACK; bd.appendChild(document.createTextNode(p.images.length));
    th.appendChild(bd);
  }
  a.appendChild(th);
  var cap = el('div', 'cap');
  cap.appendChild(el('span', 't', p.title || ''));
  cap.appendChild(heartBtn(p.id));
  a.appendChild(cap);
  return a;
}
function more(){
  var end = Math.min(S.shown + PAGE, S.list.length);
  var colW = ($('#board').clientWidth / S.cols) || 300;
  for (var i = S.shown; i < end; i++) {
    var p = S.list[i], k = 0;
    for (var j = 1; j < S.cols; j++) { if (S.heights[j] < S.heights[k]) k = j; }
    S.colEls[k].appendChild(card(p));
    S.heights[k] += ratio(p) * colW + 52;
  }
  S.shown = end;
  $('#more').hidden = S.shown >= S.list.length;
  $('#empty').hidden = S.list.length > 0;
}
var rt;
window.addEventListener('resize', function(){
  clearTimeout(rt);
  rt = setTimeout(function(){
    if (colCount() !== S.cols) { var n = S.shown; S.shown = 0; resetBoard(); S.shown = 0; PAGE_FILL(n); }
  }, 150);
});
function PAGE_FILL(n){
  var old = PAGE; PAGE = Math.max(n, PAGE); more(); PAGE = old;
}
/* endless scroll */
if ('IntersectionObserver' in window) {
  new IntersectionObserver(function(es){ if (es[0].isIntersecting && !$('#more').hidden) more(); }, { rootMargin: '600px' })
    .observe($('.more'));
}

/* ---------- single post view ---------- */
var view = $('#view');
var keyHandler = null;
window.addEventListener('hashchange', route);

function route(){
  var m = /^#\/p\/(.+)$/.exec(location.hash);
  if (!m) { closeView(); return; }
  var id = decodeURIComponent(m[1]);
  var p = S.posts.filter(function(x){ return x.id === id; })[0];
  if (!p) { closeView(); return; }
  openView(p);
}
function closeView(){
  if (view.hidden) return;
  view.hidden = true; view.textContent = '';
  document.body.classList.remove('lock');
  document.title = (S.site && S.site.title) || 'anonymousRXM';
  if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
}
function goHome(){
  if (history.length > 1 && document.referrer.indexOf(location.host) >= 0) { history.back(); }
  else { location.hash = ''; }
}
function openView(p){
  view.textContent = '';
  view.hidden = false; view.scrollTop = 0;
  document.body.classList.add('lock');
  document.title = (p.title ? p.title + ' - ' : '') + ((S.site && S.site.title) || 'anonymousRXM');

  var bar = el('div', 'vbar');
  var back = el('button', 'iconbtn'); back.type = 'button'; back.setAttribute('aria-label', 'Back');
  back.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
  back.addEventListener('click', goHome);
  bar.appendChild(back);
  bar.appendChild(el('div', 'site', (S.site && S.site.title) || 'anonymousRXM'));
  view.appendChild(bar);

  var wrap = el('div', 'vwrap');
  var n = p.images.length;

  /* gallery (a single picture is just a gallery of one) */
  var g = el('div', 'gallery');
  var track = el('div', 'track');
  var f = p.images[0];
  if (f.w && f.h) track.style.setProperty('--ratio', f.w + ' / ' + f.h);
  p.images.forEach(function(im, i){
    var img = new Image(); img.src = im.src; img.alt = (p.title || '') + (n > 1 ? ' (' + (i + 1) + '/' + n + ')' : '');
    img.draggable = false; if (i > 0) img.loading = 'lazy';
    if (i === 0 && !(f.w && f.h)) { img.onload = function(){ track.style.setProperty('--ratio', img.naturalWidth + ' / ' + img.naturalHeight); }; }
    track.appendChild(img);
  });
  g.appendChild(track);
  var cnt, dots, l, r, cur = 0;
  if (n > 1) {
    cnt = el('div', 'count', '1 / ' + n); g.appendChild(cnt);
    l = el('button', 'arrow l', '\u2039'); r = el('button', 'arrow r', '\u203A');
    l.type = r.type = 'button'; l.setAttribute('aria-label', 'Previous picture'); r.setAttribute('aria-label', 'Next picture');
    l.hidden = true;
    function go(d){ track.scrollBy({ left: d * track.clientWidth, behavior: 'smooth' }); }
    l.addEventListener('click', function(){ go(-1); });
    r.addEventListener('click', function(){ go(1); });
    g.appendChild(l); g.appendChild(r);
    dots = el('div', 'dots');
    for (var i = 0; i < n; i++) dots.appendChild(el('i', i === 0 ? 'on' : ''));
    track.addEventListener('scroll', function(){
      var k = Math.round(track.scrollLeft / track.clientWidth);
      if (k === cur) return; cur = k;
      cnt.textContent = (k + 1) + ' / ' + n;
      [].forEach.call(dots.children, function(d, j){ d.classList.toggle('on', j === k); });
      l.hidden = k === 0; r.hidden = k === n - 1;
    }, { passive: true });
  }
  wrap.appendChild(g);
  if (dots) wrap.appendChild(dots);

  /* title / date / like */
  var meta = el('div', 'meta');
  var tb = el('div'); tb.style.flex = '1';
  tb.appendChild(el('h2', '', p.title || ''));
  if (p.date) {
    var d = new Date(p.date);
    tb.appendChild(el('div', 'date', isNaN(d) ? p.date : d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })));
  }
  meta.appendChild(tb); meta.appendChild(heartBtn(p.id));
  wrap.appendChild(meta);

  if (p.tags && p.tags.length) {
    var vt = el('div', 'vtags');
    p.tags.forEach(function(t){
      var b = el('button', 'chip', t); b.type = 'button';
      b.addEventListener('click', function(){
        S.tag = t; $('#tags').querySelectorAll('.chip').forEach(function(c){ c.classList.toggle('on', c.textContent === t); });
        applyFilter(); location.hash = '';
      });
      vt.appendChild(b);
    });
    wrap.appendChild(vt);
  }

  /* previous / next post */
  var idx = S.list.indexOf(p); if (idx < 0) { S.list = S.posts; idx = S.list.indexOf(p); }
  var pn = el('div', 'pn');
  var prev = S.list[idx - 1], next = S.list[idx + 1];
  function nav(q, label, arrow){
    var a = el('a', 'chip'); a.href = '#/p/' + encodeURIComponent(q.id);
    a.appendChild(el('span', '', arrow === 'l' ? '\u2039 ' + label : label + ' \u203A'));
    return a;
  }
  pn.appendChild(prev ? nav(prev, 'Newer', 'l') : el('span'));
  pn.appendChild(next ? nav(next, 'Older', 'r') : el('span'));
  wrap.appendChild(pn);
  view.appendChild(wrap);

  if (keyHandler) document.removeEventListener('keydown', keyHandler);
  keyHandler = function(e){
    if (e.key === 'Escape') { goHome(); }
    else if (e.key === 'ArrowRight' && r && !r.hidden) { r.click(); }
    else if (e.key === 'ArrowLeft' && l && !l.hidden) { l.click(); }
  };
  document.addEventListener('keydown', keyHandler);
}
})();
