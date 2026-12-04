/* ES5, no dependencies, for old tablet browsers. */
(function () {
  var app = document.getElementById('app');
  var index = null;
  var PAGE = 50;

  function get(url, cb) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true);
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status === 200 || (x.status === 0 && x.responseText)) {
        var data;
        try { data = JSON.parse(x.responseText); } catch (e) { return cb(true); }
        return cb(null, data);
      }
      cb(true);
    };
    x.send();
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
  function showList() {
    document.title = 'Oppskrifter';
    if (!index) {
      msg('Laster …');
      return get('data/index.json', function (err, data) {
        if (err) return msg('Kunne ikke laste oppskrifter.');
        index = data;
        for (var i = 0; i < index.length; i++) index[i].n = index[i].t.toLowerCase();
        showList();
      });
    }
    clear();
    var q = el('input');
    q.id = 'q'; q.type = 'search'; q.placeholder = 'Søk i ' + index.length + ' oppskrifter';
    q.setAttribute('autocomplete', 'off');
    var count = el('p', 'count');
    var list = el('ul', 'list');
    var more = el('button', 'more', 'Vis flere');
    more.type = 'button';
    app.appendChild(q); app.appendChild(count); app.appendChild(list); app.appendChild(more);

    var matches = [], shown = 0, timer;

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
        if (ok) matches.push(index[i]);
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
    get('data/r/' + id + '.json', function (err, r) {
      if (err) return msg('Fant ikke oppskriften.');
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

  /* ---------- router ---------- */
  function route() {
    var m = /^#r\/(\d+)$/.exec(location.hash);
    if (m) showRecipe(m[1]); else showList();
  }
  window.onhashchange = route;
  route();
})();
