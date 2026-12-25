"use strict";

// Alles wat per dorp of gemeente verschilt. De links staan in index.html.
const GEBIED = {
  gegevens: "https://raw.githubusercontent.com/ouderkerknu/ouderkerknu.github.io/main/data/dijk.json",
  // Adres van de meldingendienst bij Cloudflare. Leeg: de pagina werkt zonder.
  meldingen: "https://ouderkerknu.buurtpreventiepolderpark.workers.dev/meldingen",
  bezoek: "https://ouderkerknu.buurtpreventiepolderpark.workers.dev/bezoek",
  berichten: "https://ouderkerknu.buurtpreventiepolderpark.workers.dev/berichten",
  routes: ["krimpen", "gouda"],
};
const TITELS = { open: "Open", deels: "Deels dicht", dicht: "Dicht", twijfel: "Niet zeker", mogelijk: "Mogelijk open", onbekend: "Onbekend" };

/** Uitleg die naast "Open" en de datum van de volgende afsluiting niets toevoegt. */
const VANZELF = ["Tijdelijk opengesteld", "Geen afsluiting gemeld"];

const KWARTIER = 15 * 60e3;

let bestand = null;
let geladen = false;
let bezig = false;
let meldingen = null; // null: nog niets van de meldingendienst gehoord
let keuze = {};

function teken() {
  const nu = new Date();
  document.documentElement.dataset.dagdeel = dagdeel(nu);
  if (!geladen) return;
  for (const route of GEBIED.routes) {
    const tegel = document.getElementById(route);
    const status = metMeldingen(bepaal(route, bestand, nu), (meldingen ?? []).filter(m => m.kant === route), nu);
    tegel.dataset.stand = status.stand;
    tegel.querySelector(".titel").textContent = TITELS[status.stand];
    tegel.querySelector(".uitleg").textContent = VANZELF.includes(status.uitleg) && status.straks ? "" : status.uitleg;
    tegel.querySelector(".straks").textContent = status.straks ?? "";
    tegel.querySelector(".melding").hidden = !status.melding;
    tegel.querySelector(".melding span").textContent = status.melding ?? "";
  }
  document.getElementById("bijgewerkt").textContent = bestand ? `Bijgewerkt ${bijgewerktTekst(bestand.bijgewerkt)}` : "";
  const meld = document.getElementById("meld");
  meld.hidden = !meldingen;
  meld.textContent = Object.keys(eigenMeldingen()).length ? "Bedankt! Nog iets melden?" : "Net langsgereden? Klopt het?";
  pasTitels();
}

/** Lange titels krimpen op smalle schermen, tot 60 procent. */
function pasTitels() {
  for (const titel of document.querySelectorAll(".titel")) {
    titel.style.fontSize = "";
    const schaal = titel.clientWidth / titel.scrollWidth;
    if (schaal < 1) titel.style.fontSize = `${Math.max(0.6, schaal * 0.99) * 2.25}rem`;
  }
}

/** Haalt JSON op en geeft het na 15 seconden op. */
async function haal(adres, opties) {
  const stop = new AbortController();
  const wekker = setTimeout(() => stop.abort(), 15e3);
  try {
    const antwoord = await fetch(adres, { cache: "no-store", signal: stop.signal, ...opties });
    if (!antwoord.ok) throw Object.assign(new Error(`${adres} gaf ${antwoord.status}`), { status: antwoord.status });
    return await antwoord.json();
  } finally {
    clearTimeout(wekker);
  }
}

async function haalMeldingen() {
  if (!GEBIED.meldingen) return;
  try {
    meldingen = leesMeldingen(await haal(GEBIED.meldingen));
  } catch (fout) {
    // Eerdere meldingen blijven staan tot ze na twee uur verlopen.
    console.warn(fout);
  }
  teken();
}

async function ververs() {
  teken();
  telBezoek();
  laadNieuweVersie();
  if (bezig) return;
  bezig = true;
  const metMensen = haalMeldingen();
  try {
    bestand = leesBestand(await haal(GEBIED.gegevens));
  } catch (fout) {
    // Het vorige bestand blijft gelden. Na zes uur wordt dat vanzelf "Onbekend".
    console.warn(fout);
  }
  // Even wachten op de meldingen, anders staat er eerst kort "Open" terwijl er net "dicht" is gemeld.
  await Promise.race([metMensen, new Promise(klaar => setTimeout(klaar, 3e3))]);
  bezig = false;
  geladen = true;
  teken();
}

/** Opslag op de telefoon zelf. In een privévenster kan die ontbreken. */
function bewaard(naam) { try { return localStorage.getItem(naam) ?? 0; } catch { return 0; } }
function bewaar(naam, waarde) { try { localStorage.setItem(naam, waarde); } catch {} }

