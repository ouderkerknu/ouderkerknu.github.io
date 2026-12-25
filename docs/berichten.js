// Bericht op de telefoon als de status verandert. De bel opent de keuze per kant.
"use strict";

const bel = {
  kan: "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
  // Een iPad doet zich voor als Mac, maar heeft een aanraakscherm.
  apple: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  opBeginscherm: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
  sleutel: null,
  registratie: null,
};

/** De kanten waarvoor deze telefoon berichten wil. */
function gekozenKanten() {
  if (!bel.kan || Notification.permission !== "granted") return [];
  try { return JSON.parse(bewaard("berichten")) || []; } catch { return []; }
}

async function bereidVoor() {
  bel.sleutel ??= (await haal(GEBIED.berichten)).sleutel;
  if (!bel.registratie) {
    await navigator.serviceWorker.register("sw.js");
    bel.registratie = await navigator.serviceWorker.ready;
  }
}

async function bewaarKanten(kanten) {
  let abonnement = await bel.registratie.pushManager.getSubscription();
  if (!abonnement && kanten.length) abonnement = await bel.registratie.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bel.sleutel });
  if (abonnement) {
    const { endpoint, keys } = abonnement.toJSON();
    await haal(GEBIED.berichten, { method: "POST", body: JSON.stringify({ adres: endpoint, p256dh: keys.p256dh, auth: keys.auth, kanten }) });
    if (!kanten.length) await abonnement.unsubscribe();
  }
  bewaar("berichten", JSON.stringify(kanten));
}

function tekenBel(vrij = true) {
  const kanten = gekozenKanten();
  el("bel").classList.toggle("aan", kanten.length > 0);
  el("bel").setAttribute("aria-label", kanten.length ? "Bericht bij wijziging, staat aan" : "Bericht bij wijziging");
  for (const kant of GEBIED.routes) {
    el(`bel-${kant}`).checked = kanten.includes(kant);
    el(`bel-${kant}`).disabled = !vrij;
  }
}

async function openBel() {
  const eerstBeginscherm = !bel.kan && bel.apple && !bel.opBeginscherm;
  el("stappen").hidden = !eerstBeginscherm;
  el("keuzes").hidden = !bel.kan;
  el("kanniet").hidden = bel.kan || eerstBeginscherm;
  el("kanniet").textContent = bel.apple ? "Hiervoor is iOS 16.4 of nieuwer nodig." : "Deze browser kan geen berichten ontvangen. Open de pagina in Chrome.";
  el("belsluit").textContent = bel.kan ? "Klaar" : "Sluit";
  el("belmislukt").textContent = "";
  tekenBel(!!bel.registratie);
  el("belblad").showModal();
  if (!bel.kan) return;
  try {
    await bereidVoor();
  } catch (fout) {
    console.warn(fout);
    el("belmislukt").textContent = "Berichten instellen lukt nu niet. Probeer het later.";
  }
  tekenBel(!!bel.registratie);
}

async function kiesKant() {
  const kanten = GEBIED.routes.filter(kant => el(`bel-${kant}`).checked);
  for (const kant of GEBIED.routes) el(`bel-${kant}`).disabled = true;
  el("belmislukt").textContent = "";
  try {
    // De vraag om toestemming moet meteen na de tik komen, anders weigert Safari.
    if (kanten.length && await Notification.requestPermission() !== "granted") {
      el("belmislukt").textContent = "Berichten staan uit voor deze pagina. Zet ze aan in de instellingen van je telefoon.";
    } else {
      await bewaarKanten(kanten);
    }
  } catch (fout) {
    console.warn(fout);
    el("belmislukt").textContent = "Dat lukte niet. Probeer het later.";
  }
  tekenBel();
}

addEventListener("load", async () => {
  if (!GEBIED.berichten) return;
  el("bel").hidden = false;
  tekenBel();
  // Het meldadres van een telefoon kan veranderen. Daarom gaat het bij het openen opnieuw mee.
  const kanten = gekozenKanten();
  if (!kanten.length) return;
  try {
    await bereidVoor();
    await bewaarKanten(kanten);
  } catch (fout) {
    console.warn(fout);
  }
});
document.getElementById("bel").addEventListener("click", openBel);
document.getElementById("belsluit").addEventListener("click", () => el("belblad").close());
document.getElementById("belblad").addEventListener("click", e => { if (e.target === el("belblad")) el("belblad").close(); });
for (const knop of document.querySelectorAll("#keuzes input")) knop.addEventListener("change", kiesKant);
