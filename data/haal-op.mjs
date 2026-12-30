import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { filterDijk } from "./filter.mjs";
import { knipPauzes, leesBerichten, leesKaart, projecten, rekKaart, verwerk } from "./kijk.mjs";

const bestand = new URL("./dijk.json", import.meta.url);
const nu = new Date();
const nuTekst = nu.toISOString().replace(/\.\d{3}Z$/, "Z");
const oud = await readFile(bestand, "utf8").then(JSON.parse).catch(() => ({}));
const geldig = p => new Date(p[1]) > nu;

async function haal(url, wachttijd = 30_000) {
  const antwoord = await fetch(url, { signal: AbortSignal.timeout(wachttijd) });
  if (!antwoord.ok) throw new Error(`${new URL(url).host} gaf ${antwoord.status}`);
  return antwoord;
}

async function haalNDW() {
  const antwoord = await haal("https://opendata.ndw.nu/planningsfeed_wegwerkzaamheden_en_evenementen.xml.gz", 180_000);
  if (nu - Date.parse(antwoord.headers.get("last-modified")) > 12 * 36e5) throw new Error("NDW-bestand is ouder dan 12 uur");
  let bytes = Buffer.from(await antwoord.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
  return filterDijk(bytes.toString("utf8"), nu);
}

async function haalBerichten() {
  const berichten = [];
  for (const { slug, kant } of projecten) {
    const updates = (await (await haal(`https://api.debouwapp.nl/api/v4/projects/${slug}/updates`)).json())["hydra:member"];
    if (!updates?.length) throw new Error("KIJK gaf geen berichten");
    berichten.push(...updates.map(u => ({ kant, createdAt: u.createdAt, content: u.content ?? "" })));
  }
  return leesBerichten(berichten, nu);
}

const ndw = await haalNDW();

// Valt een KIJK-bron uit, dan blijft de vorige informatie gelden. De app toont "Niet zeker" als dat zes uur duurt.
const bronnen = { berichten: oud.bronnen?.berichten ?? null, kaart: oud.bronnen?.kaart ?? null };
let berichten, kaart;
try {
  berichten = await haalBerichten();
  bronnen.berichten = nuTekst;
} catch (fout) {
  console.log(`::warning::${fout.message}`);
  berichten = {
    pauzes: oud.pauzes ?? [],
    openingen: (oud.openingen ?? []).filter(o => new Date(o.tot) > nu),
    twijfel: (oud.twijfel ?? []).filter(m => m.bron === "kijk").map(m => ({ ...m, perioden: m.perioden.filter(geldig) })),
    sluitingen: (oud.meldingen ?? []).filter(m => m.bron === "kijk").map(m => ({ ...m, perioden: m.perioden.filter(geldig) })),
  };
}
try {
  kaart = leesKaart(await (await haal("https://www.omleidingennet.nl/api/map/cmkcfu008000004l94ijwbch9")).json(), nu);
  bronnen.kaart = nuTekst;
} catch (fout) {
  console.log(`::warning::${fout.message}`);
  kaart = (oud.twijfel ?? []).filter(m => m.bron === "kaart").map(m => ({ ...m, perioden: m.perioden.filter(geldig) }));
}

const { openingen, sluitingen, twijfel, pauzes } = berichten;
const gerekt = rekKaart(kaart, [...ndw.meldingen, ...sluitingen], oud.vervangen, nu);
const dicht = verwerk(knipPauzes([...ndw.meldingen.map(m => ({ ...m, bron: "ndw" })), ...sluitingen], pauzes), openingen);
const opKaart = verwerk(gerekt.kaart.map(m => ({ ...m, bron: "kaart" })), openingen);
// Een losse vermelding valt weg als NDW of een ander bericht voor diezelfde dagen de precieze tijden geeft.
const precies = m => dicht.zeker.some(z => z.soort === "dicht" && z.kant === m.kant && z.weg === m.weg
  && z.perioden.some(p => m.perioden.some(q => q[0] <= p[0] && p[1] <= q[1])));
const kijkTwijfel = twijfel.filter(m => !(m.losGenoemd && precies(m)));
const resultaat = {
  bijgewerkt: ndw.bijgewerkt,
  bronnen,
  openingen,
  // Ook alleen voor de volgende run, als KIJK dan onbereikbaar is.
  pauzes,
  // Alleen voor de volgende run; de app en de pagina gebruiken dit niet. Is de kaart onbereikbaar, dan bewaren we het.
  vervangen: bronnen.kaart === nuTekst ? gerekt.vervangen : oud.vervangen ?? {},
  meldingen: dicht.zeker,
  twijfel: [...opKaart.zeker, ...kijkTwijfel, ...dicht.onzeker.map(m => ({ ...m, bron: "ndw" }))].filter(m => m.perioden.length),
};
await writeFile(bestand, JSON.stringify(resultaat, null, 1) + "\n");
console.log(`${resultaat.meldingen.length} meldingen, ${openingen.length} openstellingen, ${resultaat.twijfel.length} twijfelgevallen`);
