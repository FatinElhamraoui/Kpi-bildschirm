"""Holt den Stand aus der PNG-Datei (Asset der KPI-Seite) und schreibt daten.json für die Bildschirm-Seite.
Aufruf: publish.py <asset.png> --sha256 <erwartet> [--ziel daten.json]
Schreibt nur, wenn die Prüfsumme stimmt, der Inhalt verschlüsselt aussieht und der Stand neuer ist als der vorhandene."""
import argparse, hashlib, json, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from pngcodec import decode
a = argparse.ArgumentParser(); a.add_argument('png'); a.add_argument('--sha256', required=True); a.add_argument('--ziel', default='daten.json')
x = a.parse_args()
roh = pathlib.Path(x.png).read_bytes()
ist = hashlib.sha256(roh).hexdigest()
if ist != x.sha256.lower():
    sys.exit(f'FEHLER: Prüfsumme passt nicht ({ist[:12]} statt {x.sha256[:12]}). Nichts geschrieben.')
env = json.loads(decode(roh).decode('utf-8'))
for k in ('v', 'stand', 'salt', 'iv', 'ct'):
    if k not in env: sys.exit(f'FEHLER: Feld {k} fehlt. Nichts geschrieben.')
if set(env) - {'v', 'stand', 'iter', 'salt', 'iv', 'ct'}: sys.exit('FEHLER: unerwartete Felder, womöglich unverschlüsselt. Nichts geschrieben.')
ziel = pathlib.Path(x.ziel)
if ziel.exists():
    try:
        alt = json.loads(ziel.read_text(encoding='utf-8'))
        if alt.get('stand', '') >= env['stand']:
            print(f'UNVERAENDERT: vorhandener Stand {alt.get("stand")} ist nicht älter.'); sys.exit(0)
    except ValueError:
        pass
ziel.write_text(json.dumps(env, separators=(',', ':')), encoding='utf-8')
print(f'GESCHRIEBEN: Stand {env["stand"]}, {ziel.stat().st_size} Byte')
