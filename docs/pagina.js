"use strict";

// Alles wat per dorp of gemeente verschilt.
const GEBIED = {
  gegevens: "https://raw.githubusercontent.com/ouderkerknu/ouderkerknu.github.io/main/data/dijk.json",
  kaart: "https://bereikbaarheidkijk.nl/",
  routes: {
    krimpen: "https://debouw.app/projects/kijk-ouderkerk-a-d-ijssel-krimpen-a-d-ijssel",
    gouda: "https://debouw.app/projects/kijk-gouderak-lageweg",
  },
};
const TITELS = { open: "Open", deels: "Deels dicht", dicht: "Dicht", twijfel: "Niet zeker", onbekend: "Onbekend" };

let bestand = null;
let geladen = false;
let bezig = false;

function teken() {
  const nu = new Date();
  document.documentElement.dataset.dagdeel = dagdeel(nu);
  if (!geladen) return;
  for (const [route, info] of Object.entries(GEBIED.routes)) {
    const tegel = document.getElementById(route);
    const status = bepaal(route, bestand, nu);
    tegel.dataset.stand = status.stand;
    tegel.href = status.opKaart ? GEBIED.kaart : info;
    tegel.querySelector(".titel").textContent = TITELS[status.stand];
    tegel.querySelector(".uitleg").textContent = status.uitleg;
    tegel.querySelector(".straks").textContent = status.straks ?? "";
  }
  document.getElementById("bijgewerkt").textContent = bestand ? `Bijgewerkt ${bijgewerktTekst(bestand.bijgewerkt)}` : "";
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

async function ververs() {
  teken();
  if (bezig) return;
  bezig = true;
  const stop = new AbortController();
  const wekker = setTimeout(() => stop.abort(), 15e3);
  try {
    const antwoord = await fetch(GEBIED.gegevens, { cache: "no-store", signal: stop.signal });
    if (!antwoord.ok) throw new Error(`GitHub gaf ${antwoord.status}`);
    bestand = leesBestand(await antwoord.json());
  } catch (fout) {
    // Het vorige bestand blijft gelden. Na zes uur wordt dat vanzelf "Onbekend".
    console.warn(fout);
  }
  clearTimeout(wekker);
  bezig = false;
  geladen = true;
  teken();
}

addEventListener("resize", pasTitels);
addEventListener("pageshow", e => { if (e.persisted) ververs(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) ververs(); });
setInterval(() => { if (!document.hidden) ververs(); }, 300e3);
ververs();
