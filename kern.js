/* Rechenkern der Finanzen-App: macht aus einem Speicherstand die Werte, die die Oberfläche anzeigt.
   Enthält bewusst keine persönlichen Daten. Läuft im Browser und in Node (für Tests). */
(function (root) {
  'use strict';
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const num = v => typeof v === 'number' && isFinite(v);
  const r2 = v => num(v) ? Math.round((v + (v < 0 ? -1e-9 : 1e-9)) * 100) / 100 : null;
  const pad = n => String(n).padStart(2, '0');
  const ym = (j, m) => j + '-' + pad(m + 1); // m = 0…11
  const euro = v => r2(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  // Letzter Eintrag, dessen „gültig ab“ erreicht ist. Einträge sind Objekte mit ab: 'JJJJ-MM'.
  function gueltig(liste, monat) {
    let hit = null;
    (liste || []).forEach(x => { if (x.ab <= monat && (!hit || x.ab >= hit.ab)) hit = x; });
    return hit;
  }
  // Ab dem 25. zählt schon der nächste Monat (Lohn kommt Ende des Vormonats).
  function budgetMonat(iso) {
    const p = iso.split('-').map(Number); const d = p[2] >= 25 ? new Date(p[0], p[1], 1) : new Date(p[0], p[1] - 1, 1);
    return ym(d.getFullYear(), d.getMonth());
  }
  function leer(jahr) {
    return {
      v: 1, namen: { privat: 'Sparkonto', ruecklage: 'Rücklagenkonto', dose: 'Spardose' },
      jahre: { [jahr]: monate(null) }, fix: [], termine: [], privat: [], dose: null, sparplan: null, fixkonto: null, haus: null, steuer: {},
      einst: { tabs: {}, order: {}, aus: {} }
    };
  }
  function monate(sparen) {
    return MONATE.map(() => ({ hauptjob: null, nebenjob: null, brutto: null, sparen: sparen, korrektur: 0, hinweis: '' }));
  }
  function fixIm(s, monat) {
    return (s.fix || []).map(f => {
      const w = gueltig(f.werte, monat) || { betrag: null, ist: null, aktiv: false };
      return { f, betrag: w.betrag, ist: num(w.ist) ? w.ist : null, aktiv: w.aktiv !== false };
    });
  }
  function fixSumme(s, monat, typ) {
    return fixIm(s, monat).reduce((a, x) => a + (x.aktiv && x.f.typ === typ && x.f.konto !== 'Hauptkonto' ? (x.betrag || 0) : 0), 0);
  }
  function mieteIm(s, monat) {
    const w = s.haus ? gueltig(s.haus.miete, monat) : null;
    return { kalt: w ? w.kalt || 0 : 0, nk: w ? w.nk || 0 : 0, da: !!w };
  }
  function haus(s, monat) {
    const H = s.haus; if (!H) return { nk: null, miete: [], monat: {} };
    const jahr = H.nkJahr || Number(monat.slice(0, 4)), ant = num(H.anteil) ? H.anteil : 0;
    const items = (H.nkPosten || []).map(p => {
      let kosten = num(p.jahr) ? p.jahr : null;
      if (kosten === null && p.fix) {
        const f = (s.fix || []).find(x => x.id === p.fix); let any = false, sum = 0;
        if (f) for (let m = 0; m < 12; m++) { const w = gueltig(f.werte, ym(jahr, m)); if (w && w.aktiv !== false) { const v = num(w.ist) ? w.ist : w.betrag; if (num(v)) { sum += v; any = true; } } }
        if (any) kosten = sum;
      }
      const a = num(p.anteil) ? p.anteil : ant;
      return { name: p.name, roh: kosten, anteil: a, hinweis: p.hinweis || '' };
    });
    const sumJ = items.reduce((a, x) => a + (x.roh || 0), 0), sumM = items.reduce((a, x) => a + (x.roh || 0) * x.anteil, 0);
    let vz = 0; for (let m = 0; m < 12; m++) vz += mieteIm(s, ym(jahr, m)).nk;
    const saldo = sumM - vz, mj = Number(monat.slice(0, 4));
    return {
      nk: {
        jahr, items: items.map(x => ({ name: x.name, jahr: r2(x.roh), anteil: x.anteil, mieter: r2((x.roh || 0) * x.anteil), hinweis: x.hinweis })),
        summeMieter: r2(sumM), vorauszahlungen: r2(vz), saldo: r2(saldo),
        ergebnis: r2(saldo) > 0 ? 'Mieter zahlt nach' : r2(saldo) < 0 ? 'Mieter erhält Guthaben' : 'Ausgeglichen'
      },
      miete: MONATE.map((name, m) => { const x = mieteIm(s, ym(mj, m)); return { name, kalt: x.kalt, nk: x.nk, gesamt: r2(x.kalt + x.nk) }; }),
      monat: { gesamt: r2(sumJ / 12), mieter: r2(sumM / 12), kevin: r2((sumJ - sumM) / 12) }, mieteJahr: mj
    };
  }
  // Termine, die sich wiederholen: wdh = 'T35' (alle 35 Tage) oder 'M3' (alle 3 Monate). Es gibt immer alle Termine
  // der nächsten zwölf Monate, vergangene fallen von selbst weg. Fällt einer aufs Wochenende, zählt der Montag danach.
  function wiederholt(t, today, bis) {
    const m = /^([TM])(\d+)$/.exec(t.wdh || ''), schritt = m ? Number(m[2]) : 0; if (!schritt) return [t];
    const iso = d => ym(d.getFullYear(), d.getMonth()) + '-' + pad(d.getDate()), b = t.datum.split('-').map(Number), h = today.split('-').map(Number);
    const ende = bis || iso(new Date(h[0] + 1, h[1] - 1, h[2])), out = [];
    for (let i = 0; i < 5000; i++) {
      let d;
      if (m[1] === 'T') d = new Date(b[0], b[1] - 1, b[2] + i * schritt);
      else { d = new Date(b[0], b[1] - 1 + i * schritt, 1); d.setDate(Math.min(b[2], new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
      if (d.getDay() === 6) d.setDate(d.getDate() + 2); else if (d.getDay() === 0) d.setDate(d.getDate() + 1);
      const k = iso(d); if (k > ende) break; if (k >= today) out.push(Object.assign({}, t, { datum: k }));
    }
    return out;
  }
  // Zeilen, die aus anderen Eingaben berechnet werden (nicht im Speicherstand abgelegt)
  function berechneteZeilen(s) {
    const out = [];
    if (s.dose) {
      const b = s.dose.bar || 0, o = s.dose.schuld || 0;
      out.push({ datum: '2000-01-01', was: 'Bargeld in der Dose', betrag: r2(b), konto: 'SPARDOSE', hinweis: '' },
        { datum: '2000-01-01', was: 'Die Dose bekommt noch von dir', betrag: r2(o), konto: 'SPARDOSE', hinweis: s.dose.hinweis || '' },
        { datum: '2000-01-01', was: 'Insgesamt', betrag: r2(b + o), konto: 'SPARDOSE', hinweis: '' });
    }
    Object.keys(s.steuer || {}).forEach(j => {
      const T = s.steuer[j], d = j + '-01-01';
      if (T.miete !== false && s.haus) {
        let sum = 0; const arten = {};
        for (let m = 0; m < 12; m++) { const x = mieteIm(s, ym(Number(j), m)), g = r2(x.kalt + x.nk); sum += g; if (g) arten[g] = (arten[g] || 0) + 1; }
        if (sum) out.push({ datum: d, was: 'Mieteinnahmen', betrag: r2(sum), konto: 'STEUER_EINNAHME', hinweis: 'Kaltmiete und Nebenkosten, ' + Object.keys(arten).map(g => arten[g] + ' × ' + euro(Number(g))).join(' + ') });
      }
      (T.haus || []).forEach((p, i) => {
        const a = num(p.anteil) ? p.anteil : 1, da = num(p.gesamt) && p.gesamt !== 0;
        const teil = da && a !== 1 && !p.nurText ? Math.round(a * 100) + ' % von ' + euro(p.gesamt) : '';
        out.push({ datum: d, was: p.name, betrag: da ? r2(p.gesamt * a) : null, konto: 'STEUER_HAUS', hinweis: [teil, p.hinweis].filter(Boolean).join(', '), ed: { j: j, i: i } });
      });
    });
    return out;
  }
  // Fixkostenkonto: Was sollte am Monatsende übrig sein? Startpunkt ist der eingetragene Rest eines Monats (fixkonto.monat).
  // Posten mit selten = true werden nicht jeden Monat abgebucht. Ihr Anteil bleibt liegen, bis ein Termin mit fix = Posten-id kommt.
  function restVerlauf(s, today, hol) {
    const K = s.fixkonto; if (!K || !num(K.rest) || !K.monat) return null;
    const p = K.monat.split('-').map(Number), h = today.split('-').map(Number), start = p[0] * 12 + p[1]; // Monat nach dem eingetragenen
    const ende = Math.max(start, h[0] * 12 + h[1] - 1) + 11, key = n => ym(Math.floor(n / 12), n % 12), selten = {};
    (s.fix || []).forEach(f => { if (f.selten) selten[f.id] = f.name; });
    const buch = (s.termine || []).filter(t => selten[t.fix] && num(t.betrag)).reduce((a, t) => a.concat(wiederholt(t, key(start) + '-01', key(ende) + '-31')), []);
    let rest = K.rest; const monate = [];
    for (let n = start; n <= ende; n++) {
      const k = key(n), m = hol(Math.floor(n / 12), n % 12);
      const anteil = fixIm(s, k).reduce((a, x) => a + (x.aktiv && x.f.selten && x.f.typ === 'Ausgabe' && x.f.konto !== 'Hauptkonto' ? x.betrag || 0 : 0), 0);
      const posten = buch.filter(t => t.datum.slice(0, 7) === k).map(t => ({ name: selten[t.fix], betrag: r2(t.betrag) }));
      const dauer = num(K.dauer) ? K.dauer : Math.ceil(m.ueberweisung - 0.001), // überwiesen wird immer der nächste volle Euro
         fest = m.ausgaben - anteil, extra = posten.reduce((a, x) => a + x.betrag, 0);
      const vorher = rest; rest = vorher + dauer + m.eingaenge - fest - (m.sparen || 0) - extra;
      monate.push({ k, name: MONATE[n % 12], jahr: Math.floor(n / 12), vorher: r2(vorher), dauer: r2(dauer), eingaenge: m.eingaenge, fest: r2(fest), sparen: m.sparen || 0, posten, rest: r2(rest) });
    }
    return { monat: K.monat, rest: r2(K.rest), monate, jetzt: Math.max(0, h[0] * 12 + h[1] - 1 - start) };
  }
  // Der Lohn von Ende Dezember bezahlt den Dauerauftrag vom Januar. Gespeichert ist er im Monat, für den er verdient wurde.
  const LOHN_FOLGT = true;
  function build(s, today, stempel) {
    const bm = budgetMonat(today), bj = Number(bm.slice(0, 4));
    const jahre = Object.keys(s.jahre).map(Number).sort((a, b) => a - b);
    // Das laufende Jahr ist immer da, auch wenn noch nichts eingetragen wurde.
    if (jahre.indexOf(bj) < 0) jahre.push(bj);
    jahre.sort((a, b) => a - b);
    const jahrVon = j => {
      const M = s.jahre[j] || monate(((s.jahre[j - 1] || [])[11] || {}).sparen || null);
      return {
        year: j, months: M.map((m, i) => {
          const k = ym(j, i), mi = mieteIm(s, k);
          const ein = (m.hauptjob || 0) + (m.nebenjob || 0), eing = fixSumme(s, k, 'Eingang') + mi.kalt + mi.nk;
          const aus = fixSumme(s, k, 'Ausgabe') + (m.korrektur || 0), roh = Math.max(0, aus - eing + (m.sparen || 0));
          // runden = 'JJJJ-MM': ab diesem Monat wird der Dauerauftrag auf volle Euro aufgerundet
          const ueb = s.runden && k >= s.runden ? Math.ceil(r2(roh) - 0.001) : roh;
          const da = num(m.hauptjob) || num(m.nebenjob);
          return {
            name: MONATE[i], hauptjob: r2(m.hauptjob), nebenjob: r2(m.nebenjob), einnahmen: r2(ein), eingaenge: r2(eing), ausgaben: r2(aus),
            ueberweisung: r2(ueb), rundung: r2(ueb - roh), sparen: num(m.sparen) ? r2(m.sparen) : null, leben: da ? r2(ein - ueb) : null, korrektur: r2(m.korrektur || 0), hinweis: m.hinweis || '', brutto: r2(m.brutto)
          };
        })
      };
    };
    const years = jahre.map(jahrVon);
    const hol = (j, i) => (years.find(y => y.year === j) || jahrVon(j)).months[i];
    if (LOHN_FOLGT) {
      // folge = Monat, den dieser Lohn bezahlt; lohn = Lohn, von dem dieser Monat lebt
      years.forEach(y => y.months.forEach((m, i) => {
        const j2 = i < 11 ? y.year : y.year + 1, i2 = (i + 1) % 12, n = hol(j2, i2), da = num(m.hauptjob) || num(m.nebenjob);
        m.folge = { year: j2, i: i2, name: n.name, ausgaben: n.ausgaben, eingaenge: n.eingaenge, sparen: n.sparen, rundung: n.rundung, ueberweisung: n.ueberweisung };
        m.leben = da ? r2(m.einnahmen - n.ueberweisung) : null;
        if (da) n.lohn = { year: y.year, i, name: m.name, hauptjob: m.hauptjob, nebenjob: m.nebenjob, einnahmen: m.einnahmen, leben: m.leben };
      }));
    } else years.forEach(y => y.months.forEach((m, i) => {
      m.folge = { year: y.year, i, name: m.name, ausgaben: m.ausgaben, eingaenge: m.eingaenge, sparen: m.sparen, rundung: m.rundung, ueberweisung: m.ueberweisung };
      if (num(m.hauptjob) || num(m.nebenjob)) m.lohn = { year: y.year, i, name: m.name, hauptjob: m.hauptjob, nebenjob: m.nebenjob, einnahmen: m.einnahmen, leben: m.leben };
    }));
    const fx = fixIm(s, bm), mi = mieteIm(s, bm);
    const aus = fixSumme(s, bm, 'Ausgabe'), ein = fixSumme(s, bm, 'Eingang');
    const termine = berechneteZeilen(s).concat((s.termine || []).reduce((a, t, i) => a.concat(wiederholt(Object.assign({}, t, { nr: i }), today)), []))
      .map((t, i) => [t, i]).sort((a, b) => a[0].datum < b[0].datum ? -1 : a[0].datum > b[0].datum ? 1 : a[1] - b[1]).map(x => x[0]);
    const priv = (s.privat || []).map((r, i) => ({ datum: r.datum.split('-').reverse().join('.'), iso: r.datum, was: r.was, betrag: r2(r.betrag), geplant: r.datum > today, nr: i }))
      .sort((a, b) => a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : a.nr - b.nr);
    const sp = s.sparplan;
    return {
      updated: stempel || '', today, sheetUrl: '', years,
      fixkosten: fx.map((x, i) => ({
        name: x.f.name, kategorie: x.f.kategorie, betrag: r2(x.betrag), konto: x.f.konto || '', typ: x.f.typ, aktiv: x.aktiv,
        status: x.f.status || '', rhythmus: x.f.rhythmus || '', ist: r2(x.ist), nr: i
      })),
      fixSummen: { ausgaben: r2(aus), eingaenge: r2(ein), ueberweisung: r2(Math.max(0, aus - ein - mi.kalt - mi.nk)) },
      sparplan: sp ? { nachholbedarf: r2((sp.entnahme || 0) + (sp.pausiert || 0)), entnahme: sp.entnahme || 0, pausiert: sp.pausiert || 0, rate: sp.rate, reparaturen: sp.reparaturen, rateLabel: '', grund: sp.grund || '', stand: 0 } : {},
      termine,
      privat: priv.length ? { stand: r2(priv.reduce((a, r) => a + (r.geplant ? 0 : r.betrag || 0), 0)), rows: priv } : null,
      fixkonto: restVerlauf(s, today, hol),
      haus: haus(s, bm)
    };
  }
  const Kern = { MONATE, LOHN_FOLGT, num, r2, ym, gueltig, budgetMonat, leer, monate, build, mieteIm, fixIm };
  if (typeof module !== 'undefined' && module.exports) module.exports = Kern; else root.Kern = Kern;
})(typeof window !== 'undefined' ? window : globalThis);
