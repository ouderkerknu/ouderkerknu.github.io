// Leest openstellingen en afsluitingen uit de berichten en de kaart van dijkproject KIJK.
export const projecten = [
  { slug: "dijkversterking-kijk-1", kant: null },
  { slug: "kijk-ouderkerk-a-d-ijssel-krimpen-a-d-ijssel", kant: "krimpen" },
  { slug: "kijk-gouderak-lageweg", kant: "gouda" },
  { slug: "kijk-lageweg-omgeving-ijssellaan", kant: "gouda" },
  { slug: "kijk-lageweg-t-m-burgermeester-neetstraat", kant: "gouda" },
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
  if (/kattendijk|verdoold/i.test(tekst)) return "Kattendijk";
  if (/dijk bij gouderak|dorpsstraat/i.test(tekst)) return "Dorpsstraat";
  if (/ijsseldijk[- ]noord|de nesse/i.test(tekst)) return "IJsseldijk-Noord";
  if (/lageweg(?! ?\()/i.test(tekst)) return "Lageweg";
  if (/ijsseldijk(?!en)|\bde dijk\b/i.test(tekst)) return "IJsseldijk";
  return null;
}

/** Aan welke kant van Ouderkerk ligt het? Bij twijfel allebei. */
function kantenVan(kant, weg, tekst) {
  if (kant) return [kant];
  if (weg !== "IJsseldijk") return ["gouda"];
  if (/omloop|abelenlaan|groenendaal|breekade|aquamarijn/i.test(tekst)) return ["krimpen"];
  if (/lageweg|ijssellaan|gouderak|heuvelman/i.test(tekst)) return ["gouda"];
  return ["krimpen", "gouda"];
}

const dagNaam = "(?:(?:maan|dins|woens|donder|vrij|zater|zon)dag )?";
const datumRe = `(\\d{1,2})(?: (${maandRe}))?(?: (\\d{4}))?`;
const lijstRe = new RegExp(`\\b((?:\\d{1,2}(?:, ${dagNaam}| en ${dagNaam}))+\\d{1,2}) (${maandRe})(?: (\\d{4}))?`, "i");
const reeksRe = new RegExp(`\\b${datumRe} (?:t/m|tot en met|tot|-|–) ${dagNaam}(\\d{1,2}) (${maandRe})(?: (\\d{4}))?`, "i");
const losRe = new RegExp(`\\b(\\d{1,2}) (${maandRe})(?: (\\d{4}))?`, "i");
const eindRe = new RegExp(`\\b(?:t/m|tot en met|tot) ${dagNaam}(?:(\\d{1,2}) |(begin|half|medio|eind) )(${maandRe})(?: (\\d{4}))?`, "i");

const maandNr = m => maanden.indexOf(m.toLowerCase());
/** Zonder jaar telt de eerstvolgende keer dat de datum voorkomt. */
function datum(nr, maand, jaar, na) {
  if (jaar) return [Number(jaar), maand, Number(nr)];
  const j = na.getFullYear();
  return [nl(j, maand, Number(nr)) < na.getTime() - 60 * dag ? j + 1 : j, maand, Number(nr)];
}

/** Geeft { dagen } of { van, tot } (tot en met), of null als er geen datum staat. */
function leesDatum(tekst, na) {
  const r = tekst.match(reeksRe);
  if (r) {
    const tot = datum(r[4], maandNr(r[5]), r[6], na);
    const van = datum(r[1], maandNr(r[2] ?? r[5]), r[3], na);
    if (nl(...van) > nl(...tot)) tot[0]++;
    return { van, tot };
  }
  const l = tekst.match(lijstRe);
  if (l) return { dagen: l[1].match(/\d+/g).map(n => datum(n, maandNr(l[2]), l[3], na)) };
  const e = tekst.match(losRe);
  if (!e) return null;
  const d = datum(e[1], maandNr(e[2]), e[3], na);
  return new RegExp(`vanaf ${dagNaam}${e[1]} ${e[2]}`, "i").test(tekst) ? { van: d, tot: null } : { dagen: [d] };
}

function leesEind(tekst, start, na) {
  for (const m of tekst.matchAll(new RegExp(eindRe, "gi"))) {
    const maand = maandNr(m[3]);
    const nr = m[1] ?? { begin: 7, half: 15, medio: 15, eind: 28 }[m[2].toLowerCase()];
    const d = datum(nr, maand, m[4], na);
    if (nl(...d) >= start) return d;
  }
  return null;
}

const urenIn = tekst => {
  const m = tekst.match(/(\d{1,2})[.:](\d{2})(?: uur)? ?(?:-|–|tot|en) ?(\d{1,2})[.:](\d{2})/);
  return m ? m.slice(1).map(Number) : null;
};
const uur = (d, u, m) => nl(d[0], d[1], d[2], u, m);
const erna = d => nl(d[0], d[1], d[2] + 1);

function maakPerioden(wanneer, uren) {
  if (wanneer.dagen) return wanneer.dagen.map(d => uren ? [uur(d, uren[0], uren[1]), uur(d, uren[2], uren[3])] : [nl(...d), erna(d)]);
  if (!uren) return [[nl(...wanneer.van), erna(wanneer.tot)]];
  const uit = [];
  for (let t = Date.UTC(...wanneer.van); t <= Date.UTC(...wanneer.tot); t += dag) {
    const x = new Date(t), d = [x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()];
    if (x.getUTCDay() % 6) uit.push([uur(d, uren[0], uren[1]), uur(d, uren[2], uren[3])]);
  }
  return uit;
}

const dichtRe = /(afgesloten|afsluiting|weer dicht|gestremd|stremming|geen (?:doorgaand )?verkeer mogelijk|einde.{0,20}openstelling)/i;
// Water of een parkeerplaats telt alleen als dat zelf is afgesloten, dus als het ervoor staat.
const nietDichtRe = /(\bniet afgesloten|\bgeen\b.{0,25}afsluiting|gaat niet door|gaan niet door|opgeheven|beëindigd|fietsverkeer|gedeeltelijke? af|halve|(?:verlichting|water|waterleiding|watervoorziening|parkeerplaats)\b.{0,80}(?:afgesloten|afsluiting))/i;
// Zonder datum telt een zin alleen als er staat dat de weg nu dicht is.
const nuDichtRe = /^(?!.*\b(?:was|waren|geweest)\b).*(afgesloten|weer dicht|gestremd|geen (?:doorgaand )?verkeer mogelijk)/i;
const verwijstRe = /(deze dag|die dag|deze werkzaamheden|deze periode|die periode)/i;
const zijstraatRe = /(ijssellaan|breekade|geitenwei)/i;
const busRe = /\b(bus|buslijn)\b/i;
const openRe = /(openstelling|opengesteld|weer open|weer bereikbaar)/i;
/** Open op bepaalde uren of dagen is geen openstelling: dan blijft de planning gelden. */
const deelsOpenRe = /(\d{1,2}(?:[.:]\d{2})?(?: uur)? ?(?:-|–|tot|en) ?\d{1,2}(?:[.:]\d{2}| ?uur)|overdag|werktijden|werkdagen|weekend|spits|'s (?:ochtends|middags|avonds|nachts))/i;
const overOpenRe = /(\bopen|bereikbaar|dicht|afgesloten)/i;
const pauzeRe = /(openstelling|opengesteld|open te stellen|\bpauze|middag|\b12[.:]00)/i;
const plekRe = /(\bbij\b|t\.?h\.?v|ter hoogte|\bnr\b|nummer)/i;

const tijdRegelRe = /^(?:van |tussen )?(\d{1,2})[.:](\d{2})(?: uur)? ?(?:-|–|tot|en) ?(\d{1,2})[.:](\d{2})(?: uur)?: ?(.+)/i;
/**
 * Tijden per regel, zoals "09.00 tot 12.00 uur: afgesloten." en "12.00 tot 13.00 uur: open".
 * Geeft { dicht, pauzes } met vensters [uur, minuut, uur, minuut]. Null als één regel onduidelijk is,
 * als de tijden niet op elkaar aansluiten, of als er niet bij staat dat het om werkdagen gaat.
 */
function leesRooster(b) {
  if (!/werkdagen/i.test(b.tekst)) return null;
  const rijen = b.body.flatMap(r => {
    const m = r.match(tijdRegelRe);
    return m ? [{ venster: m.slice(1, 5).map(Number), dicht: /^(?:afgesloten|dicht)\b/i.test(m[5]), open: /^open\b/i.test(m[5]) && !dichtRe.test(m[5]) }] : [];
  });
  const sluitAan = rijen.every((r, i) => !i || r.venster[0] === rijen[i - 1].venster[2] && r.venster[1] === rijen[i - 1].venster[3]);
  if (rijen.length < 2 || !sluitAan || !rijen.every(r => r.dicht || r.open) || !rijen[0].dicht || !rijen.at(-1).dicht) return null;
  return { dicht: rijen.filter(r => r.dicht).map(r => r.venster), pauzes: rijen.filter(r => r.open).map(r => r.venster) };
}

const zinnenIn = lijst => lijst.flatMap(r => r.split(/(?<=[.!?]) /));

/** berichten: [{ kant, createdAt, content }]. Alles wat niet met zekerheid te lezen is, komt in twijfel. */
export function leesBerichten(berichten, nu = new Date()) {
  const lijst = berichten.map(b => {
    const r = regels(b.content).filter(x => !/^herhaling( bericht)?:?$/i.test(x));
    const titel = r[0] ?? "", tekst = r.join(" "), body = r.slice(1);
    const weg = wegIn(titel);
    const kanten = weg ? kantenVan(b.kant, weg, tekst) : [];
    return { kant: b.kant, op: new Date(b.createdAt), titel, tekst, body, weg, kanten,
      opent: !!weg && openRe.test(titel) && !/(\bniet\b|\bgeen\b|vanaf|einde)/i.test(titel) && !leesDatum(titel, new Date(b.createdAt))
        && !zinnenIn(r).some(z => deelsOpenRe.test(z) && overOpenRe.test(z)),
      sluit: !!weg && dichtRe.test(titel) && !nietDichtRe.test(titel) };
  }).filter(b => b.op <= nu).sort((a, b) => a.op - b.op);

  const hervattingen = lijst.flatMap(b => {
    const m = b.tekst.match(new RegExp(`(\\d{1,2}) (${maandRe}) (\\d{4}) worden de werkzaamheden hervat`, "i"));
    return m ? [nl(Number(m[3]), maandNr(m[2]), Number(m[1]), 7)] : [];
  });
  const raakt = (kant, weg, b) => b.kanten.includes(kant) && (kant === "krimpen" || weg === b.weg || weg === "IJsseldijk" || weg === "dijk" || b.weg === "IJsseldijk");
  const zinnenVan = b => zinnenIn(b.body);
  /** Wanneer geldt de afsluiting uit dit bericht? Null als er geen datum staat. */
  const wanneerVan = b => {
    const inTitel = leesDatum(b.titel, b.op);
    if (inTitel) return inTitel;
    const zin = zinnenVan(b).find(z => leesDatum(z, b.op));
    const d = zin && leesDatum(zin, b.op);
    return d ? (d.dagen && !dichtRe.test(zin) ? { van: d.dagen[0], tot: null } : d) : null;
  };
  /** Een aangekondigde afsluiting beëindigt een openstelling pas als die afsluiting begint. */
  const beginVan = b => {
    const w = wanneerVan(b), eerste = w && (w.van ?? w.dagen[0]);
    return new Date(Math.max(b.op, eerste ? nl(...eerste) : 0));
  };

  const openingen = [], sluitingen = [], twijfel = [], pauzes = [];
  const voegToe = (doel, b, kant, weg, perioden, extra = {}) => {
    // Een later "weer open" beëindigt wat dan al dicht was.
    const open = lijst.find(c => c.op > b.op && c.opent && raakt(kant, weg, c))?.op;
    const over = perioden
      .map(([van, tot]) => open && van <= open && open < tot ? [van, open] : [van, tot])
      .filter(([van, tot]) => tot > nu && tot > van).map(p => p.map(iso));
    if (over.length) doel.push({ kant, weg, soort: "dicht", bron: "kijk", perioden: over, ...extra });
  };

  for (const b of lijst) {
    for (const kant of b.kanten) {
      if (b.opent) {
        const einden = [b.op.getTime() + 14 * dag, ...hervattingen.filter(h => h > b.op)];
        einden.push(...lijst.filter(c => c.op > b.op && c.sluit && raakt(kant, b.weg, c)).map(beginVan));
        const tot = new Date(Math.min(...einden));
        if (tot > nu) openingen.push({ kant, weg: b.weg, van: iso(b.op), tot: iso(tot), zeker: b.kanten.length === 1 && !plekRe.test(b.titel) });
        continue;
      }
      if (!b.sluit) continue;

      const zinnen = zinnenVan(b);
      // Uren in een zin over een openstelling zijn niet de uren van de afsluiting.
      const vakken = zinnen.filter(z => dichtRe.test(z) && !/\bopen/i.test(z)).map(urenIn).filter(Boolean);
      const wanneer = wanneerVan(b);
      const rooster = wanneer?.van ? leesRooster(b) : null;
      // Noemt KIJK verschillende tijden die niet als rooster te lezen zijn, dan is de hele dag onzeker.
      const onduidelijk = !rooster && !urenIn(b.titel) && (new Set(vakken.map(String)).size > 1 || b.body.filter(r => tijdRegelRe.test(r)).length > 1);
      const uren = urenIn(b.titel) ?? (onduidelijk ? null : vakken[0] ?? null);
      const doel = b.kanten.length === 1 && !busRe.test(b.titel) && !onduidelijk ? sluitingen : twijfel;
      if (/(diverse|meerdere|verschillende|toelichting)/i.test(b.titel)) {
        voegToe(twijfel, b, kant, b.weg, [[b.op, new Date(b.op.getTime() + 7 * dag)]]);
      } else if (!wanneer) {
        // Zonder datum is het nu: een dag zeker, daarna onzeker.
        const morgen = new Date(b.op.getTime() + dag);
        voegToe(doel, b, kant, b.weg, [[b.op, morgen]]);
        voegToe(twijfel, b, kant, b.weg, [[morgen, new Date(b.op.getTime() + 7 * dag)]]);
      } else if (rooster) {
        const start = nl(...wanneer.van);
        const eind = wanneer.tot ?? leesEind(b.tekst, start, b.op);
        const opvolger = lijst.find(c => c.op > b.op && (c.sluit || c.opent) && raakt(kant, b.weg, c))?.op;
        const na = n => [wanneer.van[0], wanneer.van[1], wanneer.van[2] + n];
        const vensters = (van, tot) => rooster.dicht.flatMap(u => maakPerioden({ van, tot }, u)).sort((x, y) => x[0] - y[0]);
        voegToe(doel, b, kant, b.weg, vensters(wanneer.van, eind ?? na(13)));
        // Ook de twijfel daarna geldt alleen in de genoemde uren.
        if (!eind) voegToe(twijfel, b, kant, b.weg, vensters(na(14), na(89)).filter(([van]) => !opvolger || van < opvolger));
        if (doel === sluitingen && rooster.pauzes.length) {
          const stops = lijst.filter(c => c.op > b.op && (c.sluit || c.opent) && raakt(kant, b.weg, c)).map(c => c.sluit ? beginVan(c) : c.op);
          // Zegt KIJK later iets over de openstelling, dan rekenen we niet meer op de pauze.
          stops.push(...lijst.filter(c => c.op > b.op && !c.sluit && (c.kant ?? kant) === kant && pauzeRe.test(c.tekst)
            && zinnenIn([c.titel, ...c.body]).some(z => wegIn(z) === b.weg)).map(c => c.op));
          if (eind) stops.push(erna(eind));
          const tot = stops.length ? new Date(Math.min(...stops)) : null;
          if (!tot || tot > nu) pauzes.push({ kant, weg: b.weg, van: iso(start), tot: tot && iso(tot), dicht: rooster.dicht });
        }
      } else if (wanneer.van && !wanneer.tot) {
        const start = nl(...wanneer.van);
        const eind = leesEind(b.tekst, start, b.op);
        const los = new Date(start.getTime() + 14 * dag);
        const totDag = eind ?? [los.getFullYear(), los.getMonth(), los.getDate()];
        voegToe(doel, b, kant, b.weg, maakPerioden({ van: wanneer.van, tot: totDag }, uren));
        // Geen einddatum genoemd: na twee weken onzeker, tot een nieuw bericht over dezelfde weg.
        const opvolger = lijst.find(c => c.op > b.op && (c.sluit || c.opent) && raakt(kant, b.weg, c))?.op;
        if (!eind) voegToe(twijfel, b, kant, b.weg, [[los, opvolger && opvolger > los ? opvolger : new Date(start.getTime() + 90 * dag)]]);
      } else {
        voegToe(doel, b, kant, b.weg, maakPerioden(wanneer, uren));
        if (/weekend/i.test(b.titel) && wanneer.dagen) {
          // "Komend weekend": onzeker tot maandagochtend.
          const d = wanneer.dagen[0], naarMaandag = (8 - new Date(Date.UTC(...d)).getUTCDay()) % 7 || 7;
          voegToe(twijfel, b, kant, b.weg, [[nl(...d), nl(d[0], d[1], d[2] + naarMaandag, 7)]]);
        }
      }
    }

    // Staat de afsluiting alleen in de tekst, dan is dat reden voor twijfel.
    if (!b.sluit && !b.opent) {
      let eerder = null;
      for (const zin of [b.titel, ...zinnenVan(b)]) {
        const eigen = leesDatum(zin, b.op);
        const d = eigen ?? (verwijstRe.test(zin) ? eerder : null);
        eerder = eigen ?? eerder;
        // Noemt KIJK geen dijkweg en ook geen zijstraat, dan gaat het over de dijk in dat werkgebied.
        const weg = wegIn(zin) ?? b.weg ?? (zijstraatRe.test(b.titel + zin) ? null : wegIn(b.tekst) ?? (b.kant && "dijk"));
        if (!weg || !dichtRe.test(zin) || nietDichtRe.test(zin)) continue;
        if (!d) {
          if (zin !== b.titel && !nuDichtRe.test(zin)) continue;
          for (const kant of kantenVan(b.kant, weg, b.tekst)) voegToe(twijfel, b, kant, weg, [[b.op, new Date(b.op.getTime() + 7 * dag)]]);
          continue;
        }
        const wanneer = d.van && !d.tot ? { van: d.van, tot: leesEind(zin, nl(...d.van), b.op) ?? d.van } : d;
        for (const kant of kantenVan(b.kant, weg, b.tekst)) voegToe(twijfel, b, kant, weg, maakPerioden(wanneer, urenIn(zin)), { losGenoemd: true });
      }
    }
  }
  return { openingen, sluitingen, twijfel, pauzes };
}

const totRe = "\\b(?:t/m|tot en met|tot)(?: aan)?(?: na)?(?: in)?(?: het| de)? ";
const eindDatumRe = new RegExp(`${totRe}${dagNaam}(\\d{1,2})(?: (${maandRe})|[-/](\\d{1,2})(?!\\d))(?:[ /-](20\\d{2}))?(?!,? ?(?:min|uur|m\\b|meter|km|%))(?:,? (?:om )?(\\d{1,2})[.:](\\d{2}))?`, "gi");
const eindMaandRe = new RegExp(`${totRe}(?:(begin|half|medio|eind)(?: van)? )?(${maandRe})(?: (20\\d{2}))?`, "gi");
const eindJaarRe = new RegExp(`${totRe}(begin|voorjaar|half|medio|zomer|najaar|eind)(?: van)? (20\\d{2})`, "gi");
/** Een ruwe aanduiding telt tot en met het eind van deze maand. */
const ruweMaand = { begin: 3, voorjaar: 6, half: 7, medio: 7, zomer: 9, najaar: 12, eind: 12 };

/** De laatste einddatum die in een kaarttekst staat, of null. */
function eindInTekst(tekst, van) {
  const einden = [];
  for (const m of tekst.matchAll(eindDatumRe)) {
    const maand = m[2] ? maandNr(m[2]) : Number(m[3]) - 1;
    if (maand < 0 || maand > 11 || m[1] < 1 || m[1] > 31) continue;
    const d = datum(m[1], maand, m[4], van);
    einden.push(m[5] ? uur(d, Number(m[5]), Number(m[6])) : erna(d));
  }
  for (const m of tekst.matchAll(eindMaandRe)) {
    const maand = maandNr(m[2]), nr = { begin: 7, half: 15, medio: 15 }[m[1]?.toLowerCase()] ?? 0;
    const [jaar] = datum(nr || 28, maand, m[3], van);
    einden.push(nr ? nl(jaar, maand, nr + 1) : nl(jaar, maand + 1, 1));
  }
  for (const m of tekst.matchAll(eindJaarRe)) einden.push(nl(Number(m[2]), ruweMaand[m[1].toLowerCase()], 1));
  return einden.length ? new Date(Math.max(...einden)) : null;
}

/** Afsluitingen op de kaart van bereikbaarheidkijk.nl. Die loopt soms achter, dus alleen is hij niet genoeg voor "dicht". */
/** "In ieder geval tot": de kaart noemt alleen een ondergrens. */
const openEindRe = /(?:in (?:ieder|elk) geval|voorlopig|minimaal|minstens) (?:nog )?(?:t\/m|tot)/i;

export function leesKaart(kaart, nu = new Date()) {
  if (!kaart?.features?.length) throw new Error("KIJK-kaart is leeg");
  return kaart.features.flatMap(f => {
    const p = f.properties, tekst = regels(p.description ?? "").join(" ");
    const [lon, lat] = f.geometry?.geometries?.[0]?.coordinates ?? f.geometry?.coordinates ?? [];
    const weg = wegIn(tekst) ?? wegIn(p.name ?? "");
    const van = new Date(p.beginDate + "Z"), veld = new Date(p.endDate + "Z"), genoemd = eindInTekst(tekst, van);
    // Het datumveld loopt soms achter op de tekst. Dan geldt de laatste datum.
    const tot = genoemd > veld ? genoemd : veld;
    const openEinde = openEindRe.test(tekst);
    if (!weg || !/afsluiting|afgesloten/i.test(`${p.type} ${tekst}`) || !(tot > nu || openEinde)) return [];
    if (!(lat > 51.915 && lat < 52.01 && lon > 4.6 && lon < 4.7)) return [];
    return [{ kant: lat < 51.932 ? "krimpen" : "gouda", weg, perioden: [[iso(van), iso(tot)]], ...(openEinde && { openEinde: `${p.poiId} ${p.endDate}` }) }];
  });
}

/**
 * Een kaartafsluiting met open einde blijft gelden tot KIJK de kaart bijwerkt, of tot een afsluiting begint
 * waarvan een andere bron voor dezelfde weg de tijden geeft. Dat begin onthouden we in `vervangen`,
 * zodat de twijfel niet terugkomt als die planning weer afloopt.
 */
export function rekKaart(kaart, sluitingen, eerder = {}, nu = new Date()) {
  const vervangen = {};
  const uit = kaart.flatMap(({ openEinde, ...m }) => {
    if (!openEinde) return [m];
    const [van, tot] = m.perioden[0];
    const starts = sluitingen.filter(s => s.soort === "dicht" && s.kant === m.kant && s.weg === m.weg)
      .map(s => s.sinds ?? s.perioden[0][0]).filter(s => s >= tot).sort();
    const eind = eerder[openEinde] ?? starts[0] ?? iso(new Date(Math.max(new Date(tot), nu.getTime() + 14 * dag)));
    if (eerder[openEinde] || starts[0] && new Date(eind) <= nu) vervangen[openEinde] = eind;
    return new Date(eind) > nu ? [{ ...m, perioden: [[van, eind]] }] : [];
  });
  return { kaart: uit, vervangen };
}

/**
 * Meldt KIJK een pauze in een dagafsluiting, dan knippen we die uit de planning van dezelfde weg.
 * Alleen als de geplande tijden precies die van KIJK zijn, van de eerste tot de laatste afsluiting op die dag.
 * Wijkt de planning af, dan blijft de hele afsluiting staan.
 */
export function knipPauzes(meldingen, pauzes) {
  return meldingen.map(m => m.soort !== "dicht" ? m : { ...m, perioden: m.perioden.flatMap(([van, tot]) => {
    const p = pauzes.find(p => p.kant === m.kant && p.weg === m.weg && p.van <= van && (!p.tot || tot <= p.tot));
    if (!p) return [[van, tot]];
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(van)).split("-").map(Number);
    const delen = p.dicht.map(([u, min, u2, min2]) => [iso(nl(d[0], d[1] - 1, d[2], u, min)), iso(nl(d[0], d[1] - 1, d[2], u2, min2))]);
    return delen[0][0] === van && delen.at(-1)[1] === tot ? delen : [[van, tot]];
  }) });
}

/**
 * Een openstelling haalt afsluitingen weg die op dat moment al liepen, ook als NDW die per dag plant.
 * Afsluitingen die pas later beginnen blijven staan.
 * Gaat het bericht maar over één plek, dan wordt een NDW-afsluiting op die weg onzeker in plaats van open.
 */
export function verwerk(meldingen, openingen) {
  const zeker = [], onzeker = [];
  for (const m of meldingen) {
    if (m.soort === "hinder") { zeker.push(m); continue; }
    let perioden = m.perioden;
    for (const o of openingen.filter(o => o.kant === m.kant && (o.kant === "krimpen" || o.weg === m.weg || o.weg === "IJsseldijk"))) {
      perioden = perioden.flatMap(([van, tot]) => {
        const liep = van <= o.van || (m.sinds && m.sinds <= o.van && van < o.tot);
        if (!liep || tot <= o.van) return [[van, tot]];
        if (!o.zeker) onzeker.push({ kant: m.kant, weg: m.weg, perioden: [[van > o.van ? van : o.van, o.tot < tot ? o.tot : tot]] });
        return o.tot < tot ? [[o.tot, tot]] : [];
      });
    }
    if (perioden.length) zeker.push({ ...m, perioden });
  }
  return { zeker, onzeker };
}
