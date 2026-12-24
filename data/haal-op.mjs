import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { filterDijk } from "./filter.mjs";
import { projecten, verwerk, zoekOpeningen } from "./kijk.mjs";

const bestand = new URL("./dijk.json", import.meta.url);
const nu = new Date();

async function haalNDW() {
  const antwoord = await fetch("https://opendata.ndw.nu/planningsfeed_wegwerkzaamheden_en_evenementen.xml.gz", { signal: AbortSignal.timeout(180_000) });
  if (!antwoord.ok) throw new Error(`NDW gaf ${antwoord.status}`);
  if (nu - Date.parse(antwoord.headers.get("last-modified")) > 12 * 36e5) throw new Error("NDW-bestand is ouder dan 12 uur");
  let bytes = Buffer.from(await antwoord.arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
  return filterDijk(bytes.toString("utf8"), nu);
}

async function haalKIJK() {
  const berichten = [];
  for (const { slug, kant } of projecten) {
    const antwoord = await fetch(`https://api.debouwapp.nl/api/v4/projects/${slug}/updates`, { signal: AbortSignal.timeout(30_000) });
    if (!antwoord.ok) throw new Error(`KIJK gaf ${antwoord.status}`);
    const updates = (await antwoord.json())["hydra:member"];
    if (!updates?.length) throw new Error("KIJK gaf geen berichten");
    berichten.push(...updates.map(u => ({ kant, createdAt: u.createdAt, content: u.content ?? "" })));
  }
  return zoekOpeningen(berichten, nu);
}

const ndw = await haalNDW();
let openingen;
try {
  openingen = await haalKIJK();
} catch (fout) {
  // KIJK even onbereikbaar: de laatst bekende openstelling blijft gelden tot de einddatum.
  console.log(`::warning::${fout.message}`);
  const oud = await readFile(bestand, "utf8").then(JSON.parse).catch(() => ({}));
  openingen = (oud.openingen ?? []).filter(o => new Date(o.tot) > nu);
}

const resultaat = { ...ndw, openingen, meldingen: verwerk(ndw.meldingen, openingen) };
await writeFile(bestand, JSON.stringify(resultaat, null, 1) + "\n");
console.log(`${resultaat.meldingen.length} meldingen, ${openingen.length} openstellingen`);
