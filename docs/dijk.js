// Statusregels. Zelfde uitkomst als Dijk.swift en Dagdeel.swift in de iOS-app: pas je hier iets aan, doe het daar ook.
"use strict";

const UUR = 3600e3;
const DAG = 24 * UUR;
const MAANDEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const klok = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Amsterdam", hourCycle: "h23",
  year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
});

function delen(datum) {
  const d = Object.fromEntries(klok.formatToParts(datum).map(p => [p.type, p.value]));
  return { jaar: +d.year, maand: +d.month, dag: +d.day, uur: +d.hour, minuut: d.minute };
}
const tijd = datum => { const d = delen(datum); return `${d.uur}:${d.minuut}`; };
const dagMaand = datum => { const d = delen(datum); return `${d.dag} ${MAANDEN[d.maand - 1]}`; };
const zelfdeDag = (a, b) => { const x = delen(a), y = delen(b); return x.jaar === y.jaar && x.maand === y.maand && x.dag === y.dag; };
const moment = (datum, nu) => zelfdeDag(datum, nu) ? tijd(datum) : dagMaand(datum);
const bijgewerktTekst = datum => { const d = delen(datum); return `${d.dag} ${MAANDEN[d.maand - 1].slice(0, 3).replace("maa", "mrt")} ${d.uur}:${d.minuut}`; };

/** Leest dijk.json streng: klopt er iets niet, dan telt het hele bestand niet mee. */
function leesBestand(json) {
  const datum = t => {
    if (typeof t !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:?\d\d)$/.test(t) || isNaN(Date.parse(t))) throw new Error("Ongeldige datum");
    return new Date(t);
  };
  const tekst = t => { if (typeof t !== "string") throw new Error("Ongeldige tekst"); return t; };
  const lijst = l => { if (!Array.isArray(l)) throw new Error("Ongeldige lijst"); return l; };
  const perioden = l => lijst(l).map(p => lijst(p).map(datum));
  return {
    bijgewerkt: datum(json.bijgewerkt),
    meldingen: lijst(json.meldingen).map(m => {
      if (!["dicht", "enkel", "hinder"].includes(m.soort)) throw new Error("Onbekende soort");
      return { kant: tekst(m.kant), weg: tekst(m.weg), soort: m.soort, perioden: perioden(m.perioden) };
    }),
    openingen: lijst(json.openingen ?? []).map(o => ({ kant: tekst(o.kant), van: datum(o.van), tot: datum(o.tot) })),
    twijfel: lijst(json.twijfel ?? []).map(t => ({ kant: tekst(t.kant), weg: tekst(t.weg), bron: t.bron == null ? null : tekst(t.bron), perioden: perioden(t.perioden) })),
    bronnen: ["berichten", "kaart"].map(b => json.bronnen?.[b] == null ? null : datum(json.bronnen[b])),
  };
}

function bepaal(route, bestand, nu) {
  const status = (stand, uitleg, straks = null, opKaart = false) => ({ stand, uitleg, straks, opKaart });

  // Na zes uur zonder verse gegevens zegt de pagina niets meer over open of dicht.
  if (!bestand || !(nu - bestand.bijgewerkt < 6 * UUR)) return status("onbekend", "Geen actuele gegevens");

  const loopt = p => p.length === 2 && p[0] <= nu && nu < p[1];
  const hier = bestand.meldingen.filter(m => m.kant === route && m.perioden.every(p => p.length === 2));
  const actief = soort => {
    let laatste = null;
    for (const m of hier) {
      if (m.soort !== soort) continue;
      for (const p of m.perioden) if (loopt(p) && (!laatste || p[1] > laatste.tot)) laatste = { weg: m.weg, tot: p[1] };
    }
    return laatste;
  };

  const dicht = actief("dicht");
  if (dicht) return status("dicht", `Volgens planning tot ${moment(dicht.tot, nu)}`);

  const straks = volgende(hier, nu);
  // "Open" staat er alleen als geen enkele bron iets anders zegt.
  const onzeker = bestand.twijfel.find(t => t.kant === route && t.perioden.some(loopt));
  if (onzeker) {
    const uitleg = onzeker.bron === "ndw" ? `NDW en KIJK spreken elkaar tegen over de ${onzeker.weg}`
      : onzeker.bron === "kijk" ? `KIJK schrijft over een afsluiting op de ${onzeker.weg}`
      : `Alleen de KIJK-kaart meldt een afsluiting op de ${onzeker.weg}`;
    return status("twijfel", uitleg, straks, onzeker.bron === "kaart");
  }
  if (bestand.bronnen.some(b => !b || nu - b > 6 * UUR)) return status("twijfel", "KIJK is nu niet te bereiken", straks);

  const deels = actief("enkel");
  if (deels) return status("deels", `Eén richting, tot ${moment(deels.tot, nu)}`, straks);
  if (bestand.openingen.some(o => o.kant === route && o.van <= nu && nu < o.tot)) return status("open", "Tijdelijk opengesteld", straks);
  const hinder = actief("hinder");
  if (hinder) return status("open", `Met hinder op de ${hinder.weg}`, straks);
  return status("open", "Geen afsluiting gemeld", straks);
}

function volgende(meldingen, nu) {
  let eerste = null;
  for (const m of meldingen) {
    if (m.soort !== "dicht") continue;
    for (const p of m.perioden) if (p[0] > nu && (!eerste || p[0] < eerste[0])) eerste = p;
  }
  if (!eerste || eerste[0] - nu >= 14 * DAG) return null;
  const [van, tot] = eerste;
  const dag = zelfdeDag(van, nu) ? "Vandaag" : dagMaand(van);
  return zelfdeDag(van, tot) ? `${dag} dicht, ${tijd(van)} tot ${tijd(tot)}` : `${dag} weer dicht, tot ${dagMaand(tot)}`;
}

/** Kiest de achtergrond bij de stand van de zon in Nederland. */
function dagdeel(nu) {
  const graden = Math.PI / 180;
  const { jaar, maand, dag } = delen(nu);
  const dagnummer = Math.round((Date.UTC(jaar, maand - 1, dag) - Date.UTC(jaar, 0, 0)) / DAG);
  const declinatie = -23.44 * graden * Math.cos(2 * Math.PI / 365 * (dagnummer + 10));
  const uurhoek = ((nu / UUR) % 24 + 4.6 / 15 - 12) * 15 * graden;
  const breedte = 52 * graden;
  const hoogte = Math.asin(Math.sin(breedte) * Math.sin(declinatie) + Math.cos(breedte) * Math.cos(declinatie) * Math.cos(uurhoek)) / graden;
  return hoogte >= 5 ? "dag" : hoogte >= -7 ? "avond" : "nacht";
}

if (typeof module !== "undefined") module.exports = { leesBestand, bepaal, dagdeel, bijgewerktTekst };
