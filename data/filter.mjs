// Haalt de afsluitingen op de dijk rond Ouderkerk uit de open data van NDW (CC0).
export function filterDijk(xml, nu = new Date()) {
  const situaties = xml.split(/<(?=(?:\w+:)?situation[ >])/).slice(1);
  // Bij een halve of gewijzigde feed liever stoppen dan ten onrechte "open" melden.
  if (situaties.length < 1000) throw new Error(`Feed onvolledig: ${situaties.length} situaties`);

  const grens = new Date(nu.getTime() + 120 * 864e5);
  const iso = d => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const meldingen = [];
  let herkend = 0;

  for (const s of situaties) {
    const comments = [...s.matchAll(/generalPublicComment>([\s\S]*?)<\/(?:\w+:)?generalPublicComment>/g)].map(m => ({
      tekst: (m[1].match(/<(?:\w+:)?value(?:\s[^>]*)?>([^<]*)</) ?? [])[1]?.trim() ?? "",
      type: (m[1].match(/commentType>([^<]+)</) ?? [])[1] ?? "",
    }));
    const naam = comments.find(c => /\(\d+\)$/.test(c.tekst))?.tekst;
    if (!naam) continue;
    herkend++;

    const weg = (naam.match(/^(IJsseldijk(?:-Noord|-West)?|Kattendijk|Lageweg|Middelblok)\b/) ?? [])[1];
    const plaats = (naam.match(/(Krimpen aan den IJssel|Ouderkerk aan den IJssel|Gouderak)/) ?? [])[1];
    if (!weg || !plaats) continue;
    if (comments.some(c => /^reservering$/i.test(c.tekst))) continue;

    const waarschuwing = comments.filter(c => c.type === "warning").map(c => c.tekst).join(" ");
    if (/geen gevolgen voor verkeer/i.test(waarschuwing)) continue;
    const soort = /dicht in beide richtingen/i.test(waarschuwing) ? "dicht"
      : /dicht in een richting/i.test(waarschuwing) ? "enkel" : "hinder";

    // Het eerste record is het werk zelf, met alle werktijden.
    const eerste = s.split(/<(?:\w+:)?situationRecord /)[1] ?? "";
    let perioden = [...eerste.matchAll(/startOfPeriod>([^<]+)<[\s\S]*?endOfPeriod>([^<]+)</g)].map(m => [m[1], m[2]]);
    if (!perioden.length) {
      const van = eerste.match(/overallStartTime>([^<]+)</)?.[1], tot = eerste.match(/overallEndTime>([^<]+)</)?.[1];
      if (van && tot) perioden = [[van, tot]];
    }
    perioden = perioden.map(p => p.map(t => new Date(t)));
    const sinds = iso(new Date(Math.min(...perioden.map(p => p[0]))));
    perioden = perioden
      .filter(([van, tot]) => tot > nu && van < grens)
      .sort((a, b) => a[0] - b[0])
      .map(p => p.map(iso));
    if (!perioden.length) continue;

    const kant = plaats === "Krimpen aan den IJssel" || weg === "IJsseldijk-West" || weg === "IJsseldijk" ? "krimpen" : "gouda";
    meldingen.push({ id: Number(naam.match(/\((\d+)\)$/)[1]), kant, weg, plaats, soort, sinds, perioden });
  }
  if (herkend < 1000) throw new Error(`Formaat gewijzigd: ${herkend} namen herkend`);
  meldingen.sort((a, b) => a.id - b.id);
  return { bijgewerkt: iso(nu), meldingen };
}
