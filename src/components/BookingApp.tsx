"use client";
// The booking app: holds the selected date and loads that day's schedule from the API.
// All scheduling rules run on the server; the UI only displays results.
import { useEffect, useState } from "react";
import { fi } from "@/i18n/fi";
import type { ScheduleResponse } from "@/lib/scheduling/types";
import { DaySchedule } from "./DaySchedule";
import { DemoBanner } from "./DemoBanner";
import styles from "./ui.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: ScheduleResponse };

async function fetchSchedule(date: string, signal: AbortSignal): Promise<ScheduleResponse> {
  const response = await fetch(`/api/schedule?date=${encodeURIComponent(date)}`, { signal });
  if (!response.ok) throw new Error(`GET /api/schedule failed: ${response.status}`);
  return response.json();
}

export function BookingApp({ initialDate }: { initialDate: string }) {
  const [date, setDate] = useState(initialDate);
  const [schedule, setSchedule] = useState<LoadState>({ status: "loading" });
  // Changing this number makes the effect below load the schedule again.
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    // Abort the request if the date changes before it finishes, so an older,
    // slower response can never overwrite a newer one.
    const controller = new AbortController();
    fetchSchedule(date, controller.signal).then(
      (data) => setSchedule({ status: "ready", data }),
      () => {
        if (!controller.signal.aborted) setSchedule({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [date, reloadCount]);

  function changeDate(next: string) {
    // An empty value means the user cleared the field; keep the current day.
    if (!next) return;
    setSchedule({ status: "loading" });
    setDate(next);
  }

  function reload() {
    setSchedule({ status: "loading" });
    setReloadCount((n) => n + 1);
  }

  async function resetDemo() {
    const response = await fetch("/api/demo/reset", { method: "POST" });
    if (!response.ok) throw new Error(`POST /api/demo/reset failed: ${response.status}`);
    reload();
  }

  return (
    <main className={styles.page}>
      <DemoBanner onReset={resetDemo} />
      <h1 className={styles.title}>{fi.app.title}</h1>

      <section aria-labelledby="schedule-heading" className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 id="schedule-heading">{fi.schedule.heading}</h2>
          <label className={styles.field}>
            <span>{fi.schedule.dateLabel}</span>
            <input type="date" value={date} onChange={(e) => changeDate(e.target.value)} />
          </label>
        </div>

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
