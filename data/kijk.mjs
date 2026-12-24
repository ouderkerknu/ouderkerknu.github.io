// Leest openstellingen en afsluitingen uit de berichten en de kaart van dijkproject KIJK.
export const projecten = [
  { slug: "dijkversterking-kijk-1", kant: null },
  { slug: "kijk-ouderkerk-a-d-ijssel-krimpen-a-d-ijssel", kant: "krimpen" },
  { slug: "kijk-gouderak-lageweg", kant: "gouda" },
  { slug: "kijk-lageweg-omgeving-ijssellaan", kant: "gouda" },
];

const maanden = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const maandRe = maanden.join("|");
const dag = 864e5;
const iso = d => d.toISOString().replace(/\.\d{3}Z$/, "Z");

/** Tijd in Nederland, rekening houdend met zomertijd. */
export function nl(jaar, maand, dagNr, uur = 0, minuut = 0) {
  const gok = Date.UTC(jaar, maand, dagNr, uur, minuut);
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", timeZoneName: "longOffset" });
  const verschil = Number(f.formatToParts(gok).find(p => p.type === "timeZoneName").value.match(/\+(\d+)/)?.[1] ?? 0);
  return new Date(gok - verschil * 36e5);
}

const regels = html => html
  .replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;|\u00a0/g, " ").replace(/&amp;/g, "&")
  .split("\n").map(r => r.replace(/\s+/g, " ").trim()).filter(Boolean);

export function wegIn(tekst) {
  if (/kattendijk/i.test(tekst)) return "Kattendijk";
  if (/ijsseldijk[- ]noord|de nesse/i.test(tekst)) return "IJsseldijk-Noord";
  if (/lageweg/i.test(tekst)) return "Lageweg";
  if (/ijsseldijk|\bde dijk\b/i.test(tekst)) return "IJsseldijk";
  return null;
}

/** "24, 25 en 26 november" en "vanaf 4 januari 2027" worden dagen. Zonder jaar telt de eerstvolgende keer. */
function dagenIn(tekst, na) {
  const uit = [];
  for (const m of tekst.matchAll(new RegExp(`((?:\\d{1,2}(?:, | en | t/m | tot en met ))*\\d{1,2}) (${maandRe})(?: (\\d{4}))?`, "gi"))) {
    const maand = maanden.indexOf(m[2].toLowerCase());
    const nrs = m[1].match(/\d+/g).map(Number);
    const reeks = /t\/m|tot en met/.test(m[1]) ? Array.from({ length: Math.max(0, nrs.at(-1) - nrs[0]) + 1 }, (_, i) => nrs[0] + i) : nrs;
    for (const nr of reeks) {
      let jaar = Number(m[3] ?? na.getFullYear());
      if (!m[3] && nl(jaar, maand, nr) < na.getTime() - 30 * dag) jaar++;
      uit.push([jaar, maand, nr]);
    }
  }
  return uit;
}

const urenIn = tekst => {
  const m = tekst.match(/(\d{1,2})[.:](\d{2})(?: uur)? ?(?:-|–|tot|en) ?(\d{1,2})[.:](\d{2})/);
  return m ? m.slice(1).map(Number) : null;
};

