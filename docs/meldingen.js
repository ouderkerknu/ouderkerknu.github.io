// Meldingen van mensen die net langs de dijk reden, naast de status uit de bronnen.
"use strict";

/** Zo lang telt een melding zeker mee, ook over middernacht heen. */
const MELDING_VERS = 2 * UUR;
/** Zoveel telefoons moeten achter elkaar hetzelfde melden om tegen de bronnen in te gaan. */
const GENOEG = 2;

/**
 * Voegt meldingen toe aan de status uit de bronnen. Een melding blijft met de tijd erbij staan tot middernacht.
 * Losse meldingen overrulen de bronnen niet: "dicht" maakt van Open hooguit "Niet zeker", "open" verandert niets.
 * Zijn de laatste twee gelijk, dan wel: twee keer "dicht" wordt "Dicht", twee keer "open" wordt "Mogelijk open".
 * "Dicht" telt de hele dag mee, "Mogelijk open" vervalt na twee uur. Dan geldt de bron weer.
 * Spreken de laatste twee elkaar binnen twee uur tegen, dan tellen de meldingen niet mee. Anders geldt de nieuwste.
 */
function metMeldingen(status, meldingen, nu) {
  const recent = meldingen.filter(m => nu - m.tijd < MELDING_VERS || zelfdeDag(m.tijd, nu)).sort((a, b) => a.tijd - b.tijd);
  if (!recent.length) return { ...status, melding: null, gemeld: null };

  const laatste = recent.at(-1);
  const laatsteAnders = recent.findLast(m => m.stand !== laatste.stand);
  const gelijk = recent.length - 1 - recent.lastIndexOf(laatsteAnders);
  const genoeg = gelijk >= GENOEG;
  const tegenspraak = !genoeg && laatsteAnders && laatste.tijd - laatsteAnders.tijd < MELDING_VERS;
  // Spreken mensen elkaar tegen, dan gelden alleen de bronnen. Maar nooit "Open" bij twijfel.
  if (tegenspraak && status.stand === "open") {
    return { ...status, stand: "twijfel", uitleg: "Volgens de bronnen open", melding: "Meldingen verschillen", gemeld: "twijfel" };
  }
  if (tegenspraak) return { ...status, melding: null, gemeld: null };

  const woord = { open: "Open", dicht: "Dicht" };
  const melding = `${laatste.stand === status.stand ? "Bevestigd" : `${woord[laatste.stand]} gemeld`}, ${tijd(laatste.tijd)}${gelijk > 1 ? ` (${gelijk}x)` : ""}`;
  const gemeld = laatste.stand;

  if (genoeg && laatste.stand === "dicht") {
    return { ...status, stand: "dicht", uitleg: status.stand === "open" ? "Volgens de bronnen open" : status.uitleg, melding, gemeld };
  }
  if (genoeg && nu - recent.at(-GENOEG).tijd < MELDING_VERS && ["dicht", "twijfel", "onbekend"].includes(status.stand)) {
    return { ...status, stand: "mogelijk", uitleg: status.uitleg.replace("Volgens planning tot", "Planning: dicht tot"), melding, gemeld };
  }
  if (laatste.stand === "dicht" && (status.stand === "open" || status.stand === "deels")) {
    return { ...status, stand: "twijfel", uitleg: status.stand === "open" ? "Volgens de bronnen open" : status.uitleg, melding, gemeld };
  }
  // De melding zegt al genoeg, dus een regel minder op de tegel.
  if (status.uitleg === "Geen afsluiting gemeld") return { ...status, uitleg: "", melding, gemeld };
  return { ...status, melding, gemeld };
}

/**
 * De meldingen van een kant die nog iets zeggen. Gaat de dijk volgens planning open of dicht,
 * dan vervallen de meldingen van daarvoor. Hoe vers de bronnen zijn, doet hier niet mee.
 */
function sindsWissel(kant, bestand, meldingen, nu) {
  const hier = meldingen.filter(m => m.kant === kant);
  if (!bestand) return hier;
  const gepland = t => bepaal(kant, { ...bestand, bijgewerkt: t, bronnen: bestand.bronnen.map(() => t) }, t).stand;
  const grenzen = [...bestand.meldingen, ...bestand.twijfel].filter(m => m.kant === kant).flatMap(m => m.perioden.flat())
    .concat(bestand.openingen.filter(o => o.kant === kant).flatMap(o => [o.van, o.tot]));
  const stand = gepland(nu);
  // Ook tussendoor mag er niets veranderd zijn: open, dicht en weer open is een nieuwe situatie.
  return hier.filter(m => [m.tijd, ...grenzen.filter(g => g > m.tijd && g <= nu)].every(t => gepland(t) === stand));
}

/** De twee antwoorden bij de status die er nu staat. Is die niet duidelijk open of dicht, dan valt er niets te bevestigen. */
function antwoorden(stand) {
  if (stand === "open") return [["open", "Klopt"], ["dicht", "Nee, dicht"]];
  if (stand === "dicht") return [["dicht", "Klopt"], ["open", "Nee, open"]];
  return [["open", "Open"], ["dicht", "Dicht"]];
}

/** Leest het antwoord van de meldingendienst. Wat niet klopt, telt niet mee. */
function leesMeldingen(json) {
  return json.meldingen
    .filter(m => typeof m.kant === "string" && ["open", "dicht"].includes(m.stand) && Number.isFinite(m.tijd))
    .map(m => ({ kant: m.kant, stand: m.stand, tijd: new Date(m.tijd) }));
}

if (typeof module !== "undefined") module.exports = { metMeldingen, sindsWissel, antwoorden, leesMeldingen };
