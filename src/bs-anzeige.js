/* ---------------- Bildschirm-Seite: Anzeige ohne Claude ----------------
   Diese Seite ist eine Kopie der KPI-Seite. Statt aus Claude kommen die Zahlen aus daten.json (verschlüsselt, stündlich neu).
   Hier wird ein schreibgeschützter Ersatz für window.claude gebaut, damit die Statistik genau wie in Claude rechnet und aussieht. */
(function () {
  var PW_KEY = 'bs-passwort', DATEN_URL = 'daten.json', NEU_LADEN_MIN = 10;
  /* Immer die Statistik im Bildschirm-Modus */
  try { window.localStorage.setItem('hub-bildschirm', '1'); } catch (e) { /* ohne Speicher geht es auch */ }
  if (location.hash !== '#statistik') location.hash = 'statistik';
  window.addEventListener('hashchange', function () { if (location.hash !== '#statistik') location.hash = 'statistik'; });

  var daten = null, env = null, hoerer = [], dbFertig, dbPromise = new Promise(function (r) { dbFertig = r; });
  var kopie = function (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); };
  var fehler = function (code) { var e = new Error('nur lesen'); e.code = code || 'unavailable'; return e; };
  var nein = function () { return Promise.reject(fehler('unavailable')); };
  function sammlung(name) {
    if (!daten) return [];
    if (name === 'tage') return Object.keys(daten.tage || {}).map(function (k) { return { id: k, d: daten.tage[k] }; });
    if (name === 'kpis' || name === 'tagebuch') return (daten[name] || []).map(function (x) { return { id: x.id, d: x }; });
    return [];
  }
  function dokument(pfad) {
    if (!daten) return null;
    if (pfad === 'config/allgemein') return daten.config || null;
    if (pfad === 'extern/monday') return daten.monday || null;
    if (pfad === 'extern/fonio') return daten.fonio || null;
    return null;
  }
  var vergleiche = { '==': function (a, b) { return a === b; }, '>=': function (a, b) { return a >= b; }, '<=': function (a, b) { return a <= b; },
    '>': function (a, b) { return a > b; }, '<': function (a, b) { return a < b; }, '!=': function (a, b) { return a !== b; } };
  function abfrage(name, filter) {
    var snap = function () {
      var docs = sammlung(name).filter(function (x) { return filter.every(function (f) { var fn = vergleiche[f[1]]; return fn ? fn((x.d || {})[f[0]], f[2]) : false; }); })
        .map(function (x) { return { id: x.id, exists: true, data: function () { return kopie(x.d); } }; });
      return { docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
    };
    return {
      where: function (feld, op, wert) { return abfrage(name, filter.concat([[feld, op, wert]])); },
      onSnapshot: function (ok) { var h = function () { ok(snap()); }; hoerer.push(h); h(); return function () { hoerer = hoerer.filter(function (x) { return x !== h; }); }; },
      get: function () { return Promise.resolve(snap()); },
      doc: function (id) { return dok(name + '/' + (id || 'neu')); },
    };
  }
  function dok(pfad) {
    var snap = function () { var d = dokument(pfad); return { id: pfad.split('/').pop(), exists: !!d, data: function () { return kopie(d); }, metadata: { fromCache: false } }; };
    return {
      id: pfad.split('/').pop(), path: pfad,
      onSnapshot: function (ok) { var h = function () { ok(snap()); }; hoerer.push(h); h(); return function () { hoerer = hoerer.filter(function (x) { return x !== h; }); }; },
      get: function () { return Promise.resolve(snap()); },
      set: nein, update: nein, delete: nein,
    };
  }
  var DB = { collection: function (n) { return abfrage(n, []); }, doc: dok };
  var USER = { me: function () { return Promise.resolve({ id: 'bildschirm', name: 'Bildschirm', canEdit: false, isOwner: false }); },
    can: function () { return Promise.resolve(false); }, profiles: function () { return Promise.resolve({}); } };
  window.claude = { use: function (name) { return name === 'db' ? dbPromise : name === 'user' ? Promise.resolve(USER) : Promise.resolve(null); } };

  /* ---- Laden, Entschlüsseln, Passwort ---- */
  function el(id) { return document.getElementById(id); }
  function pwHolen() { try { return window.localStorage.getItem(PW_KEY) || ''; } catch (e) { return ''; } }
  function pwMerken(p) { try { window.localStorage.setItem(PW_KEY, p); } catch (e) { /* dann jedes Mal neu eingeben */ } }
  function maske(an, text) {
    var m = el('bs-maske'); if (!m) return;
    m.style.display = an ? 'flex' : 'none';
    if (text !== undefined) el('bs-maske-text').textContent = text;
    if (an) setTimeout(function () { var i = el('bs-pw-feld'); if (i) i.focus(); }, 50);
  }
  function standText(iso) {
    var d = new Date(iso); if (isNaN(d)) return '–';
    return d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) + ' Uhr';
  }
  function plakette() {
    var p = el('bs-stand'); if (!p || !env) return;
    var alt = Date.now() - Date.parse(env.stand) > 3 * 3600 * 1000;
    p.textContent = 'Datenstand: ' + standText(env.stand) + (alt ? ' · älter als 3 Stunden' : '');
    p.className = alt ? 'bs-alt' : '';
  }
  function anwenden(text) {
    daten = JSON.parse(text);
    plakette();
    dbFertig(DB);
    hoerer.slice().forEach(function (h) { try { h(); } catch (e) { /* nächste Runde */ } });
  }
  function versuchen(passwort) {
    return bsEntschluesseln(env, passwort).then(function (text) { pwMerken(passwort); maske(false); anwenden(text); return true; });
  }
  function laden() {
    return fetch(DATEN_URL + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function (neu) {
      if (env && daten && neu.stand === env.stand) { plakette(); return; }
      env = neu;
      var p = pwHolen();
      if (!p) { maske(true, 'Bitte das Passwort für den Bildschirm eingeben.'); return; }
      return versuchen(p).catch(function () { maske(true, 'Das gespeicherte Passwort passt nicht mehr. Bitte das aktuelle eingeben.'); });
    }).catch(function () {
      var p = el('bs-stand'); if (p && !daten) p.textContent = 'Die Zahlen lassen sich gerade nicht laden. Neuer Versuch in 10 Minuten.';
    });
  }
  document.addEventListener('DOMContentLoaded', function () {
    var f = el('bs-form');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = el('bs-pw-feld').value.trim();
      if (!env) { el('bs-maske-text').textContent = 'Die Zahlen sind noch nicht geladen.'; return; }
      el('bs-maske-text').textContent = 'prüfe …';
      versuchen(v).catch(function () { el('bs-maske-text').textContent = 'Das Passwort stimmt nicht.'; });
    });
    laden();
    setInterval(laden, NEU_LADEN_MIN * 60 * 1000);
    /* Vollbild ohne Adressleiste: einmal irgendwo auf die Statistik tippen (Browser erlauben Vollbild nur nach einem Tippen).
       Kein automatisches Neuladen der Seite, sonst wäre das Vollbild wieder weg; die Zahlen kommen trotzdem alle 10 Minuten. */
    var vollbild = function (e) {
      if (e && e.target && e.target.closest && e.target.closest('#bs-maske')) return;
      var d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
      if (f && !(document.fullscreenElement || document.webkitFullscreenElement)) { try { var r = f.call(d); if (r && r.catch) r.catch(function () {}); } catch (x) { /* nicht erlaubt */ } }
    };
    document.addEventListener('click', vollbild);
    document.addEventListener('touchend', vollbild);
  });
})();