/** berichten: [{ kant, createdAt, content }] */
export function leesBerichten(berichten, nu = new Date()) {
  const lijst = berichten.map(b => {
    const r = regels(b.content);
    const titel = r.find(x => !/^herhaling bericht:?$/i.test(x)) ?? "";
    return { kant: b.kant, op: new Date(b.createdAt), titel, tekst: r.join(" "), weg: wegIn(titel) };
  }).filter(b => b.op <= nu).sort((a, b) => a.op - b.op);

  const hervattingen = lijst.flatMap(b => {
    const m = b.tekst.match(new RegExp(`(\\d{1,2}) (${maandRe}) (\\d{4}) worden de werkzaamheden hervat`, "i"));
    return m ? [nl(Number(m[3]), maanden.indexOf(m[2].toLowerCase()), Number(m[1]), 7)] : [];
  });

  const kantVan = b => b.kant ?? (b.weg && b.weg !== "IJsseldijk" ? "gouda" : null);
  const zelfde = (a, b) => kantVan(a) === kantVan(b) && (kantVan(a) === "krimpen" || a.weg === b.weg || a.weg === "IJsseldijk" || b.weg === "IJsseldijk");
  const opent = b => b.weg && kantVan(b) && /(openstelling|opengesteld|weer open)/i.test(b.titel)
    && !/(\bniet\b|\bgeen\b|vanaf|einde)/i.test(b.titel) && !dagenIn(b.titel, b.op).length;
  const sluit = b => b.weg && kantVan(b) && /(afgesloten|afsluiting|weer dicht|einde.{0,20}openstelling)/i.test(b.titel)
    && !/(\bgeen\b|opgeheven|beëindigd|verlichting|water|\bbus\b|fietsverkeer)/i.test(b.titel);

  const openingen = [], sluitingen = [];
  for (const b of lijst) {
    if (opent(b)) {
      const einden = [b.op.getTime() + 14 * dag, ...hervattingen.filter(h => h > b.op)];
      const later = lijst.find(c => c.op > b.op && sluit(c) && zelfde(b, c) && !dagenIn(c.titel, c.op).length);
      if (later) einden.push(later.op);
      const tot = new Date(Math.min(...einden));
      if (tot > nu) openingen.push({ kant: kantVan(b), weg: b.weg, van: iso(b.op), tot: iso(tot) });
    } else if (sluit(b)) {
      const zin = b.tekst.split(/(?<=[.!?]) /).find(z => /afgesloten/i.test(z) && urenIn(z)) ?? "";
      const uren = urenIn(b.titel) ?? urenIn(zin);
      let dagen = dagenIn(b.titel, b.op);
      const doorlopend = !dagen.length || /vanaf/i.test(b.titel);
      const opgeheven = lijst.find(c => c.op > b.op && opent(c) && zelfde(b, c))?.op;
      let perioden = [];

      if (doorlopend) {
        const start = dagen.length ? nl(...dagen[0]) : b.op;
        const totEnMet = [...b.tekst.matchAll(new RegExp(`(?:tot en met|t/m) (?:\\w+dag )?(\\d{1,2} (?:${maandRe})(?: \\d{4})?)`, "gi"))]
          .flatMap(m => dagenIn(m[1], b.op)).map(([j, m, d]) => nl(j, m, d + 1)).filter(d => d > start);
        const eind = totEnMet.length ? new Date(Math.max(...totEnMet)) : new Date(start.getTime() + 14 * dag);
        if (uren) {
          for (let t = start.getTime() + 12 * 36e5; t < eind; t += dag) {
            const [j, m, d, w] = [new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), new Date(t).getUTCDate(), new Date(t).getUTCDay()];
            if (w % 6) perioden.push([nl(j, m, d, uren[0], uren[1]), nl(j, m, d, uren[2], uren[3])]);
          }
        } else perioden = [[start, eind]];
      } else {
        perioden = dagen.map(([j, m, d]) => uren ? [nl(j, m, d, uren[0], uren[1]), nl(j, m, d, uren[2], uren[3])] : [nl(j, m, d), nl(j, m, d + 1)]);
      }
      if (opgeheven) perioden = perioden.filter(([van]) => van > opgeheven || van.getTime() > b.op.getTime() + 2 * dag);
      perioden = perioden.filter(([van, tot]) => tot > nu && tot > van).map(p => p.map(iso));
      if (perioden.length) sluitingen.push({ kant: kantVan(b), weg: b.weg, soort: "dicht", bron: "kijk", perioden });
    }
  }
  return { openingen, sluitingen };
}

/** Afsluitingen op de kaart van bereikbaarheidkijk.nl. Die loopt soms achter, dus alleen is hij niet genoeg voor "dicht". */
export function leesKaart(kaart, nu = new Date()) {
  if (!kaart?.features?.length) throw new Error("KIJK-kaart is leeg");
  return kaart.features.flatMap(f => {
    const p = f.properties, tekst = regels(p.description ?? "").join(" ");
    const [lon, lat] = f.geometry?.geometries?.[0]?.coordinates ?? f.geometry?.coordinates ?? [];
    const weg = wegIn(tekst) ?? wegIn(p.name ?? "");
    const van = new Date(p.beginDate + "Z"), tot = new Date(p.endDate + "Z");
    if (!weg || !/afsluiting|afgesloten/i.test(`${p.type} ${tekst}`) || !(tot > nu)) return [];
    if (!(lat > 51.915 && lat < 52.01 && lon > 4.6 && lon < 4.7)) return [];
    return [{ kant: lat < 51.932 ? "krimpen" : "gouda", weg, perioden: [[iso(van), iso(tot)]] }];
  });
}

/** Haalt een openstelling uit afsluitingen die op dat moment al liepen. Latere afsluitingen blijven staan. */
export function verwerk(meldingen, openingen) {
  return meldingen.map(m => {
    if (m.soort === "hinder") return m;
    let perioden = m.perioden;
    for (const o of openingen.filter(o => o.kant === m.kant && (o.kant === "krimpen" || o.weg === m.weg || o.weg === "IJsseldijk"))) {
      perioden = perioden.flatMap(([van, tot]) => van <= o.van && o.van < tot ? (o.tot < tot ? [[o.tot, tot]] : []) : [[van, tot]]);
    }
    return { ...m, perioden };
  }).filter(m => m.perioden.length);
}
