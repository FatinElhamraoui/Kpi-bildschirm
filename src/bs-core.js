/* ---------------- Bildschirm-Seite ohne Claude: Kernfunktionen (10.12.2026) ----------------
   Der Samsung im Büro kann Claude nicht öffnen. Darum legt diese Seite stündlich einen verschlüsselten Stand der Zahlen
   als Bilddatei (Asset) ab. Eine geplante Aufgabe holt ihn und stellt ihn auf die Bildschirm-Seite bei GitHub.
   Ohne das Passwort ist der Stand nicht lesbar. Diese Funktionen nutzt auch die Bildschirm-Seite selbst (Entschlüsseln). */
var BS_ITER = 250000;
function bsB64(bytes) {
  var s = '';
  for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function bsUnB64(str) {
  var s = atob(str), out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function bsSchluessel(passwort, salt, zweck) {
  var enc = new TextEncoder();
  return crypto.subtle.importKey('raw', enc.encode(passwort), 'PBKDF2', false, ['deriveKey']).then(function (basis) {
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: BS_ITER, hash: 'SHA-256' }, basis, { name: 'AES-GCM', length: 256 }, false, [zweck]);
  });
}
/* Ergebnis: { v, stand, salt, iv, ct } – stand (Zeitpunkt) bleibt lesbar, alles andere ist verschlüsselt */
function bsVerschluesseln(text, passwort, stand) {
  var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  return bsSchluessel(passwort, salt, 'encrypt').then(function (key) {
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(text));
  }).then(function (ct) {
    return { v: 1, stand: stand, iter: BS_ITER, salt: bsB64(salt), iv: bsB64(iv), ct: bsB64(new Uint8Array(ct)) };
  });
}
function bsEntschluesseln(env, passwort) {
  var salt = bsUnB64(env.salt), iv = bsUnB64(env.iv);
  return bsSchluessel(passwort, salt, 'decrypt').then(function (key) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, bsUnB64(env.ct));
  }).then(function (buf) { return new TextDecoder().decode(buf); });
}
/* Bytes als PNG (8-Bit-Graustufen, unkomprimierte Deflate-Blöcke): b'KPI1' + Länge (4 Byte) + Daten. tools/pngcodec.py liest es. */
var BS_CRC = (function () {
  var t = new Uint32Array(256);
  for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function bsCrc32(bytes) {
  var c = 0xffffffff;
  for (var i = 0; i < bytes.length; i++) c = BS_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bsAdler32(bytes) {
  var a = 1, b = 0;
  for (var i = 0; i < bytes.length; i++) { a = (a + bytes[i]) % 65521; b = (b + a) % 65521; }
  return ((b << 16) | a) >>> 0;
}
function bsU32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
function bsPng(daten) {
  var W = 1024;
  var kopf = [75, 80, 73, 49].concat(bsU32(daten.length));
  var len = kopf.length + daten.length, h = Math.ceil(len / W);
  var nutz = new Uint8Array(h * W);
  nutz.set(kopf, 0); nutz.set(daten, kopf.length);
  var roh = new Uint8Array(h * (W + 1));
  for (var r = 0; r < h; r++) { roh[r * (W + 1)] = 0; roh.set(nutz.subarray(r * W, (r + 1) * W), r * (W + 1) + 1); }
  /* zlib ohne Kompression: Kopf 78 01, Blöcke bis 65535 Byte, Adler-32 */
  var teile = [new Uint8Array([0x78, 0x01])];
  for (var p = 0; p < roh.length; p += 65535) {
    var stueck = roh.subarray(p, Math.min(p + 65535, roh.length)), letzt = p + 65535 >= roh.length ? 1 : 0;
    var n = stueck.length;
    teile.push(new Uint8Array([letzt, n & 255, (n >>> 8) & 255, ~n & 255, (~n >>> 8) & 255]), stueck);
  }
  teile.push(new Uint8Array(bsU32(bsAdler32(roh))));
  var chunk = function (typ, d) {
    var t = new Uint8Array([typ.charCodeAt(0), typ.charCodeAt(1), typ.charCodeAt(2), typ.charCodeAt(3)]);
    var td = new Uint8Array(4 + d.length); td.set(t, 0); td.set(d, 4);
    return [new Uint8Array(bsU32(d.length)), td, new Uint8Array(bsU32(bsCrc32(td)))];
  };
  var zl = bsVerbinden(teile);
  var ihdr = new Uint8Array(bsU32(W).concat(bsU32(h), [8, 0, 0, 0, 0]));
  return bsVerbinden([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]
    .concat(chunk('IHDR', ihdr), chunk('IDAT', zl), chunk('IEND', new Uint8Array(0))));
}
function bsVerbinden(teile) {
  var n = 0; teile.forEach(function (t) { n += t.length; });
  var out = new Uint8Array(n), o = 0;
  teile.forEach(function (t) { out.set(t, o); o += t.length; });
  return out;
}
function bsSha256(bytes) {
  return crypto.subtle.digest('SHA-256', bytes).then(function (h) {
    return Array.from(new Uint8Array(h)).map(function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  });
}
