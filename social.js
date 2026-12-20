/* Likes, comments, replies, comment upvotes and Google sign-in (Firebase Realtime Database over REST, like the original blog). */
(function(){
'use strict';
var C = window.RXM_FIREBASE || {};
var FB = String(C.databaseURL || '').replace(/\/+$/, '');
var READY = !!(FB && C.apiKey && String(C.apiKey).indexOf('PASTE') !== 0 && C.authDomain && C.projectId && String(C.projectId).indexOf('PASTE') !== 0);
var SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
var GPH = /^https:\/\/[a-z0-9.-]*googleusercontent\.com\//i;
var COOLDOWN = 15000;

var user = null, auth = null, isAdmin = false;
var lc = {}, ml = {}, cc = {}, busy = {}, changeCbs = [], userCbs = [], localLikes = {};
try { localLikes = JSON.parse(localStorage.getItem('rxm-likes') || '{}') || {}; } catch(e){}

function K(id){ return String(id).replace(/[.$#\[\]\/\s]/g, '_').slice(0, 100); }
function h(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function lsGet(k){ try { return localStorage.getItem(k) || ''; } catch(e){ return ''; } }
function lsSet(k, v){ try { localStorage.setItem(k, v); } catch(e){} }

var HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3 5.5 6.2 5.5c2 0 3.4 1.1 5.8 3.3 2.4-2.2 3.8-3.3 5.8-3.3 3.2 0 5 3.1 3.7 6.3C19.5 16.4 12 21 12 21z"/></svg>';
var CHAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
var UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6 11l6-6 6 6"/></svg>';
var AV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c2.2 0 4-1.8 4-4s-1.8-4-4-4-4 1.8-4 4 1.8 4 4 4zm0 2c-2.7 0-8 1.3-8 4v2h16v-2c0-2.7-5.3-4-8-4z"/></svg>';
var GLOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

/* ---------- REST helpers ---------- */
function chk(r){ if (!r.ok) { throw new Error('HTTP ' + r.status); } return r; }
function rest(path, opt, tok){
  var u = FB + '/' + path + '.json' + (tok ? '?auth=' + encodeURIComponent(tok) : '');
  return fetch(u, opt).then(chk).then(function(r){ return r.json(); });
}
function inc(path, delta, tok){            /* atomic +1 / -1 on the server, then read the new value */
  var u = FB + '/' + path + '.json' + (tok ? '?auth=' + encodeURIComponent(tok) : '');
  return fetch(u, { method: 'PUT', body: JSON.stringify({ '.sv': { increment: delta } }) }).then(chk)
    .then(function(){ return fetch(u); }).then(chk).then(function(r){ return r.json(); })
    .then(function(n){ if (typeof n !== 'number') { throw new Error('bad answer'); } return n; });
}
function token(){ return user ? user.getIdToken() : Promise.resolve(null); }

function toast(msg){
  var t = h('div', 'toast', msg); document.body.appendChild(t);
  setTimeout(function(){ if (t.parentNode) { t.parentNode.removeChild(t); } }, 4000);
}
function fire(){ changeCbs.forEach(function(cb){ try { cb(); } catch(e){} }); }
function fireUser(){ userCbs = userCbs.filter(function(o){ return o.alive(); }); userCbs.forEach(function(o){ try { o.cb(); } catch(e){} }); }

/* ---------- sign in ---------- */
function loadScript(src){
  return new Promise(function(res, rej){ var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
function signIn(){
  if (!READY) { return; }
  if (!auth) { toast('Sign-in is still loading, try again in a moment.'); return; }
  var pr = new firebase.auth.GoogleAuthProvider();
  auth.signInWithPopup(pr).catch(function(e){
    var c = e && e.code;
    if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment') { auth.signInWithRedirect(pr); }
    else if (c === 'auth/unauthorized-domain') { toast('Add this website address in Firebase: Authentication > Settings > Authorized domains.'); }
    else if (c !== 'auth/popup-closed-by-user' && c !== 'auth/cancelled-popup-request') { toast('Sign-in failed. Open the site in Safari and try again.'); }
  });
}
function gbtn(label){ var b = h('button', 'gbtn'); b.type = 'button'; b.innerHTML = GLOGO; b.appendChild(h('span', '', label)); b.onclick = signIn; return b; }

if (READY) {
  loadScript(SDK + 'firebase-app-compat.js').then(function(){ return loadScript(SDK + 'firebase-auth-compat.js'); }).then(function(){
    if (!firebase.apps.length) { firebase.initializeApp({ apiKey: C.apiKey, authDomain: C.authDomain, projectId: C.projectId }); }
    auth = firebase.auth();
    auth.getRedirectResult().catch(function(){});
    auth.onAuthStateChanged(function(u){
      user = u || null; isAdmin = false; ml = {};
      renderProfile(); paintHearts(); fireUser();
      if (!u) { fire(); return; }
      u.getIdToken().then(function(tok){
        return Promise.all([ rest('admins/' + u.uid, null, tok).catch(function(){ return null; }), rest('userLikes/' + u.uid, null, tok).catch(function(){ return null; }) ]);
      }).then(function(r){
        if (!user || user.uid !== u.uid) { return; }
        isAdmin = r[0] === true;
        Object.keys(r[1] || {}).forEach(function(k){ ml[k] = 1; });
        renderProfile(); paintHearts(); fireUser(); fire();
      });
    });
  }).catch(function(){ console.warn('Could not load Google sign-in'); });
  rest('likes').then(function(d){ lc = d || {}; paintHearts(); }).catch(function(){});
  rest('commentCounts').then(function(d){ cc = d || {}; paintBadges(); }).catch(function(){});
}

/* ---------- likes (heart) ---------- */
function isLiked(id){ return READY ? !!ml[K(id)] : !!localLikes[id]; }
function paintHearts(){
  [].forEach.call(document.querySelectorAll('.heart[data-id]'), function(b){
    var id = b.getAttribute('data-id'), on = isLiked(id), n = b.querySelector('.hn');
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (n) { var c = READY ? (lc[K(id)] || 0) : 0; n.textContent = c > 0 ? String(c) : ''; }
  });
}
function paintBadges(){
  [].forEach.call(document.querySelectorAll('.cmt[data-id]'), function(b){
    var c = cc[K(b.getAttribute('data-id'))] || 0, n = b.querySelector('.cn');
    n.textContent = c > 0 ? String(c) : ''; b.hidden = false;
  });
}
function heart(p){
  var b = h('button', 'heart'); b.type = 'button'; b.setAttribute('data-id', p.id); b.setAttribute('aria-label', 'Like');
  b.innerHTML = HEART; b.appendChild(h('span', 'hn'));
  b.addEventListener('click', function(ev){ ev.preventDefault(); ev.stopPropagation(); toggleLike(p); });
  setTimeout(paintHearts, 0);
  return b;
}
function cmtBadge(p){
  if (!READY) { return null; }
  var s = h('span', 'cmt'); s.setAttribute('data-id', p.id); s.innerHTML = CHAT; s.appendChild(h('span', 'cn'));
  setTimeout(paintBadges, 0);
  return s;
}
function ulUrl(k, tok){ return FB + '/userLikes/' + encodeURIComponent(user.uid) + '/' + encodeURIComponent(k) + '.json?auth=' + encodeURIComponent(tok); }
function toggleLike(p){
  var id = p.id, k = K(id);
  if (!READY) {
    if (localLikes[id]) { delete localLikes[id]; } else { localLikes[id] = 1; }
    lsSet('rxm-likes', JSON.stringify(localLikes)); paintHearts(); fire(); return;
  }
  if (busy[k]) { return; }
  if (!user) { signIn(); return; }
  busy[k] = 1;
  var up = !ml[k], before = lc[k] || 0, tokv = null;
  if (up) { ml[k] = 1; } else { delete ml[k]; }
  lc[k] = Math.max(0, before + (up ? 1 : -1)); paintHearts(); fire();
  var th = (p.images && p.images[0] && p.images[0].src) || '';
  if (th.length > 300 || /^blob:/.test(th)) { th = ''; }
  var rec = up ? { t: (p.title || 'Untitled').slice(0, 120), u: '#/p/' + p.id, ts: { '.sv': 'timestamp' } } : null;
  if (rec && th) { rec.th = th; }
  user.getIdToken().then(function(tok){
    tokv = tok;
    return fetch(ulUrl(k, tok), { method: 'PUT', body: JSON.stringify(rec) }).then(chk).then(function(){ return inc('likes/' + encodeURIComponent(k), up ? 1 : -1, tok); });
  }).then(function(v){ lc[k] = v; busy[k] = 0; paintHearts(); fire(); })
  .catch(function(e){
    console.warn('[likes]', e);
    if (up) { delete ml[k]; } else { ml[k] = 1; }
    lc[k] = before; busy[k] = 0; paintHearts(); fire(); toast('Could not save your like. Try again.');
    if (tokv) { fetch(ulUrl(k, tokv), { method: 'PUT', body: JSON.stringify(up ? null : { t: (p.title || 'Untitled').slice(0, 120), ts: { '.sv': 'timestamp' } }) }).catch(function(){}); }
  });
}

/* ---------- profile button (top right) ---------- */
var pan = null;
function avatar(u, cls){
  var box = h('span', cls);
  if (u && u.photoURL && GPH.test(u.photoURL)) { var im = document.createElement('img'); im.src = u.photoURL; im.alt = ''; im.referrerPolicy = 'no-referrer'; box.appendChild(im); }
  else { box.innerHTML = AV; }
  return box;
}
function renderProfile(){
  var b = document.getElementById('prof'); if (!b || !READY) { return; }
  b.hidden = false; b.textContent = ''; b.appendChild(avatar(user, 'av'));
  if (!pan) {
    pan = h('div', 'prof-panel'); pan.hidden = true; document.body.appendChild(pan);
    b.addEventListener('click', function(e){ e.stopPropagation(); pan.hidden = !pan.hidden; });
    document.addEventListener('click', function(e){ if (!pan.hidden && !pan.contains(e.target)) { pan.hidden = true; } });
  }
  pan.textContent = '';
  if (user) {
    var who = h('div', 'pwho'); who.appendChild(avatar(user, 'av big'));
    var nm = h('div', 'pname', isAdmin ? 'Admin' : (user.displayName || 'You')); who.appendChild(nm); pan.appendChild(who);
    var l = h('button', 'pitem'); l.type = 'button'; l.innerHTML = HEART; l.appendChild(h('span', '', 'Liked pictures (' + Object.keys(ml).length + ')'));
    l.onclick = function(){ pan.hidden = true; window.scrollTo(0, 0); var lb = document.getElementById('liked-btn'); if (lb && lb.getAttribute('aria-pressed') !== 'true') { lb.click(); } };
    pan.appendChild(l);
    var o = h('button', 'pitem', 'Sign out'); o.type = 'button'; o.onclick = function(){ pan.hidden = true; if (auth) { auth.signOut(); } }; pan.appendChild(o);
  } else {
    pan.appendChild(h('p', 'pnote', 'Sign in to like pictures and comment.')); pan.appendChild(gbtn('Sign in with Google'));
  }
}

/* ---------- comments ---------- */
function ago(ts){
  if (!ts) { return ''; }
  var s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) { return 'just now'; }
  if (s < 3600) { return Math.floor(s / 60) + 'm ago'; }
  if (s < 86400) { return Math.floor(s / 3600) + 'h ago'; }
  if (s < 2592000) { return Math.floor(s / 86400) + 'd ago'; }
  return new Date(ts).toLocaleDateString();
}
var mineUp = {};
try { mineUp = JSON.parse(lsGet('rxm-upvoted') || '{}') || {}; } catch(e){}
var upBusy = {};

function comments(p, host){
  if (!READY) { return; }
  var pid = K(p.id), all = {}, upc = {};
  var sec = h('section', 'cm'), head = h('h3', 'cm-h', 'Comments '), cn = h('span', 'cm-n', '0'); head.appendChild(cn); sec.appendChild(head);
  var authBox = h('div', 'cm-auth'); sec.appendChild(authBox);
  var form = h('form', 'cm-form');
  form.innerHTML = '<textarea class="cm-text" maxlength="1000" rows="3" placeholder="Write a comment"></textarea><div class="cm-row"><span class="cm-msg"></span><button type="submit" class="chip pri cm-send">Post</button></div>';
  sec.appendChild(form);
  var list = h('ol', 'cm-list'); sec.appendChild(list);
  host.appendChild(sec);

  function count(){ return Object.keys(all).length; }
  function setCount(){ var n = count(); cn.textContent = String(n); cc[pid] = n; paintBadges(); }

  function authUI(){
    authBox.textContent = '';
    if (user) {
      var w = h('div', 'cm-who'); w.appendChild(avatar(user, 'av'));
      var sp = h('span'); sp.appendChild(document.createTextNode('Commenting as ')); sp.appendChild(h('b', '', isAdmin ? 'Admin' : (user.displayName || 'you'))); w.appendChild(sp);
      authBox.appendChild(w); form.hidden = false;
    } else { authBox.appendChild(gbtn('Sign in with Google to comment')); form.hidden = true; }
  }

  function item(k, isReply){
    var c = all[k], li = h('li', 'cm-item' + (c.a ? ' pinned' : ''));
    li.appendChild(avatar({ photoURL: c.ph }, 'av'));
    var blk = h('div', 'cm-body'); li.appendChild(blk);
    var hd = h('div', 'cm-head'); hd.appendChild(h('b', '', c.n || 'Anonymous'));
    if (c.a) { hd.appendChild(h('span', 'cm-badge', 'Admin')); }
    hd.appendChild(h('span', 'cm-time', ago(c.ts))); blk.appendChild(hd);
    blk.appendChild(h('p', 'cm-t', c.t || ''));
    var act = h('div', 'cm-act'); blk.appendChild(act);
    if (!c.a) {
      var id = pid + '_' + k, ub = h('button', 'cm-up' + (mineUp[id] ? ' on' : '')); ub.type = 'button'; ub.setAttribute('aria-label', 'Upvote');
      ub.innerHTML = UP; ub.appendChild(h('span', '', upc[id] > 0 ? String(upc[id]) : ''));
      ub.onclick = function(){ vote(id, ub); }; act.appendChild(ub);
      var rb = h('button', 'cm-link', 'Reply'); rb.type = 'button';
      rb.onclick = function(){ replyForm(li, isReply ? c.p : k, isReply ? c.n || 'user' : '', isReply); }; act.appendChild(rb);
    }
    if (user && (isAdmin || c.u === user.uid)) { var db = h('button', 'cm-link', 'Delete'); db.type = 'button'; db.onclick = function(){ del(k); }; act.appendChild(db); }
    return li;
  }
  function draw(){
    list.textContent = '';
    var keys = Object.keys(all);
    keys.sort(function(x, y){ var a = all[x], b = all[y]; return ((b.a ? 1 : 0) - (a.a ? 1 : 0)) || ((a.ts || 0) - (b.ts || 0)) || (x < y ? -1 : 1); });
    keys.filter(function(k){ return !all[k].p || !all[all[k].p]; }).forEach(function(k){
      var li = item(k, false); list.appendChild(li);
      var rs = keys.filter(function(r){ return all[r].p === k; });
      if (rs.length) { var ol = h('ol', 'cm-replies'); rs.forEach(function(r){ ol.appendChild(item(r, true)); }); li.querySelector('.cm-body').appendChild(ol); }
    });
    setCount();
  }
  function load(){
    var q = '?orderBy=' + encodeURIComponent('"$key"') + '&startAt=' + encodeURIComponent('"' + pid + '_"') + '&endAt=' + encodeURIComponent('"' + pid + '_\uf8ff"');
    Promise.all([
      rest('comments/' + encodeURIComponent(pid)).catch(function(){ return null; }),
      fetch(FB + '/upvotes.json' + q).then(chk).then(function(r){ return r.json(); }).catch(function(){ return null; })
    ]).then(function(r){ all = r[0] || {}; upc = r[1] || {}; draw(); });
  }

  function vote(id, btn){
    if (upBusy[id]) { return; }
    if (!user) { signIn(); return; }
    upBusy[id] = 1;
    var up = !mineUp[id], before = upc[id] || 0;
    if (up) { mineUp[id] = 1; } else { delete mineUp[id]; }
    upc[id] = Math.max(0, before + (up ? 1 : -1)); lsSet('rxm-upvoted', JSON.stringify(mineUp)); draw();
    token().then(function(tok){ return inc('upvotes/' + encodeURIComponent(id), up ? 1 : -1, tok); })
      .then(function(v){ upc[id] = v; upBusy[id] = 0; draw(); })
      .catch(function(){ if (up) { delete mineUp[id]; } else { mineUp[id] = 1; } upc[id] = before; lsSet('rxm-upvoted', JSON.stringify(mineUp)); upBusy[id] = 0; draw(); });
  }

  function send(f, parentKey, done){
    var ta = f.querySelector('textarea'), msg = f.querySelector('.cm-msg'), btn = f.querySelector('button[type=submit]'), t = ta.value.trim();
    if (!t || !user) { return; }
    var wait = COOLDOWN - (Date.now() - (parseInt(lsGet('rxm-last'), 10) || 0));
    if (wait > 0) { msg.textContent = 'Please wait ' + Math.ceil(wait / 1000) + 's'; return; }
    btn.disabled = true; msg.textContent = 'Posting...';
    var body = { n: isAdmin ? 'Admin' : (user.displayName || 'User').slice(0, 40), u: user.uid, t: t.slice(0, 1000), ts: { '.sv': 'timestamp' } };
    if (user.photoURL && GPH.test(user.photoURL) && user.photoURL.length <= 300) { body.ph = user.photoURL; }
    if (parentKey) { body.p = parentKey; }
    token().then(function(tok){
      return rest('comments/' + encodeURIComponent(pid), { method: 'POST', body: JSON.stringify(body) }, tok).then(function(r){
        lsSet('rxm-last', String(Date.now()));
        var c = { n: body.n, u: body.u, t: body.t, ts: Date.now() }; if (body.ph) { c.ph = body.ph; } if (parentKey) { c.p = parentKey; }
        all[r.name] = c; ta.value = ''; msg.textContent = ''; btn.disabled = false; draw();
        fetch(FB + '/commentCounts/' + encodeURIComponent(pid) + '.json?auth=' + encodeURIComponent(tok), { method: 'PUT', body: JSON.stringify({ '.sv': { increment: 1 } }) }).catch(function(){});
        if (done) { done(); }
      });
    }).catch(function(e){ console.warn('[comments]', e); btn.disabled = false; msg.textContent = 'Could not post, try again'; });
  }
  function replyForm(li, parentKey, name, isReply){
    var old = sec.querySelector('.cm-reply');
    if (old) { var same = old.parentNode === li.querySelector('.cm-body'); old.parentNode.removeChild(old); if (same) { return; } }
    if (!user) { signIn(); return; }
    var wrap = h('div', 'cm-reply'), f = h('form', 'cm-form');
    f.innerHTML = '<textarea class="cm-text" maxlength="1000" rows="2" placeholder="Write a reply"></textarea><div class="cm-row"><span class="cm-msg"></span><span><button type="button" class="chip cm-cancel">Cancel</button> <button type="submit" class="chip pri">Reply</button></span></div>';
    wrap.appendChild(f);
    var blk = li.querySelector('.cm-body'); blk.insertBefore(wrap, blk.querySelector('.cm-replies'));
    var ta = f.querySelector('textarea'); if (isReply) { ta.value = '@' + name + ' '; } ta.focus();
    f.querySelector('.cm-cancel').onclick = function(){ wrap.parentNode.removeChild(wrap); };
    f.addEventListener('submit', function(e){ e.preventDefault(); send(f, parentKey, function(){ if (wrap.parentNode) { wrap.parentNode.removeChild(wrap); } }); });
  }
  function del(k){
    if (!window.confirm('Delete this comment?')) { return; }
    var keys = [k];
    if (isAdmin) { Object.keys(all).forEach(function(x){ if (all[x].p === k) { keys.push(x); } }); }
    var patch = {}; keys.forEach(function(x){ patch[x] = null; });
    token().then(function(tok){
      return rest('comments/' + encodeURIComponent(pid), { method: 'PATCH', body: JSON.stringify(patch) }, tok).then(function(){
        keys.forEach(function(x){ delete all[x]; }); draw();
        fetch(FB + '/commentCounts/' + encodeURIComponent(pid) + '.json?auth=' + encodeURIComponent(tok), { method: 'PUT', body: JSON.stringify({ '.sv': { increment: -keys.length } }) }).catch(function(){});
      });
    }).catch(function(){ window.alert('Could not delete the comment.'); });
  }

  form.addEventListener('submit', function(e){ e.preventDefault(); send(form, null); });
  userCbs.push({ alive: function(){ return document.body.contains(sec); }, cb: function(){ authUI(); draw(); } });
  authUI(); load();
}

window.RXMSocial = {
  enabled: READY, heart: heart, cmtBadge: cmtBadge, comments: comments, isLiked: isLiked, signIn: signIn,
  user: function(){ return user; }, onChange: function(cb){ changeCbs.push(cb); }
};
})();