/** Een webapp op het beginscherm blijft in het geheugen staan. Is er een nieuwe versie van de pagina, dan laadt hij opnieuw. */
async function laadNieuweVersie() {
  const versie = tekst => tekst.match(/pagina\.js\?v=(\d+)/)?.[1];
  try {
    const antwoord = await fetch(location.pathname, { cache: "reload" });
    const nieuw = antwoord.ok && versie(await antwoord.text());
    if (!nieuw || !(nieuw > +versie(document.scripts[document.scripts.length - 1].src)) || document.querySelector("dialog[open]")) return;
    // Per versie één poging, anders blijft hij laden als de telefoon toch de oude bewaart.
    if (sessionStorage.getItem("versie") === nieuw) return;
    sessionStorage.setItem("versie", nieuw);
    location.replace(`${location.pathname}?v=${nieuw}`);
  } catch (fout) {
    console.warn(fout);
  }
}

/** Telt deze telefoon hooguit één keer per dag mee. Alleen het dagtotaal gaat omhoog; er gaat niets over de bezoeker mee. */
async function telBezoek() {
  const dag = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  if (!GEBIED.bezoek || document.hidden || bewaard("geteld") === dag) return;
  bewaar("geteld", dag);
  if (bewaard("geteld") !== dag) return; // Zonder opslag zou elk bezoek opnieuw meetellen.
  try {
    if (!(await fetch(GEBIED.bezoek, { method: "POST" })).ok) throw new Error("Tellen lukte niet");
  } catch (fout) {
    console.warn(fout);
    bewaar("geteld", "");
  }
}

const el = id => document.getElementById(id);

/** Wat deze telefoon het laatste kwartier meldde, per kant. Dat is nog aan te passen. */
function eigenMeldingen() {
  let eigen;
  try { eigen = JSON.parse(bewaard("eigen")) || {}; } catch { eigen = {}; }
  return Object.fromEntries(Object.entries(eigen).filter(([, m]) => Date.now() - m.tijd < KWARTIER));
}

/** Alleen wat anders is dan de eigen melding. Een uitgezette keuze trekt de melding in (null). */
function wijzigingen() {
  const eigen = eigenMeldingen();
  return Object.fromEntries(GEBIED.routes.map(kant => [kant, keuze[kant] ?? null]).filter(([kant, stand]) => stand !== (eigen[kant]?.stand ?? null)));
}

function tekenKeuze() {
  const eigen = eigenMeldingen();
  for (const rij of document.querySelectorAll(".kies")) {
    const kant = rij.dataset.kant;
    const stand = el(kant).dataset.stand;
    el(`nu-${kant}`).textContent = eigen[kant] ? `Aanpassen tot ${tijd(new Date(eigen[kant].tijd + KWARTIER))}` : `Nu: ${TITELS[stand]}`;
    const knoppen = rij.querySelectorAll("button");
    antwoorden(stand).forEach(([waarde, tekst], i) => {
      knoppen[i].textContent = tekst;
      knoppen[i].dataset.kies = waarde;
      knoppen[i].setAttribute("aria-pressed", keuze[kant] === waarde);
    });
  }
  el("verstuur").disabled = !Object.keys(wijzigingen()).length;
}

async function verstuur() {
  const standen = wijzigingen();
  el("verstuur").disabled = true;
  el("mislukt").textContent = "";
  const telefoon = bewaard("telefoon") || crypto.randomUUID();
  bewaar("telefoon", telefoon);
  try {
    // Zonder Content-Type application/json hoeft de browser niet eerst toestemming te vragen.
    meldingen = leesMeldingen(await haal(GEBIED.meldingen, { method: "POST", body: JSON.stringify({ telefoon, standen }) }));
    const eigen = eigenMeldingen();
    for (const [kant, stand] of Object.entries(standen)) {
      if (stand) eigen[kant] = { stand, tijd: eigen[kant]?.tijd ?? Date.now() };
      else delete eigen[kant];
    }
    bewaar("eigen", JSON.stringify(eigen));
    el("blad").close();
    teken();
  } catch (fout) {
    console.warn(fout);
    el("mislukt").textContent = fout.status === 429 ? "Er is hier net al vaak gemeld. Probeer het later." : "Melden lukt nu niet. Probeer het later.";
    el("verstuur").disabled = false;
  }
}

el("meld").addEventListener("click", () => { keuze = Object.fromEntries(Object.entries(eigenMeldingen()).map(([kant, m]) => [kant, m.stand])); el("mislukt").textContent = ""; tekenKeuze(); el("blad").showModal(); });
el("sluit").addEventListener("click", () => el("blad").close());
el("blad").addEventListener("click", e => { if (e.target === el("blad")) el("blad").close(); });
el("info").addEventListener("click", () => el("infoblad").showModal());
el("infosluit").addEventListener("click", () => el("infoblad").close());
el("infoblad").addEventListener("click", e => { if (e.target === el("infoblad")) el("infoblad").close(); });
el("verstuur").addEventListener("click", verstuur);
for (const rij of document.querySelectorAll(".kies")) rij.addEventListener("click", e => {
  const knop = e.target.closest("button");
  if (!knop) return;
  const { kant } = rij.dataset;
  if (keuze[kant] === knop.dataset.kies) delete keuze[kant]; else keuze[kant] = knop.dataset.kies;
  tekenKeuze();
});

addEventListener("resize", pasTitels);
addEventListener("pageshow", e => { if (e.persisted) ververs(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) ververs(); });
setInterval(() => { if (!document.hidden) ververs(); }, 300e3);
ververs();
