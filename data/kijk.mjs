// Leest openstellingen uit de berichten van het dijkproject KIJK en verwerkt ze in de NDW-planning.
export const projecten = [
  { slug: "dijkversterking-kijk-1", kant: null },
  { slug: "kijk-ouderkerk-a-d-ijssel-krimpen-a-d-ijssel", kant: "krimpen" },
  { slug: "kijk-gouderak-lageweg", kant: "gouda" },
  { slug: "kijk-lageweg-omgeving-ijssellaan", kant: "gouda" },
];

const maanden = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const iso = d => d.toISOString().replace(/\.\d{3}Z$/, "Z");
const dag = 864e5;

function zevenUur(jaar, maand, dagNr) {
  const uur = d => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone: "Europe/Amsterdam" }).format(d));
  const winter = new Date(Date.UTC(jaar, maand, dagNr, 6));
  return uur(winter) === 7 ? winter : new Date(Date.UTC(jaar, maand, dagNr, 5));
}

const regels = html => html
  .replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;|\u00a0/g, " ").replace(/&amp;/g, "&")
  .split("\n").map(r => r.replace(/\s+/g, " ").trim()).filter(Boolean);

/** berichten: [{ kant, createdAt, content }] */
export function zoekOpeningen(berichten, nu = new Date()) {
  const lijst = berichten.map(b => {
    const r = regels(b.content);
    return { kant: b.kant, op: new Date(b.createdAt), titel: r[0] ?? "", tekst: r.join(" ") };
  }).filter(b => b.op <= nu).sort((a, b) => a.op - b.op);

  const hervattingen = lijst.flatMap(b => {
    const m = b.tekst.match(/(\d{1,2}) (\w+) (\d{4}) worden de werkzaamheden hervat/i);
    const maand = m ? maanden.indexOf(m[2].toLowerCase()) : -1;
    return maand < 0 ? [] : [zevenUur(Number(m[3]), maand, Number(m[1]))];
  });

  const dijk = /(IJsseldijk|Kattendijk|\bdijk\b)/i;
  const opent = t => dijk.test(t) && /(openstelling|opengesteld|weer open)/i.test(t) && !/(\bniet\b|\bgeen\b|vanaf|einde|\d{1,2} (jan|feb|maa|apr|mei|jun|jul|aug|sep|okt|nov|dec))/i.test(t);
  const sluit = t => dijk.test(t) && /(afgesloten|afsluiting|weer dicht|einde.{0,20}openstelling)/i.test(t) && !/(\bgeen\b|opgeheven|beëindigd)/i.test(t);

  const openingen = [];
  for (const b of lijst) {
    if (!b.kant || !opent(b.titel)) continue;
    const einden = [new Date(b.op.getTime() + 14 * dag)];
    const hervat = hervattingen.filter(h => h > b.op).sort((x, y) => x - y)[0];
    if (hervat) einden.push(hervat);
    const dicht = lijst.find(c => c.kant === b.kant && c.op > b.op && sluit(c.titel));
    if (dicht) einden.push(dicht.op);
    const tot = new Date(Math.min(...einden));
    if (tot > nu) openingen.push({ kant: b.kant, van: iso(b.op), tot: iso(tot) });
  }
  return openingen;
}

/** Haalt de openstelling uit afsluitingen die op dat moment al liepen. Latere afsluitingen blijven staan. */
export function verwerk(meldingen, openingen) {
  return meldingen.map(m => {
    if (m.soort === "hinder") return m;
    let perioden = m.perioden;
    for (const o of openingen.filter(o => o.kant === m.kant)) {
      perioden = perioden.flatMap(([van, tot]) => van <= o.van && o.van < tot ? (o.tot < tot ? [[o.tot, tot]] : []) : [[van, tot]]);
    }
    return { ...m, perioden };
  }).filter(m => m.perioden.length);
}
