// All Finnish UI text, plus helpers that format dates, times and durations in Finnish.
// The UI is Finnish-only (PLAN.md); code, names and comments stay in English.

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
    title: "Ensikäynnin varaus",
  },
  banner: {
    text: "Demo: kaikki tiedot ovat keksittyjä.",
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
    firstVisit: "Ensikäynti",
    unknownCustomer: "Tuntematon asiakas",
  },
};
