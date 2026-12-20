/* Owner tools: upload and delete pictures straight from the browser (saves to your GitHub repository). */
(function(){
'use strict';
var KEY = 'rxm-admin';
function $(s, e){ return (e || document).querySelector(s); }
function h(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function cfg(){ try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch(e){ return null; } }
function enabled(){ var c = cfg(); return !!(c && c.token && c.owner && c.repo); }
function guess(){
  var m = /^(.+)\.github\.io$/i.exec(location.hostname), seg = location.pathname.split('/')[1] || '';
  if (!m) return { owner: '', repo: '' };
  return { owner: m[1], repo: (seg && seg.indexOf('.') < 0) ? seg : m[1] + '.github.io' };
}

/* ---------- GitHub API ---------- */
function gh(method, url, body){
  var c = cfg();
  return fetch('https://api.github.com/repos/' + c.owner + '/' + c.repo + url, {
    method: method, cache: 'no-store',
    headers: { 'Authorization': 'Bearer ' + c.token, 'Accept': 'application/vnd.github+json' },
    body: body ? JSON.stringify(body) : undefined
  }).then(function(r){
    return r.json().catch(function(){ return {}; }).then(function(j){
      if (!r.ok) { var e = new Error(j.message || ('Error ' + r.status)); e.status = r.status; throw e; }
      return j;
    });
  });
}
function enc(s){ return btoa(unescape(encodeURIComponent(s))); }
function dec(s){ return decodeURIComponent(escape(atob(s.replace(/\n/g, '')))); }
function readPosts(){
  return gh('GET', '/contents/posts.json').then(function(j){ return { sha: j.sha, data: JSON.parse(dec(j.content)) }; });
}
function writePosts(data, sha, msg){
  return gh('PUT', '/contents/posts.json', { message: msg, content: enc(JSON.stringify(data, null, 2)), sha: sha });
}
function savePosts(change, msg){           /* read -> change -> write, retry once if GitHub says the file moved */
  function go(n){
    return readPosts().then(function(r){ change(r.data); return writePosts(r.data, r.sha, msg); })
      .catch(function(e){ if ((e.status === 409 || e.status === 422) && n < 2) return go(n + 1); throw e; });
  }
  return go(0);
}
function niceError(e){
  if (e.status === 401) return 'GitHub did not accept the token. Make a new one and try again.';
  if (e.status === 403 || e.status === 404) return 'The token cannot change this repository. It needs "Contents: Read and write" for it.';
  return e.message || 'Something went wrong.';
}

/* ---------- picture -> smaller JPEG ---------- */
function prep(file){
  return new Promise(function(res, rej){
    var url = URL.createObjectURL(file), im = new Image();
    im.onload = function(){
      var w = im.naturalWidth, hh = im.naturalHeight, s = Math.min(1, 2000 / Math.max(w, hh));
      var cw = Math.round(w * s), ch = Math.round(hh * s), c = document.createElement('canvas');
      c.width = cw; c.height = ch;
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); x.drawImage(im, 0, 0, cw, ch);
      c.toBlob(function(b){
        URL.revokeObjectURL(url);
        if (!b) { rej(new Error('Could not read ' + file.name)); return; }
        var fr = new FileReader();
        fr.onload = function(){ res({ b64: fr.result.split(',')[1], w: cw, h: ch, blobUrl: URL.createObjectURL(b) }); };
        fr.readAsDataURL(b);
      }, 'image/jpeg', 0.86);
    };
    im.onerror = function(){ URL.revokeObjectURL(url); rej(new Error('Cannot open ' + file.name)); };
    im.src = url;
  });
}

/* ---------- dialogs ---------- */
function modal(){
  var m = h('div', 'modal'), sheet = h('div', 'sheet'); m.appendChild(sheet);
  m.addEventListener('click', function(e){ if (e.target === m) close(); });
  function close(){ if (m.parentNode) m.parentNode.removeChild(m); }
  document.body.appendChild(m);
  return { sheet: sheet, close: close };
}
function field(sheet, label, type, value, ph){
  sheet.appendChild(h('label', 'f', label));
  var i = h('input'); i.type = type; i.value = value || ''; if (ph) i.placeholder = ph;
  i.autocapitalize = 'off'; i.autocomplete = 'off'; i.spellcheck = false;
  sheet.appendChild(i); return i;
}

function setupDialog(){
  var m = modal(), s = m.sheet, c = cfg() || {}, g = guess();
  s.appendChild(h('h3', '', 'Owner login'));
  var p = h('p', '', 'Only you need this. It lets this device add and delete pictures. Visitors cannot upload. Make a token at ');
  var a = h('a', 'lnk', 'github.com/settings/personal-access-tokens/new'); a.href = 'https://github.com/settings/personal-access-tokens/new'; a.target = '_blank'; a.rel = 'noopener';
  p.appendChild(a); p.appendChild(document.createTextNode(' (Only select repositories: this one. Permissions: Contents = Read and write).'));
  s.appendChild(p);
  var ow = field(s, 'GitHub username', 'text', c.owner || g.owner);
  var rp = field(s, 'Repository name', 'text', c.repo || g.repo);
  var tk = field(s, 'Token', 'password', c.token || '', 'github_pat_...');
  var st = h('div', 'status'); s.appendChild(st);
  var row = h('div', 'row'), save = h('button', 'chip pri', 'Save'), cancel = h('button', 'chip', 'Cancel');
  save.type = cancel.type = 'button'; row.appendChild(save);
  if (enabled()) { var out = h('button', 'chip', 'Sign out'); out.type = 'button'; out.onclick = function(){ localStorage.removeItem(KEY); m.close(); refreshFab(); }; row.appendChild(out); }
  row.appendChild(cancel); s.appendChild(row);
  cancel.onclick = m.close;
  save.onclick = function(){
    var next = { owner: ow.value.trim(), repo: rp.value.trim(), token: tk.value.trim() };
    if (!next.owner || !next.repo || !next.token) { st.className = 'status err'; st.textContent = 'Fill in all three boxes.'; return; }
    st.className = 'status'; st.textContent = 'Checking...';
    localStorage.setItem(KEY, JSON.stringify(next));
    fetch('https://api.github.com/repos/' + next.owner + '/' + next.repo, { headers: { 'Authorization': 'Bearer ' + next.token } })
      .then(function(r){
        if (r.ok) { m.close(); refreshFab(); return; }
        localStorage.removeItem(KEY);
        st.className = 'status err';
        st.textContent = r.status === 401 ? 'Token not accepted.' : 'Repository not found, or the token has no access to it.';
      }).catch(function(){ localStorage.removeItem(KEY); st.className = 'status err'; st.textContent = 'No connection.'; });
  };
}

function uploadDialog(){
  var m = modal(), s = m.sheet, files = [];
  s.appendChild(h('h3', '', 'Upload pictures'));
  var pick = h('label', 'picker', '+ Choose photos');
  var inp = h('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true; pick.appendChild(inp);
  s.appendChild(pick);
  var prev = h('div', 'prev'); s.appendChild(prev);
  var optBox = h('div'); s.appendChild(optBox);
  var mode = 'separate';
  var title = field(s, 'Title (optional)', 'text', '', 'Beach day');
  var tags = field(s, 'Tags (optional, separate with commas)', 'text', '', 'beach, summer');
  var st = h('div', 'status'); s.appendChild(st);
  var row = h('div', 'row'), go = h('button', 'chip pri', 'Upload'), cancel = h('button', 'chip', 'Cancel');
  go.type = cancel.type = 'button'; go.disabled = true; row.appendChild(go); row.appendChild(cancel); s.appendChild(row);
  cancel.onclick = m.close;

  inp.onchange = function(){
    files = [].slice.call(inp.files); prev.textContent = ''; optBox.textContent = '';
    files.slice(0, 12).forEach(function(f){ var i = new Image(); i.src = URL.createObjectURL(f); prev.appendChild(i); });
    go.disabled = !files.length;
    pick.firstChild.nodeValue = files.length ? files.length + ' selected - tap to change' : '+ Choose photos';
    if (files.length > 1) {
      [['separate', 'Each photo is its own post'], ['one', 'All photos in one post (swipe)']].forEach(function(o){
        var l = h('label', 'opt'), r = h('input'); r.type = 'radio'; r.name = 'mode'; r.checked = o[0] === mode;
        r.onchange = function(){ mode = o[0]; };
        l.appendChild(r); l.appendChild(document.createTextNode(o[1])); optBox.appendChild(l);
      });
    }
  };

  go.onclick = function(){
    go.disabled = cancel.disabled = true; st.className = 'status';
    var tagList = tags.value.split(',').map(function(t){ return t.trim(); }).filter(Boolean);
    var base = Date.now().toString(36), done = [], i = 0;
    function next(){
      if (i >= files.length) return Promise.resolve();
      st.textContent = 'Uploading picture ' + (i + 1) + ' of ' + files.length + '...';
      var k = i++;
      return prep(files[k]).then(function(p){
        var path = 'images/' + base + '-' + (k + 1) + '.jpg';
        return gh('PUT', '/contents/' + path, { message: 'Add picture', content: p.b64 }).then(function(){
          done.push({ path: path, w: p.w, h: p.h, blobUrl: p.blobUrl });
        });
      }).then(next);
    }
    next().then(function(){
      st.textContent = 'Saving post...';
      var date = new Date().toISOString(), t = title.value.trim(), posts = [];
      function mk(group, n){
        return { id: 'p' + base + '-' + n, title: t, date: new Date(Date.now() - n).toISOString(), tags: tagList,
          images: group.map(function(d){ return { src: d.path, w: d.w, h: d.h }; }) };
      }
      if (mode === 'one' || done.length === 1) posts = [mk(done, 0)];
      else posts = done.map(function(d, n){ return mk([d], n); });
      return savePosts(function(data){ data.posts = (data.posts || []).concat(posts); }, 'Add post').then(function(){
        var R = window.RXM;
        posts.forEach(function(p){
          var local = JSON.parse(JSON.stringify(p));
          local._paths = p.images.map(function(im){ return im.src; });
          local.images.forEach(function(im, n){ var d = done.filter(function(x){ return x.path === im.src; })[0]; if (d) im.src = d.blobUrl; });
          R.S.posts.unshift(local);
        });
        R.buildTags(); R.applyFilter();
        m.close();
        toast('Uploaded. It shows for everyone in about a minute.');
      });
    }).catch(function(e){
      st.className = 'status err'; st.textContent = niceError(e); go.disabled = cancel.disabled = false;
    });
  };
}

function toast(msg){
  var t = h('div', 'modal'), s = h('div', 'sheet'); s.style.textAlign = 'center'; s.appendChild(h('p', '', msg)); t.appendChild(s);
  t.addEventListener('click', function(){ t.remove(); }); document.body.appendChild(t);
  setTimeout(function(){ if (t.parentNode) t.remove(); }, 3500);
}

/* ---------- floating + button ---------- */
function refreshFab(){
  var f = $('#fab');
  if (enabled() && !f) {
    f = h('button', 'fab'); f.id = 'fab'; f.type = 'button'; f.setAttribute('aria-label', 'Upload pictures');
    f.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>';
    f.onclick = uploadDialog; document.body.appendChild(f);
  } else if (!enabled() && f) { f.remove(); }
  var ol = $('#owner-link'); if (ol) ol.textContent = enabled() ? 'Owner (signed in)' : 'Owner';
}
$('#owner-link').addEventListener('click', function(e){ e.preventDefault(); setupDialog(); });
refreshFab();

/* ---------- delete (shown on a post, owner only) ---------- */
function removePost(p){
  if (!confirm('Delete this post and its pictures from the site?')) return;
  var paths = p._paths || p.images.map(function(im){ return decodeURI(im.src); });
  savePosts(function(data){ data.posts = (data.posts || []).filter(function(x){ return x.id !== p.id; }); }, 'Delete post')
    .then(function(){
      return paths.reduce(function(chain, path){
        return chain.then(function(){
          return gh('GET', '/contents/' + path).then(function(f){ return gh('DELETE', '/contents/' + path, { message: 'Delete picture', sha: f.sha }); }).catch(function(){});
        });
      }, Promise.resolve());
    }).then(function(){
      var R = window.RXM; R.S.posts = R.S.posts.filter(function(x){ return x.id !== p.id; });
      location.hash = ''; R.buildTags(); R.applyFilter();
    }).catch(function(e){ alert(niceError(e)); });
}

window.RXMAdmin = {
  enabled: enabled,
  onView: function(p, meta){
    if (!enabled()) return;
    var b = h('button', 'heart'); b.type = 'button'; b.setAttribute('aria-label', 'Delete post');
    b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';
    b.onclick = function(){ removePost(p); };
    meta.appendChild(b);
  }
};
})();
