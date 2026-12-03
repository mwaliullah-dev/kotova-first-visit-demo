// All Finnish UI text, plus helpers that format dates, times and durations in Finnish.
// The UI is Finnish-only (PLAN.md); code, names and comments stay in English.
import type { CheckId, CheckResponse, MessageParams } from "@/lib/scheduling/types";

// Minutes -> e.g. "3 h", "2 h 15 min", "45 min".
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}

// e.g. 50 -> "50 %", 12.5 -> "12,5 %" (Finnish decimal comma and a space before %).
export function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("fi-FI").format(value)} %`;
}

// Minutes from midnight -> Finnish 24-hour time, e.g. 540 -> "9.00", 735 -> "12.15".
export function formatTime(minute: number): string {
  const hours = Math.floor(minute / 60);
  const minutes = String(minute % 60).padStart(2, "0");
  return `${hours}.${minutes}`;
}

// A visit's time range, e.g. "9.00–12.00".
export function formatTimeRange(startMinute: number, durationMinutes: number): string {
  return `${formatTime(startMinute)}–${formatTime(startMinute + durationMinutes)}`;
}

// "YYYY-MM-DD" -> e.g. "Keskiviikko 2.12.2026". The date is read as UTC and formatted
// in UTC, so neither the browser's nor the server's time zone can shift the day.
// Weekday and date are formatted separately: together, Intl gives the "on Wednesday"
// form ("keskiviikkona 2.12.2026"), which reads wrongly as a heading.
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day));
  const weekday = new Intl.DateTimeFormat("fi-FI", { weekday: "long", timeZone: "UTC" }).format(
    value,
  );
  const numeric = new Intl.DateTimeFormat("fi-FI", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(value);
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${numeric}`;
}

export const fi = {
  app: {
    // Browser tab title and page description (Next.js metadata in layout.tsx).
    pageTitle: "Ensikäynti – demo",
    pageDescription: "Demo: uuden asiakkaan ensikäynnin varaus. Kaikki tiedot ovat keksittyjä.",
    brand: "Ensikäynti",
    brandSubtitle: "Varaustyökalu", // shown in capitals by CSS
    title: "Sujuvampi ensikäynnin varaus",
    description: "Tarkista käynnin sopivuus ja löydä paras aika asiakkaalle.",
  },
  // Two centred lines below the app.
  footer: {
    copyright: "© 2026 Waliullah Raeesy",
    note: "Kotovan rekrytointitehtävää varten toteutettu demo.",
  },
  banner: {
    text: "DEMO · Kaikki tiedot ovat keksittyjä",
    reset: "Palauta demotiedot",
    resetting: "Palautetaan…",
    resetFailed: "Palautus epäonnistui. Yritä uudelleen.",
  },
  schedule: {
    heading: "Päivän aikataulu",
    dateLabel: "Päivä",
    loading: "Ladataan aikataulua…",
    loadFailed: "Aikataulun lataus epäonnistui.",
    retry: "Yritä uudelleen",
    noCleaners: "Ei siivoojia.",
    noVisits: "Ei käyntejä.",
    booked: "Varattu", // label on a booked first visit in the timeline
    previewFits: "Ehdotus", // checked, fits, not booked yet
    previewFails: "Ei sovi", // checked, does not fit
    unknownCustomer: "Tuntematon asiakas",
  },
  form: {
    heading: "Uusi ensikäynti",
    customer: "Asiakas",
    chooseCustomer: "Valitse asiakas",
    regularDuration: (duration: string) => `tavallisesti ${duration}`,
    cleaner: "Siivooja",
    date: "Päivä",
    time: "Aloitusaika",
    extraPercent: "Ensikäynnin lisäaika (%)",
    extraPercentInvalid: "Anna lisäaika lukuna, joka on 0 tai suurempi.",
    loadingCustomers: "Ladataan asiakkaita…",
    customersFailed: "Asiakkaiden lataus epäonnistui.",
    noCustomers: "Kaikilla uusilla asiakkailla on jo ensikäynti.",
    loadingSettings: "Ladataan asetuksia…",
    check: "Tarkista",
    checking: "Tarkistetaan…",
    book: "Varaa",
    booking: "Varataan…",
    bookHint: "Varaus on mahdollinen, kun tarkistus menee läpi.",
  },
  result: {
    heading: "Tarkistus",
    idle: "Valitse tiedot ja paina Tarkista.",
    checking: "Tarkistetaan…",
    duration: (total: string, regular: string, percent: string) =>
      `Ensikäynnin kesto ${total} (tavallisesti ${regular}, lisäaika ${percent}).`,
    fits: "Aika sopii. Voit varata sen.",
    doesNotFit: "Aika ei sovi.",
    passed: "Kunnossa",
    failed: "Ei sovi",
    invalidInput: "Tarkista lomakkeen tiedot.",
    checkFailed: "Tarkistus epäonnistui. Yritä uudelleen.",
    unknownMessage: "Tuntematon tulos.",
    checkLabels: {
      workingHours: "Työaika",
      overlap: "Päällekkäisyys",
      travel: "Matka-aika",
      lunch: "Lounastauko",
    } satisfies Record<CheckId, string>,
  },
  confirmation: {
    heading: "Varaus onnistui!",
    customer: "Asiakas",
    cleaner: "Siivooja",
    date: "Päivä",
    time: "Aika",
    // A time shown as a value gets "klo"; compact labels (timeline, time dropdown) do not.
    timeValue: (range: string) => `klo ${range}`,
    duration: "Kesto",
    newBooking: "Tee uusi varaus",
  },
  booking: {
    alreadyBooked: "Asiakkaalla on jo ensikäynti.",
    doesNotFit: "Aika ei enää sovi. Tarkista uudelleen.",
    failed: "Varaus epäonnistui. Yritä uudelleen.",
  },
  suggestions: {
    heading: "Vaihtoehdot",
    intro: "Valitse vaihtoehto, niin se tarkistetaan heti.",
    // Keys match CheckResponse.suggestions, so every group has a heading.
    groups: {
      sameCleaner: "Sama siivooja, eri aika",
      otherCleaners: "Toinen siivooja, sama aika",
      otherDays: "Toinen päivä",
    } satisfies Record<keyof CheckResponse["suggestions"], string>,
    // A suggestion card: e.g. "klo 8.30–11.30", then "Aino · Torstai 3.12.2026".
    time: (range: string) => `klo ${range}`,
    meta: (cleaner: string, date: string) => `${cleaner} · ${date}`,
    choose: "Valitse aika",
    emptyGroup: "Ei vaihtoehtoja.",
    none: "Sopivia vaihtoehtoja ei löytynyt. Kokeile toista päivää tai pienempää lisäaikaa.",
    unknownCleaner: "Tuntematon siivooja",
  },
};

