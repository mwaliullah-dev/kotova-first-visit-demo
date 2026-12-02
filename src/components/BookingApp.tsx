"use client";
// The booking app: holds the shared date, loads that day's schedule and the new
// customers from the API, and shows the booking form and the schedule.
// All scheduling rules run on the server; the UI only displays results.
import { useEffect, useState } from "react";
import { fi } from "@/i18n/fi";
import type { Cleaner, Customer, ScheduleResponse, Settings } from "@/lib/scheduling/types";
import { BookingPanel, type CustomersState } from "./BookingPanel";
import { DaySchedule } from "./DaySchedule";
import { DemoBanner } from "./DemoBanner";
import styles from "./ui.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: ScheduleResponse };

async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`GET ${url} failed: ${response.status}`);
  return response.json();
}

export function BookingApp({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [schedule, setSchedule] = useState<LoadState>({ status: "loading" });
  const [customers, setCustomers] = useState<CustomersState>({ status: "loading" });
  // Cleaners and settings from the last loaded schedule. They do not change per day,
  // so the form keeps working while another day's schedule is loading.
  const [reference, setReference] = useState<{ cleaners: Cleaner[]; settings: Settings } | null>(
    null,
  );
  // Changing this number remounts BookingPanel, which gives a fresh, empty form.
  const [formKey, setFormKey] = useState(0);
  // A booking save and a demo reset must not run at the same time: each one disables
  // the other's button (the server lock also serialises them).
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  // Changing this number makes the effects below load the data again.
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    // Abort the request if the date changes before it finishes, so an older,
    // slower response can never overwrite a newer one.
    const controller = new AbortController();
    fetchJson<ScheduleResponse>(
      `/api/schedule?date=${encodeURIComponent(date)}`,
      controller.signal,
    ).then(
      (data) => {
        setSchedule({ status: "ready", data });
        setReference({ cleaners: data.cleaners, settings: data.settings });
      },
      () => {
        if (!controller.signal.aborted) setSchedule({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [date, reloadCount]);

  useEffect(() => {
    const controller = new AbortController();
    fetchJson<{ customers: Customer[] }>("/api/customers?new=true", controller.signal).then(
      (data) => setCustomers({ status: "ready", customers: data.customers }),
      () => {
        if (!controller.signal.aborted) setCustomers({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [reloadCount]);

  function changeDate(next: string) {
    // An empty value means the user cleared the field; keep the current day.
    if (!next) return;
    setSchedule({ status: "loading" });
    setDate(next);
  }

  // Reloads the schedule and the new-customer list (after a booking or a reset).
  function reload() {
    setSchedule({ status: "loading" });
    setCustomers({ status: "loading" });
    setReloadCount((n) => n + 1);
  }

  async function resetDemo() {
    if (saving) return;
    setResetting(true);
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error(`POST /api/demo/reset failed: ${response.status}`);
      setFormKey((n) => n + 1); // a confirmation of a now-deleted booking must disappear
      reload();
    } finally {
      setResetting(false);
    }
  }

  return (
    <main className={styles.page}>
      <DemoBanner onReset={resetDemo} disabled={saving} />
      <h1 className={styles.title}>{fi.app.title}</h1>

      <BookingPanel
        key={formKey}
        date={date}
        onDateChange={changeDate}
        customers={customers}
        cleaners={reference?.cleaners ?? []}
        settings={reference?.settings ?? null}
        dataVersion={reloadCount}
        onBooked={reload}
        onNewBooking={() => setFormKey((n) => n + 1)}
        resetting={resetting}
        onSavingChange={setSaving}
      />

      <section aria-labelledby="schedule-heading" className={styles.section}>
        <h2 id="schedule-heading">{fi.schedule.heading}</h2>

        {schedule.status === "loading" && (
          <p role="status" className={styles.muted}>
            {fi.schedule.loading}
          </p>
        )}
        {schedule.status === "error" && (
          <div role="alert" className={styles.error}>
            <p>{fi.schedule.loadFailed}</p>
            <button type="button" onClick={reload}>
              {fi.schedule.retry}
            </button>
          </div>
        )}
        {schedule.status === "ready" && <DaySchedule schedule={schedule.data} />}
      </section>
    </main>
  );
}
