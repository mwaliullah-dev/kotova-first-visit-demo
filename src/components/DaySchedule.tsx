// One day's schedule: a column per cleaner with their visits in time order.
import { fi, formatDate, formatTimeRange } from "@/i18n/fi";
import type { ScheduleResponse } from "@/lib/scheduling/types";
import styles from "./ui.module.css";

export function DaySchedule({ schedule }: { schedule: ScheduleResponse }) {
  const { date, cleaners, visits, customers } = schedule;
  const customerName = (id: string) =>
    customers.find((c) => c.id === id)?.name ?? fi.schedule.unknownCustomer;

  return (
    <>
      <p className={styles.dateHeading}>{formatDate(date)}</p>
      {cleaners.length === 0 && <p className={styles.muted}>{fi.schedule.noCleaners}</p>}

      <div className={styles.columns}>
        {cleaners.map((cleaner) => {
          const ownVisits = visits
            .filter((v) => v.cleanerId === cleaner.id)
            .sort((a, b) => a.startMinute - b.startMinute);
          const headingId = `cleaner-${cleaner.id}`;

          return (
            <section key={cleaner.id} aria-labelledby={headingId} className={styles.column}>
              <h3 id={headingId}>{cleaner.name}</h3>
              {ownVisits.length === 0 ? (
                <p className={styles.muted}>{fi.schedule.noVisits}</p>
              ) : (
                <ol className={styles.visits}>
                  {ownVisits.map((visit) => (
                    <li
                      key={visit.id}
                      className={visit.kind === "first" ? styles.firstVisit : styles.visit}
                    >
                      <span className={styles.time}>
                        {formatTimeRange(visit.startMinute, visit.durationMinutes)}
                      </span>
                      <span>{customerName(visit.customerId)}</span>
                      {visit.kind === "first" && (
                        <span className={styles.badge}>{fi.schedule.firstVisit}</span>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
