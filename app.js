/* ES5, no dependencies, for old tablet browsers. */
(function () {
  var app = document.getElementById('app');
  var index = null;
  var PAGE = 50;

  // Authenticated Supabase REST call; refreshes an expired session once.
  function api(path, cb, retried, method, body) {
    var sess = loadSession();
    if (!sess) return cb(true);
    sb(method || 'GET', path, body || null, sess.access_token, function (status, data) {
      if (status >= 200 && status < 300) return cb(null, data);
      if (status === 401 && !retried) {
        return checkSession(function (ok) {
          if (ok) return api(path, cb, true, method, body);
          authed = false; setLogout(false); showLogin();
        });
      }
      cb(true);
    });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function clear() { while (app.firstChild) app.removeChild(app.firstChild); }
  function msg(t) { clear(); app.appendChild(el('p', 'msg', t)); }

  /* ---------- list ---------- */
  function loadIndex(cb) {
    if (index) return cb(null);
    api('/rest/v1/recipes?select=id,title&order=title&limit=1000', function (err, data) {
      if (err) return cb(true);
      index = [];
      for (var i = 0; i < data.length; i++) index.push({ id: data[i].id, t: data[i].title, n: data[i].title.toLowerCase() });
      cb(null);
    });
  }

  function showList() {
    document.title = 'Oppskrifter';
    if (!index) {
      msg('Laster …');
      return loadIndex(function (err) { if (err) msg('Kunne ikke laste oppskrifter.'); else showList(); });
    }
    clear();
    var q = el('input');
    q.id = 'q'; q.type = 'search'; q.placeholder = 'Søk i ' + index.length + ' oppskrifter';
    q.setAttribute('autocomplete', 'off');
    var count = el('p', 'count');
    var list = el('ul', 'list');
    var more = el('button', 'more', 'Vis flere');
    more.type = 'button';
    var row = el('div', 'searchrow');
    var tog = el('button', 'tog', '▾');
    tog.type = 'button';
    tog.setAttribute('aria-label', 'Søk på ingredienser');
    row.appendChild(q); row.appendChild(tog);
    var q2 = el('input');
    q2.id = 'q2'; q2.type = 'search'; q2.placeholder = 'Ingredienser, kommaseparert (f.eks. kylling, ris)';
    q2.setAttribute('autocomplete', 'off');
    q2.style.display = 'none';
    app.appendChild(row); app.appendChild(q2); app.appendChild(count); app.appendChild(list); app.appendChild(more);

    var matches = [], shown = 0, timer, timer2, ingIds = null, seq = 0;

    tog.onclick = function () {
      var open = q2.style.display === 'none';
      q2.style.display = open ? 'block' : 'none';
      tog.textContent = open ? '▴' : '▾';
      if (open) q2.focus(); else { q2.value = ''; ingIds = null; filter(); }
    };

    // Ingredient search runs in the database: every listed ingredient must appear in the recipe.
    function searchIngredients() {
      var terms = q2.value.split(',').map(function (t) {
        return t.replace(/[,()*%_"\\]/g, ' ').replace(/^\s+|\s+$/g, '').toLowerCase();
      }).filter(function (t) { return t; });
      var mine = ++seq;
      if (!terms.length) { ingIds = null; return filter(); }
      var conds = terms.map(function (t) { return 'ingredients_text.ilike.*' + encodeURIComponent(t) + '*'; });
      api('/rest/v1/recipes?select=id&limit=1000&and=(' + conds.join(',') + ')', function (err, rows) {
        if (mine !== seq) return;
        if (err) { count.textContent = 'Kunne ikke søke på ingredienser.'; return; }
        ingIds = {};
        for (var i = 0; i < rows.length; i++) ingIds[rows[i].id] = true;
        filter();
      });
    }
    q2.oninput = function () { clearTimeout(timer2); timer2 = setTimeout(searchIngredients, 400); };

    function render(reset) {
      if (reset) { list.innerHTML = ''; shown = 0; }
      var frag = document.createDocumentFragment();
      var end = Math.min(shown + PAGE, matches.length);
      for (; shown < end; shown++) {
        var li = el('li'), a = el('a', null, matches[shown].t);
        a.href = '#r/' + matches[shown].id;
        li.appendChild(a); frag.appendChild(li);
      }
      list.appendChild(frag);
      more.style.display = shown < matches.length ? 'block' : 'none';
      count.textContent = matches.length + ' oppskrifter';
    }

    function filter() {
      var words = q.value.toLowerCase().split(/\s+/), i, j, ok;
      matches = [];
      for (i = 0; i < index.length; i++) {
        ok = true;
        for (j = 0; j < words.length; j++) {
          if (words[j] && index[i].n.indexOf(words[j]) < 0) { ok = false; break; }
        }
        if (ok && (!ingIds || ingIds[index[i].id])) matches.push(index[i]);
      }
      render(true);
    }

    q.oninput = function () { clearTimeout(timer); timer = setTimeout(filter, 150); };
    more.onclick = function () { render(false); };
    filter();
  }

  /* ---------- recipe ---------- */
  function hasKids(r) {
    var a = (r.prep_day || []).concat(r.eat_day || []), i, j;
    for (i = 0; i < a.length; i++)
      for (j = 0; j < a[i].steps.length; j++) if (a[i].steps[j].kids) return true;
    return !!r.barnevennlig;
  }

  function steps(card, title, groups) {
    if (!groups || !groups.length) return;
    card.appendChild(el('h2', null, title));
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (g.group) card.appendChild(el('h3', null, g.group));
      var ol = el('ol');
      for (var j = 0; j < g.steps.length; j++) {
        var li = el('li', null, g.steps[j].text);
        if (g.steps[j].kids) li.appendChild(el('div', 'kid', 'Barn: ' + g.steps[j].kids));
        ol.appendChild(li);
      }
      card.appendChild(ol);
    }
  }

  function showRecipe(id) {
    msg('Laster …');
    api('/rest/v1/recipes?select=data&id=eq.' + id, function (err, rows) {
      if (err || !rows.length) return msg('Fant ikke oppskriften.');
      var r = rows[0].data;
      document.title = r.title;
      clear();
      var back = el('a', 'back', '← Alle oppskrifter');
      back.href = '#';
      app.appendChild(back);

      var card = el('div', 'card');
      card.appendChild(el('h1', null, r.title));

      var img = null;
      if (r.image) {
        img = el('img', 'img');
        img.alt = r.title;
        img.src = r.image;
        card.appendChild(img);
      }

      var tools = el('div', 'tools');
      if (hasKids(r)) {
        var kb = el('button', null, 'Barnevennlig');
        kb.type = 'button';
        kb.onclick = function () {
          var on = card.className.indexOf('kids') < 0;
          card.className = on ? 'card kids' : 'card';
          kb.className = on ? 'on' : '';
          if (img && r.kid_friendly_image) img.src = on ? r.kid_friendly_image : r.image;
        };
        tools.appendChild(kb);
      }
      var fb = el('button', null, '☆ Favoritt');
      fb.type = 'button';
      fb.disabled = true;
      var isFav = false;
      function paintFav() { fb.textContent = (isFav ? '★' : '☆') + ' Favoritt'; fb.className = isFav ? 'on' : ''; }
      api('/rest/v1/favorites?select=recipe_id&recipe_id=eq.' + r.id, function (err, rows) {
        if (err) return;
        isFav = rows.length > 0; paintFav(); fb.disabled = false;
      });
      fb.onclick = function () {
        fb.disabled = true;
        var done = function (err) {
          fb.disabled = false;
          if (!err) { isFav = !isFav; paintFav(); }
        };
        if (isFav) api('/rest/v1/favorites?recipe_id=eq.' + r.id, done, false, 'DELETE');
        else api('/rest/v1/favorites', done, false, 'POST', { recipe_id: r.id });
      };
      tools.appendChild(fb);
      var pb = el('button', null, 'Skriv ut');
      pb.type = 'button';
      pb.onclick = function () { window.print(); };
      tools.appendChild(pb);
      card.appendChild(tools);

      if (r.servings) {
        var meta = el('div', 'meta');
        meta.appendChild(el('b', null, 'Porsjoner: '));
        meta.appendChild(document.createTextNode(r.servings));
        card.appendChild(meta);
      }

      if (r.tidshack) {
        var h = el('div', 'hack');
        h.appendChild(el('b', null, 'Tidshack: '));
        h.appendChild(document.createTextNode(r.tidshack));
        card.appendChild(h);
      }
      if (r.barnevennlig) {
        var k = el('div', 'hack kid');
        k.appendChild(el('b', null, 'Barnevennlig: '));
        k.appendChild(document.createTextNode(r.barnevennlig));
        card.appendChild(k);
      }

      if (r.ingredients) {
        card.appendChild(el('h2', null, 'Ingredienser'));
        for (var i = 0; i < r.ingredients.length; i++) {
          var g = r.ingredients[i];
          if (g.group && (r.ingredients.length > 1 || g.group !== r.title)) card.appendChild(el('h3', null, g.group));
          var ul = el('ul', 'ing');
          for (var j = 0; j < g.items.length; j++) {
            var it = g.items[j];
            var li = el('li'), lb = el('label'), cb = el('input');
            cb.type = 'checkbox';
            lb.appendChild(cb);
            lb.appendChild(el('span', null, it.text));
            if (it.kids_swap) lb.appendChild(el('span', 'kid', ' (barn: ' + it.kids_swap + ')'));
            li.appendChild(lb);
            ul.appendChild(li);
          }
          card.appendChild(ul);
        }
      }

      if (r.equipment) {
        card.appendChild(el('h2', null, 'Utstyr'));
        var eq = el('ul');
        for (var e = 0; e < r.equipment.length; e++) eq.appendChild(el('li', null, r.equipment[e]));
        card.appendChild(eq);
      }

      steps(card, 'Forberedelse', r.prep_day);
      steps(card, 'Fremgangsmåte', r.eat_day);

      if (r.other_instructions) {
        card.appendChild(el('h2', null, 'Annet'));
        var ou = el('ul');
        for (var o = 0; o < r.other_instructions.length; o++) ou.appendChild(el('li', null, r.other_instructions[o]));
        card.appendChild(ou);
      }

      if (r.notes) {
        card.appendChild(el('h2', null, 'Notater'));
        card.appendChild(el('p', null, r.notes));
      }

      if (r.url) {
        var src = el('div', 'src', 'Kilde: ');
        var a = el('a', null, 'smudfood.no');
        a.href = r.url; a.target = '_blank'; a.rel = 'noopener';
        src.appendChild(a);
        card.appendChild(src);
      }
      app.appendChild(card);
      window.scrollTo(0, 0);
    });
  }

  /* ---------- auth (Supabase magic link, plain REST) ---------- */
  var SB_URL = 'https://snwxccrpxibtfdncyskm.supabase.co';
  var SB_KEY = 'sb_publishable_J6DX7tfzkZQR0HtLg57vlw_Dp5KzGz-';
  var KEY = 'sb_session';

  function sb(method, path, body, token, cb) {
    var x = new XMLHttpRequest();
    x.open(method, SB_URL + path, true);
    x.setRequestHeader('apikey', SB_KEY);
    x.setRequestHeader('Authorization', 'Bearer ' + (token || SB_KEY));
    if (body) x.setRequestHeader('Content-Type', 'application/json');
    if (method === 'POST' && path.indexOf('/rest/') === 0) x.setRequestHeader('Prefer', 'resolution=ignore-duplicates,return=minimal');
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      var data = null;
      try { data = JSON.parse(x.responseText); } catch (e) { /* empty body */ }
      cb(x.status, data);
    };
    x.send(body ? JSON.stringify(body) : null);
  }

  function saveSession(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }
  function loadSession() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function dropSession() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

  // The magic link returns to the site with the tokens in the URL hash.
  function takeTokensFromHash() {
    if (location.hash.indexOf('access_token=') < 0) return false;
    var parts = location.hash.replace(/^#/, '').split('&'), o = {}, i, kv;
    for (i = 0; i < parts.length; i++) {
      kv = parts[i].split('=');
      o[kv[0]] = decodeURIComponent(kv[1] || '');
    }
    if (!o.access_token) return false;
    saveSession({ access_token: o.access_token, refresh_token: o.refresh_token });
    history.replaceState ? history.replaceState(null, '', location.pathname + location.search) : (location.hash = '');
    return true;
  }

  // cb(true) when the stored session is valid (refreshing it if needed)
  function checkSession(cb) {
    var s = loadSession();
    if (!s) return cb(false);
    sb('GET', '/auth/v1/user', null, s.access_token, function (status) {
      if (status === 200) return cb(true);
      if (!s.refresh_token) { dropSession(); return cb(false); }
      sb('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh_token }, null, function (st, d) {
        if (st === 200 && d && d.access_token) {
          saveSession({ access_token: d.access_token, refresh_token: d.refresh_token });
          cb(true);
        } else if (st >= 400 && st < 500) { dropSession(); cb(false); }
        else cb(true); // network/server trouble: don't lock the user out
      });
    });
  }

  function showLogin(note) {
    document.title = 'Logg inn';
    clear();
    var form = el('form', 'card login');
    form.appendChild(el('h1', null, 'Logg inn'));
    form.appendChild(el('p', null, 'Skriv inn e-postadressen din, så sender vi en kode og en innloggingslenke.'));
    var email = el('input');
    email.type = 'email'; email.required = true; email.placeholder = 'e-post';
    email.setAttribute('autocomplete', 'email');
    var btn = el('button', 'more', 'Send lenke');
    btn.type = 'submit';
    var status = el('p', 'msg', note || '');
    var code = el('input');
    code.type = 'text'; code.placeholder = 'kode fra e-posten';
    code.setAttribute('inputmode', 'numeric');
    code.setAttribute('autocomplete', 'one-time-code');
    code.style.display = 'none';
    var vbtn = el('button', 'more', 'Logg inn med kode');
    vbtn.type = 'button';
    vbtn.style.display = 'none';
    form.appendChild(email); form.appendChild(btn); form.appendChild(status);
    form.appendChild(code); form.appendChild(vbtn);
    vbtn.onclick = function () {
      var token = code.value.replace(/\s+/g, '');
      if (!token) return;
      vbtn.disabled = true;
      sb('POST', '/auth/v1/verify', { type: 'email', email: email.value, token: token }, null, function (st, d) {
        vbtn.disabled = false;
        if (st === 200 && d && d.access_token) {
          saveSession({ access_token: d.access_token, refresh_token: d.refresh_token });
          authed = true; setLogout(true); route();
        } else status.textContent = 'Feil eller utløpt kode. Prøv igjen.';
      });
    };
    form.onsubmit = function () {
      btn.disabled = true;
      status.textContent = 'Sender …';
      var redirect = location.origin + location.pathname;
      sb('POST', '/auth/v1/otp?redirect_to=' + encodeURIComponent(redirect),
        { email: email.value, create_user: false }, null, function (st) {
          btn.disabled = false;
          if (st === 200) { code.style.display = 'block'; vbtn.style.display = 'block'; }
          status.textContent = st === 200 ? 'Sjekk e-posten din. Skriv inn koden under, eller trykk på lenken.'
            : st === 429 ? 'For mange forsøk. Vent litt og prøv igjen.'
            : 'Kunne ikke sende lenke. Er e-posten registrert?';
        });
      return false;
    };
    app.appendChild(form);
  }

  function setLogout(on) {
    var h = document.getElementById('logout');
    if (h) h.style.display = on ? 'inline' : 'none';
    document.getElementById('tabs').style.display = on ? 'block' : 'none';
  }

  /* ---------- AI recipe generator (OpenRouter) ---------- */
  var PAT_KEY = 'or_key', MODEL_KEY = 'or_model';
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* ignore */ } }

  var FALLBACK_PROMPT = 'Du er en kokk. Svar på norsk i ren tekst uten markdown med tittel, porsjoner, ingredienser og nummererte steg. Lag en rask, sunn og familievennlig oppskrift med ingredienser fra norske supermarkeder.';

  function showAI() {
    document.title = 'Lag oppskrift';
    clear();
    var card = el('div', 'card ai');
    card.appendChild(el('h1', null, 'Lag oppskrift med AI'));

    card.appendChild(el('h2', null, 'OpenRouter API-nøkkel'));
    var pat = el('input');
    pat.type = 'password'; pat.placeholder = 'sk-or-…';
    pat.setAttribute('autocomplete', 'off');
    pat.value = lsGet(PAT_KEY);
    var saved = el('p', 'count', pat.value ? 'Nøkkel er lagret på denne enheten.' : 'Ingen nøkkel lagret.');
    var save = el('button', 'more', 'Lagre nøkkel');
    save.type = 'button';
    var forget = el('button', 'more', 'Fjern nøkkel');
    forget.type = 'button';
    save.onclick = function () {
      lsSet(PAT_KEY, pat.value.replace(/\s+/g, ''));
      saved.textContent = pat.value ? 'Nøkkel lagret på denne enheten.' : 'Ingen nøkkel lagret.';
    };
    forget.onclick = function () { lsSet(PAT_KEY, ''); pat.value = ''; saved.textContent = 'Nøkkel fjernet.'; };
    card.appendChild(pat); card.appendChild(saved); card.appendChild(save); card.appendChild(forget);

    card.appendChild(el('h2', null, 'Ingredienser'));
    var ing = el('textarea');
    ing.rows = 4; ing.placeholder = 'kylling, ris, brokkoli, soyasaus';
    var model = el('input');
    model.type = 'text'; model.value = lsGet(MODEL_KEY) || 'openai/gpt-4o-mini';
    model.setAttribute('aria-label', 'Modell');
    var go = el('button', 'more', 'Lag oppskrift');
    go.type = 'button';
    var again = el('button', 'more', 'Lag en ny oppskrift');
    again.type = 'button';
    again.style.display = 'none';
    var out = el('div', 'airesult');
    var seen = []; // titles of earlier suggestions, so a retry gives something different
    card.appendChild(ing);
    card.appendChild(el('p', 'count', 'Modell:'));
    card.appendChild(model); card.appendChild(go); card.appendChild(again); card.appendChild(out);

    function run() {
      var token = lsGet(PAT_KEY) || pat.value.replace(/\s+/g, '');
      var list = ing.value.split(/[,;\n]+/), items = [], i;
      for (i = 0; i < list.length; i++) { var t = list[i].replace(/^\s+|\s+$/g, ''); if (t) items.push(t); }
      if (!token) { out.textContent = 'Lagre en OpenRouter-nøkkel først.'; return; }
      if (!items.length) { out.textContent = 'Skriv inn minst én ingrediens.'; return; }
      lsSet(MODEL_KEY, model.value);
      go.disabled = true; again.disabled = true;
      out.textContent = 'Lager oppskrift …';
      // prompt.txt is editable without touching the code
      var p = new XMLHttpRequest();
      p.open('GET', 'prompt.txt?v=' + new Date().getTime(), true);
      p.onreadystatechange = function () {
        if (p.readyState !== 4) return;
        send(p.status === 200 && p.responseText ? p.responseText : FALLBACK_PROMPT);
      };
      p.send();

      function send(systemPrompt) {
        var x = new XMLHttpRequest();
        x.open('POST', 'https://openrouter.ai/api/v1/chat/completions', true);
        x.setRequestHeader('Authorization', 'Bearer ' + token);
        x.setRequestHeader('Content-Type', 'application/json');
        x.timeout = 90000;
        function fail(m) { go.disabled = false; again.disabled = false; out.textContent = m; }
        x.ontimeout = function () { fail('Tok for lang tid. Prøv igjen.'); };
        x.onerror = function () { fail('Ingen kontakt med OpenRouter (sjekk nettverket).'); };
        x.onload = function () {
          var d = null;
          try { d = JSON.parse(x.responseText); } catch (e) { /* not json */ }
          go.disabled = false; again.disabled = false;
          if (x.status === 200 && d && d.choices && d.choices[0]) {
            var text = d.choices[0].message.content;
            out.textContent = text;
            seen.push(text.replace(/^\s+/, '').split('\n')[0]);
            again.style.display = 'block';
            return;
          }
          var detail = d && d.error && d.error.message ? ' ' + d.error.message : '';
          fail(x.status === 401 ? 'Ugyldig nøkkel.'
            : x.status === 402 ? 'Ikke nok kreditt på OpenRouter-kontoen.'
            : x.status === 429 ? 'For mange forespørsler. Vent litt og prøv igjen.'
            : 'Feil fra OpenRouter (' + x.status + ').' + detail);
        };
        x.send(JSON.stringify({
          model: model.value,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: 'Lag en oppskrift med disse ingrediensene: ' + items.join(', ') +
              (seen.length ? '. Jeg har allerede fått disse forslagene og liker dem ikke: ' + seen.join('; ') +
                '. Lag noe helt annet (annen type rett, gjerne annet kjøkken).' : '') }
          ]
        }));
      }
    }
    go.onclick = function () { seen = []; again.style.display = 'none'; run(); };
    again.onclick = run;
    app.appendChild(card);
  }

  /* ---------- favourites ---------- */
  function showFavs() {
    document.title = 'Favoritter';
    msg('Laster …');
    api('/rest/v1/favorites?select=recipe_id,recipes(title)&order=created_at.desc', function (err, rows) {
      if (err) return msg('Kunne ikke laste favoritter.');
      clear();
      if (!rows.length) return msg('Ingen favoritter ennå. Trykk «☆ Favoritt» på en oppskrift.');
      var list = el('ul', 'list');
      for (var i = 0; i < rows.length; i++) {
        (function (row) {
          var li = el('li', 'fav'), a = el('a', null, row.recipes ? row.recipes.title : '(oppskrift)');
          a.href = '#r/' + row.recipe_id;
          var rm = el('button', 'rm', 'Fjern');
          rm.type = 'button';
          rm.onclick = function () {
            rm.disabled = true;
            api('/rest/v1/favorites?recipe_id=eq.' + row.recipe_id, function (e) {
              if (e) { rm.disabled = false; return; }
              list.removeChild(li);
              if (!list.firstChild) showFavs();
            }, false, 'DELETE');
          };
          li.appendChild(a); li.appendChild(rm); list.appendChild(li);
        })(rows[i]);
      }
      app.appendChild(list);
    });
  }

  /* ---------- planner (saved in this browser only) ---------- */
  var PLAN_KEY = 'meal_plan';
  var DAYS = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
  var UNITS = { gr: 'gr', gram: 'gr', g: 'gr', kg: 'kg', dl: 'dl', l: 'l', liter: 'l', ml: 'ml', cl: 'cl', ss: 'ss', ts: 'ts',
    stk: 'stk', pk: 'pk', pakke: 'pakke', boks: 'boks', bunt: 'bunt', klype: 'klype', never: 'never', neve: 'neve',
    skiver: 'skiver', skive: 'skiver', fedd: 'fedd', cm: 'cm', potte: 'potte', pose: 'pose', glass: 'glass' };
  var FRACS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
  var ingCache = {}; // recipe id -> ingredient groups

  function loadPlan() {
    try {
      var p = JSON.parse(localStorage.getItem(PLAN_KEY));
      if (p && p.plan) return p;
    } catch (e) { /* none saved */ }
    return { days: 7, plan: {} };
  }
  function savePlan(p) { try { localStorage.setItem(PLAN_KEY, JSON.stringify(p)); } catch (e) { /* private mode */ } }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function fmtNum(n) {
    return (Math.round(n * 100) / 100).toString().replace('.', ',');
  }

  // "1 1/2 dl melk" -> { qty: 1.5, unit: 'dl', name: 'melk' }, or null if there is no usable amount
  function parseIngredient(text) {
    var m = /^\s*(?:(\d+)\s+)?(\d+)\/(\d+)\s+(.*)$/.exec(text), qty, rest;
    if (m) {
      qty = (m[1] ? +m[1] : 0) + (+m[2]) / (+m[3]);
      rest = m[4];
    } else {
      m = /^\s*(\d+(?:[.,]\d+)?)?\s*([½¼¾⅓⅔])?\s*(.*)$/.exec(text);
      if (!m || (!m[1] && !m[2])) return null;
      qty = (m[1] ? parseFloat(m[1].replace(',', '.')) : 0) + (m[2] ? FRACS[m[2]] : 0);
      rest = m[3];
    }
    if (!rest || /^[-–]\s*\d/.test(rest)) return null; // ranges like "2-3 stk"
    var unit = '', w = /^(\S+)\s+(.+)$/.exec(rest);
    if (w && UNITS[w[1].toLowerCase().replace(/\.$/, '')]) { unit = UNITS[w[1].toLowerCase().replace(/\.$/, '')]; rest = w[2]; }
    if (unit === 'kg') { qty *= 1000; unit = 'gr'; }
    else if (unit === 'l') { qty *= 10; unit = 'dl'; }
    else if (unit === 'ml') { qty /= 100; unit = 'dl'; }
    else if (unit === 'cl') { qty /= 10; unit = 'dl'; }
    return { qty: qty, unit: unit, name: rest.replace(/^\s+|\s+$/g, '') };
  }

  function fmtAmount(qty, unit) {
    if (unit === 'gr' && qty >= 1000) return fmtNum(qty / 1000) + ' kg';
    if (unit === 'dl' && qty >= 10) return fmtNum(qty / 10) + ' l';
    return fmtNum(qty) + (unit ? ' ' + unit : '');
  }

  // Sum the same ingredient (same name and unit) across all planned recipes.
  function combine(ids) {
    var map = {}, order = [], i, g, k, it, p, key;
    for (i = 0; i < ids.length; i++) {
      var groups = ingCache[ids[i]] || [];
      for (g = 0; g < groups.length; g++) {
        for (k = 0; k < groups[g].items.length; k++) {
          it = groups[g].items[k].text;
          p = parseIngredient(it);
          key = p ? p.unit + '|' + p.name.split(',')[0].toLowerCase() : 'raw|' + it.toLowerCase();
          if (!map[key]) { map[key] = { name: p ? p.name : it, unit: p ? p.unit : '', qty: 0, n: 0, raw: !p }; order.push(key); }
          map[key].n++;
          if (p) map[key].qty += p.qty;
        }
      }
    }
    var out = [];
    for (i = 0; i < order.length; i++) {
      var e = map[order[i]];
      out.push({ sort: e.name.toLowerCase(), text: e.raw ? e.name + (e.n > 1 ? ' (×' + e.n + ')' : '') : fmtAmount(e.qty, e.unit) + ' ' + e.name });
    }
    out.sort(function (a, b) { return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0; });
    return out;
  }

  var ingOpen = false;

  function showPlan() {
    document.title = 'Planlegger';
    msg('Laster …');
    loadIndex(function (err) {
      if (err) return msg('Kunne ikke laste oppskrifter.');
      renderPlan();
    });
  }

  function renderPlan() {
    var state = loadPlan(), days = Math.max(1, Math.min(31, state.days || 7));
    var titles = {}, i;
    for (i = 0; i < index.length; i++) titles[index[i].id] = index[i].t;
    clear();

    var top = el('div', 'card');
    top.appendChild(el('h1', null, 'Planlegger'));
    var dl = el('label', null, 'Antall dager: ');
    var dn = el('input');
    dn.type = 'number'; dn.min = 1; dn.max = 31; dn.value = days;
    dn.className = 'daysnum';
    dn.onchange = function () {
      var n = parseInt(dn.value, 10);
      if (n >= 1 && n <= 31) { state.days = n; savePlan(state); renderPlan(); }
    };
    dl.appendChild(dn);
    top.appendChild(dl);
    top.appendChild(el('p', 'count', 'Planen lagres bare i denne nettleseren.'));
    app.appendChild(top);

    var ids = [], today = new Date(), d, key, list, j;
    for (i = 0; i < days; i++) {
      d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      key = isoDate(d);
      (function (key, d) {
        var box = el('div', 'card day');
        box.appendChild(el('h2', null, DAYS[d.getDay()] + ' ' + d.getDate() + '. ' + MONTHS[d.getMonth()]));
        var items = state.plan[key] || [];
        var ul = el('ul', 'list');
        for (var j = 0; j < items.length; j++) {
          ids.push(items[j]);
          (function (idx, rid) {
            var li = el('li', 'fav'), a = el('a', null, titles[rid] || '(ukjent oppskrift)');
            a.href = '#r/' + rid;
            var rm = el('button', 'rm', 'Fjern');
            rm.type = 'button';
            rm.onclick = function () {
              var p = loadPlan();
              p.plan[key].splice(idx, 1);
              if (!p.plan[key].length) delete p.plan[key];
              savePlan(p); renderPlan();
            };
            li.appendChild(a); li.appendChild(rm); ul.appendChild(li);
          })(j, items[j]);
        }
        if (items.length) box.appendChild(ul);

        var add = el('button', 'more', '+ Legg til oppskrift');
        add.type = 'button';
        var pick = el('div', 'pick');
        pick.style.display = 'none';
        var s = el('input');
        s.type = 'search'; s.placeholder = 'Søk etter oppskrift';
        s.setAttribute('autocomplete', 'off');
        var res = el('ul', 'list');
        pick.appendChild(s); pick.appendChild(res);
        add.onclick = function () {
          var open = pick.style.display === 'none';
          pick.style.display = open ? 'block' : 'none';
          if (open) s.focus();
        };
        s.oninput = function () {
          res.innerHTML = '';
          var words = s.value.toLowerCase().split(/\s+/), found = 0, a, ok, w;
          if (!s.value.replace(/\s+/g, '')) return;
          for (var n = 0; n < index.length && found < 8; n++) {
            ok = true;
            for (w = 0; w < words.length; w++) if (words[w] && index[n].n.indexOf(words[w]) < 0) { ok = false; break; }
            if (!ok) continue;
            found++;
            (function (rec) {
              var li = el('li'), b = el('a', null, rec.t);
              b.href = '#';
              b.onclick = function () {
                var p = loadPlan();
                (p.plan[key] = p.plan[key] || []).push(rec.id);
                savePlan(p); renderPlan();
                return false;
              };
              li.appendChild(b); res.appendChild(li);
            })(index[n]);
          }
        };
        box.appendChild(add); box.appendChild(pick);
        app.appendChild(box);
      })(key, d);
    }

    // Shopping list for the days shown, collapsed by default
    var shop = el('div', 'card');
    var head = el('button', 'more', (ingOpen ? '▴' : '▾') + ' Ingredienser');
    head.type = 'button';
    var body = el('div');
    body.style.display = ingOpen ? 'block' : 'none';
    head.onclick = function () {
      ingOpen = !ingOpen;
      body.style.display = ingOpen ? 'block' : 'none';
      head.textContent = (ingOpen ? '▴' : '▾') + ' Ingredienser' + head.suffix;
    };
    head.suffix = '';
    shop.appendChild(head); shop.appendChild(body);
    app.appendChild(shop);

    if (!ids.length) { body.appendChild(el('p', 'count', 'Legg til oppskrifter for å se ingredienser.')); return; }
    var missing = [], seen = {};
    for (i = 0; i < ids.length; i++) if (!ingCache[ids[i]] && !seen[ids[i]]) { seen[ids[i]] = 1; missing.push(ids[i]); }

    function fill() {
      var items = combine(ids), ul = el('ul', 'ing');
      for (var n = 0; n < items.length; n++) {
        var li = el('li'), lb = el('label'), cb = el('input');
        cb.type = 'checkbox';
        lb.appendChild(cb); lb.appendChild(el('span', null, items[n].text));
        li.appendChild(lb); ul.appendChild(li);
      }
      body.innerHTML = '';
      body.appendChild(el('p', 'count', items.length + ' ingredienser fra ' + ids.length + ' oppskrifter'));
      body.appendChild(ul);
      head.suffix = ' (' + items.length + ')';
      head.textContent = (ingOpen ? '▴' : '▾') + ' Ingredienser' + head.suffix;
    }

    if (!missing.length) return fill();
    body.appendChild(el('p', 'count', 'Laster ingredienser …'));
    api('/rest/v1/recipes?select=id,ingredients:data->ingredients&id=in.(' + missing.join(',') + ')', function (err, rows) {
      if (err) { body.innerHTML = ''; body.appendChild(el('p', 'count', 'Kunne ikke laste ingredienser.')); return; }
      for (var n = 0; n < rows.length; n++) ingCache[rows[n].id] = rows[n].ingredients || [];
      if (document.getElementById('tab-plan').className === 'on') fill();
    });
  }

  /* ---------- router ---------- */
  var authed = false;
  function route() {
    if (!authed) return;
    var m = /^#r\/(\d+)$/.exec(location.hash), isAI = location.hash === '#ai', isFav = location.hash === '#fav', isPlan = location.hash === '#plan';
    document.getElementById('tab-list').className = isAI || isFav || isPlan ? '' : 'on';
    document.getElementById('tab-plan').className = isPlan ? 'on' : '';
    document.getElementById('tab-fav').className = isFav ? 'on' : '';
    document.getElementById('tab-ai').className = isAI ? 'on' : '';
    if (isAI) showAI(); else if (isFav) showFavs(); else if (isPlan) showPlan(); else if (m) showRecipe(m[1]); else showList();
  }
  window.onhashchange = route;

  document.getElementById('logout').onclick = function () {
    dropSession(); authed = false; setLogout(false); location.hash = ''; showLogin();
    return false;
  };

  takeTokensFromHash();
  msg('Laster …');
  checkSession(function (ok) {
    authed = ok;
    setLogout(ok);
    if (ok) route(); else showLogin();
  });
})();
