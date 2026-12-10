"""Baut den Export-Baustein in die KPI-Seite ein. Aufruf: patch_kpi.py <kpi index.html> <ausgabe>"""
import sys, pathlib
src, dst = sys.argv[1:3]
root = pathlib.Path(__file__).resolve().parent.parent
h = open(src, encoding='utf-8').read()
assert 'function BildschirmExport' not in h, 'Baustein ist schon drin'
core = (root / 'src/bs-core.js').read_text(encoding='utf-8')
modul = (root / 'src/bs-modul.js').read_text(encoding='utf-8')
def ersetze(alt, neu):
    global h
    n = h.count(alt)
    assert n == 1, f'{n} Treffer für: {alt[:60]!r}'
    h = h.replace(alt, neu)
ersetze('function App() {\n', core + '\n' + modul + 'function App() {\n')
ersetze('<${Banners} /><${FonioAuto} />', '<${Banners} /><${FonioAuto} /><${BildschirmExport} />')
ersetze('    <${FonioAnbindung} admin=${admin} />\n', '    <${FonioAnbindung} admin=${admin} />\n    <${BildschirmSeite} admin=${admin} />\n')
open(dst, 'w', encoding='utf-8').write(h)
print('ok', len(h))
