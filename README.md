# KPI-Bildschirm

Zeigt die Statistik der KPI-Liste (Customer Happiness Hub) auf dem Bildschirm im Büro, ohne Anmeldung bei Claude.

- `index.html` – Kopie der KPI-Seite, die nur die Statistik im Bildschirm-Modus zeigt. Fragt einmal nach dem Passwort.
- `daten.json` – der Stand der Zahlen, **verschlüsselt** (AES-GCM, Schlüssel aus dem Passwort). Ohne Passwort nicht lesbar.
- Die KPI-Seite legt Mo–Fr von 6 bis 20 Uhr stündlich einen neuen Stand ab, solange sie bei jemandem mit Bearbeitungsrecht offen ist.
  Eine geplante Aufgabe holt ihn und schreibt ihn mit `tools/publish.py` nach `daten.json`.
- Aus dem Beschwerdetagebuch gehen nur Zählfelder mit, keine Kundendaten, Notizen oder freien Gründe.

Neu bauen, wenn sich die KPI-Seite geändert hat: `python3 tools/build_anzeige.py <KPI index.html> index.html`