// Finnish reasons for the engine's suggestions (messageKey + params).
const suggestionMessages: Record<string, (p: MessageParams) => string> = {
  "suggestion.sameCleaner": () => "Sopiva aika lähellä toivottua aikaa.",
  "suggestion.otherCleaner": (p) => {
    const count = Number(p.visitCount);
    // Finnish: "1 käynti" but "0 käyntiä" / "2 käyntiä".
    const visits = `${count} ${count === 1 ? "käynti" : "käyntiä"}`;
    return `Lisää matkaa ${p.addedTravelMinutes} min, ${visits} päivässä.`;
  },
  // The engine uses the requested time if it fits that day, otherwise the earliest that fits.
  "suggestion.otherDay": () => "Sama siivooja toisena arkipäivänä.",
};

export function suggestionMessage(messageKey: string, params: MessageParams): string {
  const message = suggestionMessages[messageKey];
  // Same as checkMessage: an unknown key must not crash the page.
  return message ? message(params) : fi.result.unknownMessage;
}

// Finnish sentences for the engine's check results (messageKey + params).
// Params are numbers sent by the server; times are minutes from midnight.
const checkMessages: Record<string, (p: MessageParams) => string> = {
  "workingHours.ok": () => "Käynti on työajan sisällä.",
  "workingHours.weekend": () => "Viikonloppuna ei tehdä käyntejä.",
  "workingHours.tooEarly": (p) =>
    `Käynti alkaa ennen työajan alkua (klo ${formatTime(Number(p.workStartMinute))}).`,
  "workingHours.tooLate": (p) =>
    `Käynti päättyy klo ${formatTime(Number(p.endMinute))}, mutta työaika päättyy klo ${formatTime(Number(p.workEndMinute))}.`,
  "overlap.ok": () => "Ei päällekkäisiä käyntejä.",
  "overlap.conflict": (p) =>
    `Menee päällekkäin käynnin klo ${formatTimeRange(Number(p.otherStartMinute), Number(p.otherEndMinute) - Number(p.otherStartMinute))} kanssa.`,
  "travel.ok": () => "Matka-aika riittää.",
  // A negative gap means the visits overlap: say there is no time, not "-105 min".
  "travel.tooShort": (p) =>
    Number(p.gapMinutes) < 0
      ? `Käyntien väliin ei jää aikaa matkalle, joka vie ${p.requiredMinutes} min.`
      : `Käyntien väliin jää ${p.gapMinutes} min, mutta matka vie ${p.requiredMinutes} min.`,
  "lunch.ok": (p) =>
    `Lounaalle jää ${p.availableMinutes} min (tarvitaan ${p.requiredMinutes} min).`,
  "lunch.noRoom": (p) =>
    `Lounaalle jää vain ${p.availableMinutes} min, tarvitaan ${p.requiredMinutes} min.`,
  "lunch.notNeeded": () => "Lounastaukoa ei tarvita, koska päivässä on vain yksi käynti.",
};

export function checkMessage(messageKey: string, params: MessageParams): string {
  const message = checkMessages[messageKey];
  // An unknown key should never happen, but must not crash the page.
  return message ? message(params) : fi.result.unknownMessage;
}
