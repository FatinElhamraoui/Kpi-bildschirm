"""Baut die Bildschirm-Seite (ohne Claude) aus der KPI-Seite. Aufruf: build_anzeige.py <kpi index.html> <ausgabe index.html>"""
import sys, pathlib
src, dst = sys.argv[1:3]
root = pathlib.Path(__file__).resolve().parent.parent
h = open(src, encoding='utf-8').read()
core = (root / 'src/bs-core.js').read_text(encoding='utf-8')
anz = (root / 'src/bs-anzeige.js').read_text(encoding='utf-8')
def ersetze(alt, neu, n=1):
    global h
    c = h.count(alt)
    assert c == n, f'{c} Treffer statt {n} für: {alt[:70]!r}'
    h = h.replace(alt, neu)
CSS = """
#st-bildschirm,.st-monday-auto{display:none!important}
#bs-maske{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:var(--bg)}
#bs-maske form{background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:32px 36px;width:min(92vw,520px);display:grid;gap:14px}
#bs-maske h1{margin:0;font-size:26px;color:var(--ink)}
#bs-maske p{margin:0;color:var(--muted);font-size:17px}
#bs-maske input{font:inherit;font-size:20px;padding:12px 14px;border:1px solid var(--line);border-radius:10px}
#bs-maske button{font:inherit;font-size:18px;padding:12px 16px;border:0;border-radius:10px;background:var(--primary);color:var(--on-primary);cursor:pointer}
#bs-stand{position:fixed;right:18px;top:14px;z-index:9998;font-size:14px;color:var(--muted);background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:4px 12px}
#bs-stand.bs-alt{color:var(--warn-ink);background:var(--warn-bg);border-color:var(--warn-line)}
"""
KOPF = ('<meta name="robots" content="noindex,nofollow"><style>' + CSS + '</style><script>\n' + core + '\n' + anz + '\n</script>')
MASKE = ('<div id="bs-maske" role="dialog" aria-modal="true" aria-labelledby="bs-maske-t"><form id="bs-form">'
         '<h1 id="bs-maske-t">KPI-Bildschirm</h1><p id="bs-maske-text">Zahlen werden geladen …</p>'
         '<input id="bs-pw-feld" type="password" autocomplete="current-password" aria-label="Passwort">'
         '<button type="submit">Anzeigen</button></form></div><div id="bs-stand" role="status"></div>\n')
ersetze('<meta charset=utf8>', '<meta charset=utf8>' + KOPF)
ersetze('<title>Customer Happiness Hub</title>', '<title>KPI-Bildschirm</title>')
ersetze('<div id="app"></div>', MASKE + '<div id="app"></div>')
ersetze('Stand: ${fmtWd(heute)} ${fmtDM(heute)}, ${pad(jetzt.getHours())}:${pad(jetzt.getMinutes())} Uhr · aktualisiert sich alle 10 Minuten · neue Einträge aus dem Team erscheinen sofort',
        'Heute: ${fmtWd(heute)} ${fmtDM(heute)} · Zahlen werden stündlich aus der KPI-Liste übernommen, Datenstand oben rechts')
# Öffentliche Seite: Kommentare (mit Namen und Notizen) entfernen, Namenslisten und Tabellen-IDs leeren
import re, subprocess, tempfile, os
h = re.sub(r'<meta name="claude:search"[^>]*>', '', h)
ersetze(re.search(r"AD_STANDARD = \[[^\]]*\]", h).group(0), 'AD_STANDARD = []')
ersetze(re.search(r"spreadsheetId: '[^']*'", h).group(0), "spreadsheetId: ''")
start = h.rindex('<script>', 0, h.index('ReactDOM.createRoot')) + len('<script>')
ende = h.index('</script>', start)
with tempfile.TemporaryDirectory() as tmp:
    ein = os.path.join(tmp, 'a.js'); aus = os.path.join(tmp, 'b.js')
    open(ein, 'w', encoding='utf-8').write(h[start:ende])
    terser = root / 'test/node_modules/.bin/terser'
    subprocess.run([str(terser), ein, '-o', aus, '--format', 'comments=false,ascii_only=false', '--ecma', '2020'], check=True)
    code = open(aus, encoding='utf-8').read()
h = h[:start] + code + h[ende:]
h = re.sub(r'<!--.*?-->', '', h, flags=re.S)
h = re.sub(r'(<style>)(.*?)(</style>)', lambda m: m.group(1) + re.sub(r'/\*.*?\*/', '', m.group(2), flags=re.S) + m.group(3), h, flags=re.S)
open(dst, 'w', encoding='utf-8').write(h)
print('ok', len(h))
