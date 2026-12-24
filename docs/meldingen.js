// Meldingen van mensen die net langs de dijk reden, naast de status uit de bronnen.
"use strict";

const MELDING_GELDIG = 2 * UUR;
/** Zoveel telefoons moeten achter elkaar hetzelfde melden om tegen de bronnen in te gaan. */
const GENOEG = 2;

/**
 * Voegt meldingen toe aan de status uit de bronnen.
 * Losse meldingen overrulen de bronnen niet: "dicht" maakt van Open hooguit "Niet zeker", "open" verandert niets.
 * Zijn de laatste twee gelijk, dan wel: twee keer "dicht" wordt "Dicht", twee keer "open" wordt "Mogelijk open".
 * Meldt de KIJK-kaart al een afsluiting en ziet iemand dat het dicht is, zonder tegenspraak, dan is het "Dicht".
 */
function metMeldingen(status, meldingen, nu) {
  const recent = meldingen.filter(m => nu - m.tijd < MELDING_GELDIG).sort((a, b) => a.tijd - b.tijd);
  if (!recent.length) return { ...status, melding: null };

  const laatste = recent.at(-1);
  const laatsteAnders = recent.findLast(m => m.stand !== laatste.stand);
  const gelijk = recent.length - 1 - recent.lastIndexOf(laatsteAnders);
  const genoeg = gelijk >= GENOEG;
  const anders = genoeg ? null : laatsteAnders;
  const woord = { open: "Open", dicht: "Dicht" };
  const melding = anders
    ? `${woord[anders.stand]} ${tijd(anders.tijd)}, ${laatste.stand} ${tijd(laatste.tijd)}`
    : `${laatste.stand === status.stand ? "Bevestigd" : `${woord[laatste.stand]} gemeld`}, ${tijd(laatste.tijd)}${gelijk > 1 ? ` (${gelijk}x)` : ""}`;

  if (genoeg && laatste.stand === "dicht") {
    return { ...status, stand: "dicht", uitleg: status.stand === "open" ? "Volgens de bronnen open" : status.uitleg, melding };
  }
  if (genoeg && ["dicht", "twijfel", "onbekend"].includes(status.stand)) {
    return { ...status, stand: "mogelijk", uitleg: status.uitleg.replace("Volgens planning tot", "Planning: dicht tot"), melding };
  }
  if (status.opKaart && !anders && laatste.stand === "dicht") return { ...status, stand: "dicht", melding };
  const dichtGemeld = !genoeg && recent.some(m => m.stand === "dicht");
  if (dichtGemeld && (status.stand === "open" || status.stand === "deels")) {
    return { ...status, stand: "twijfel", uitleg: status.stand === "open" ? "Volgens de bronnen open" : status.uitleg, melding };
  }
  // De melding zegt al genoeg, dus een regel minder op de tegel.
  if (status.uitleg === "Geen afsluiting gemeld") return { ...status, uitleg: "", melding };
  return { ...status, melding };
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

if (typeof module !== "undefined") module.exports = { metMeldingen, antwoorden, leesMeldingen };
