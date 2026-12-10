/* ---------------- Bildschirm-Seite ohne Claude: Export (10.12.2026) ----------------
   Solange diese Seite bei jemandem mit Bearbeitungsrecht offen ist, legt sie Mo–Fr von 6 bis 20 Uhr einmal pro Stunde
   einen verschlüsselten Stand ab (Asset als PNG, Verweis in bildschirm/export). Eine geplante Aufgabe holt ihn und stellt ihn
   auf die Bildschirm-Seite bei GitHub. Das Passwort steht in bildschirm/passwort (nur Bearbeitungsrecht liest es).
   Aus dem Beschwerdetagebuch gehen nur Zählfelder mit, keine Kundendaten, Notizen oder freien Gründe; aus den Tagen keine Notizen. */
const BS_INTERVALL_MIN = 60;
const BS_TB_FELDER = ['datum', 'status', 'abgeschlossenAm', 'bearbeitetAm', 'art', 'ergebnis', 'auftragswert', 'preisnachlass', 'zufriedenheit', 'harterFall'];
let bsLaeuft = false, bsAssets;
async function bsAssetsHolen() {
  if (bsAssets !== undefined) return bsAssets;
  try { const C = window.claude; bsAssets = C && typeof C.use === 'function' ? await C.use('assets') : null; } catch (e) { bsAssets = null; }
  return bsAssets;
}
function bsSnapshot(s, stand) {
  const tage = {};
  Object.keys(s.tage || {}).forEach((d) => { const t = Object.assign({}, s.tage[d]); delete t.notiz; tage[d] = t; });
  const gr = gruendeListe(s).map((g) => g.toLowerCase());
  const tagebuch = (s.tagebuch || []).map((e) => {
    const o = { id: e.id };
    BS_TB_FELDER.forEach((f) => { if (e[f] !== undefined) o[f] = e[f]; });
    const g = String(e.grund || '').trim();
    o.grund = !g ? '' : gr.indexOf(g.toLowerCase()) >= 0 ? g : '(frei)';
    return o;
  });
  const grenze = addDays(todayISO(), -120);
  const m = s.monday ? Object.assign({}, s.monday, {
    ausgeliefert: Array.isArray(s.monday.ausgeliefert) ? s.monday.ausgeliefert.filter((a) => !a || !isISO(a.datum) || a.datum >= grenze) : s.monday.ausgeliefert,
  }) : null;
  return { v: 1, stand: stand, kpis: s.kpis, config: s.config, tage: tage, tagebuch: tagebuch, monday: m, fonio: s.fonio };
}
async function bsDoc(path) {
  const d = await withRetry(() => DB.doc(path).get());
  return d && d.exists ? d.data() || {} : null;
}
function bsMelden(x) { store.set({ bs: Object.assign({}, store.get().bs || {}, x) }); }
/* grund: 'auto' (stündlich, nur wenn der letzte Stand älter ist) oder 'knopf' (sofort) */
async function bsExportieren(grund) {
  const s = store.get();
  if (bsLaeuft) return;
  if (!DB || !s.canAdmin || s.phase !== 'ready' || LOAD_KEYS.some((k) => !s.loaded[k])) return;
  const A = await bsAssetsHolen();
  if (!A) { bsMelden({ fehler: 'In dieser Ansicht kann die Seite keinen Stand ablegen.' }); return; }
  bsLaeuft = true;
  bsMelden({ laeuft: true });
  try {
    const pw = await bsDoc('bildschirm/passwort');
    const passwort = pw && typeof pw.passwort === 'string' ? pw.passwort : '';
    if (!passwort) { bsMelden({ passwort: false, fehler: '' }); return; }
    const vorher = await bsDoc('bildschirm/export').catch(() => null);
    bsMelden({ passwort: true, letzter: vorher });
    if (grund === 'auto' && vorher && vorher.stand && Date.now() - Date.parse(vorher.stand) < (BS_INTERVALL_MIN - 5) * 60000) return;
    /* Monday so frisch wie in der Statistik: älter als 50 Minuten, dann vorher holen (wenn Monday hier erlaubt ist) */
    try {
      const m = store.get().monday, t = m && m.stand ? Date.parse(m.stand) : 0;
      if (MCP && store.get().canWrite && (!t || Date.now() - t > 50 * 60000) && (await mondayFreigabe()) === 'granted') await refreshMonday();
    } catch (e) { /* dann geht der bisherige Monday-Stand mit */ }
    const stand = new Date().toISOString();
    const env = await bsVerschluesseln(JSON.stringify(bsSnapshot(store.get(), stand)), passwort, stand);
    const png = bsPng(new TextEncoder().encode(JSON.stringify(env)));
    const sha = await bsSha256(png);
    const up = await A.upload(new Blob([png], { type: 'image/png' }));
    const neu = { assetId: up.id, sha256: sha, stand: stand, bytes: png.length, von: meId() };
    await dbSet('bildschirm/export', neu);
    if (vorher && vorher.assetId && vorher.assetId !== up.id) { try { await A.delete(vorher.assetId); } catch (e) { /* alter Stand bleibt liegen */ } }
    bsMelden({ letzter: neu, fehler: '' });
    if (grund === 'knopf') toast('Stand für den Bildschirm abgelegt. Er erscheint mit der nächsten stündlichen Übertragung.');
  } catch (e) {
    bsMelden({ fehler: 'Der Stand für den Bildschirm ließ sich nicht ablegen. Nächster Versuch in 5 Minuten.' });
  } finally {
    bsLaeuft = false;
    bsMelden({ laeuft: false });
  }
}
/* Läuft auf jeder Ansicht mit, ohne etwas anzuzeigen */
function BildschirmExport() {
  const s = useHub();
  const bereit = s.phase === 'ready' && s.canAdmin && LOAD_KEYS.every((k) => s.loaded[k]);
  useEffect(() => {
    if (!bereit) return undefined;
    const lauf = () => { if (mondayZeitfenster(new Date())) bsExportieren('auto'); };
    lauf();
    const t = setInterval(lauf, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [bereit]);
  return null;
}
function BildschirmSeite({ admin }) {
  const s = useHub();
  const b = s.bs || {};
  const [pw, setPw] = useState('');
  const [st, setSt] = useState('idle');
  useEffect(() => {
    if (!admin || !DB) return;
    Promise.all([bsDoc('bildschirm/passwort').catch(() => null), bsDoc('bildschirm/export').catch(() => null)])
      .then((r) => bsMelden({ passwort: !!(r[0] && r[0].passwort), letzter: r[1] }));
  }, [admin]);
  const speichern = async (e) => {
    e.preventDefault();
    const v = pw.trim();
    if (v.length < 10) { setSt('kurz'); return; }
    setSt('saving');
    try {
      await dbSet('bildschirm/passwort', { passwort: v, geaendertAm: new Date().toISOString(), von: meId() });
      setPw(''); setSt('idle');
      bsMelden({ passwort: true });
      toast('Passwort gespeichert. Am Bildschirm einmal neu eingeben.');
      bsExportieren('knopf');
    } catch (err) { setSt('fail'); }
  };
  const l = b.letzter;
  const standText = l && l.stand ? fmtWd(berlinTag(new Date(l.stand))) + ' ' + fmtDM(berlinTag(new Date(l.stand))) + ', ' + new Date(l.stand).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }) + ' Uhr' : 'noch keiner';
  return html`<section className="panel" id="bildschirm-seite">
    <header className="panel-head"><div><h2 className="h2">Bildschirm im Büro</h2>
      <p className="muted small">Der Bildschirm kann Claude nicht öffnen. Darum legt diese Seite Mo–Fr von 6 bis 20 Uhr einmal pro Stunde einen verschlüsselten Stand der Statistik ab, solange sie bei jemandem mit Bearbeitungsrecht offen ist. Eine geplante Aufgabe stellt ihn auf die Bildschirm-Seite. Ohne Passwort ist dort nichts zu sehen. Aus dem Beschwerdetagebuch gehen nur Zählungen mit, keine Kundendaten, Notizen oder freien Gründe.</p></div></header>
    ${!admin ? html`<p className="muted small">Einstellen kann das nur, wer die Seite bearbeiten darf.</p>` : html`
    <div className="ziel-grid">
      <div className="field"><span>Letzter abgelegter Stand</span><div id="bs-stand"><strong>${standText}</strong></div>
        <span className="hint">${b.laeuft ? 'legt gerade ab …' : b.fehler ? b.fehler : b.passwort === false ? 'Erst ein Passwort festlegen, dann geht es los.' : 'Der Bildschirm zeigt ihn nach der nächsten stündlichen Übertragung.'}</span></div>
      <form className="field" onSubmit=${speichern}><span id="bs-pw-l">${b.passwort ? 'Passwort ändern' : 'Passwort festlegen'}</span>
        <input id="bs-pw" className=${'input' + (st === 'kurz' ? ' is-invalid' : '')} type="password" autoComplete="new-password" value=${pw} aria-labelledby="bs-pw-l"
          onChange=${(e) => { setPw(e.target.value); if (st !== 'idle') setSt('idle'); }} />
        <span className="hint">${st === 'kurz' ? 'Mindestens 10 Zeichen, am besten vier Wörter.' : st === 'saving' ? 'speichert …' : st === 'fail' ? 'nicht gespeichert' : b.passwort ? 'Ist gesetzt. Ein neues Passwort gilt ab dem nächsten Stand.' : 'Mindestens 10 Zeichen, am besten vier Wörter.'}</span>
        <div><button type="submit" className="btn btn-ghost" id="bs-pw-speichern" disabled=${!pw.trim() || st === 'saving'}>Passwort speichern</button></div></form>
    </div>
    <div className="view-actions"><button type="button" className="btn btn-ghost" id="bs-jetzt" disabled=${!b.passwort || b.laeuft} onClick=${() => bsExportieren('knopf')}>Stand jetzt ablegen</button></div>`}
  </section>`;
}
