// One day's schedule as a timeline: an hour axis plus one column per cleaner, with each
// visit drawn as a block at its time. The visible hours come from the server's settings,
// widened if the checked visit (the preview) falls outside them.
import type { CSSProperties } from "react";
import { fi, formatDate, formatTime, formatTimeRange } from "@/i18n/fi";
import type { ScheduleResponse } from "@/lib/scheduling/types";
import styles from "./DaySchedule.module.css";
import { blockPosition, hourMarks, type TimelinePreview, visibleRange } from "./timeline";
import ui from "./ui.module.css";

type Props = { schedule: ScheduleResponse; preview: TimelinePreview | null };

export function DaySchedule({ schedule, preview }: Props) {
  const { date, cleaners, visits, customers, settings } = schedule;
  // Only for this day: while another day's schedule loads, the preview must not be drawn here.
  const shown = preview?.date === date ? preview : null;
  const range = visibleRange(settings.workStartMinute, settings.workEndMinute, shown);
  const rangeStart = range.start;
  const rangeEnd = range.end;
  const marks = hourMarks(rangeStart, rangeEnd);
  const customerName = (id: string) =>
    customers.find((c) => c.id === id)?.name ?? fi.schedule.unknownCustomer;

  // Top offset of an hour line or label, as a CSS value.
  const topOf = (minute: number) => `${blockPosition(minute, 0, rangeStart, rangeEnd).topPercent}%`;
  // CSS reads --hours to make the timeline as tall as the number of hours shown.
  const trackStyle = { "--hours": (rangeEnd - rangeStart) / 60 } as CSSProperties;

  return (
    <>
      <p className={ui.dateHeading}>{formatDate(date)}</p>
      {cleaners.length === 0 && <p className={ui.muted}>{fi.schedule.noCleaners}</p>}

      {/* On narrow screens the timeline scrolls sideways inside this box, not the page. */}
      <div className={styles.scroller}>
        <div className={styles.grid}>
          {/* Hour labels: visual only; every visit also shows its time as text. */}
          <div aria-hidden="true">
            <div className={styles.columnHead} />
            <div className={styles.track} style={trackStyle}>
              {marks.map((m) => (
                <span key={m} className={styles.hourLabel} style={{ top: topOf(m) }}>
                  {formatTime(m)}
                </span>
              ))}
            </div>
          </div>

          {cleaners.map((cleaner) => {
            const ownVisits = visits
              .filter((v) => v.cleanerId === cleaner.id)
              .sort((a, b) => a.startMinute - b.startMinute);
            const headingId = `cleaner-${cleaner.id}`;

            return (
              <section key={cleaner.id} aria-labelledby={headingId} className={styles.column}>
                <h3 id={headingId} className={styles.columnHead}>
                  {cleaner.name}
                </h3>
                <div className={styles.track} style={trackStyle}>
                  {marks.map((m) => (
                    <span
                      key={m}
                      aria-hidden="true"
                      className={styles.gridline}
                      style={{ top: topOf(m) }}
                    />
                  ))}
                  {ownVisits.length === 0 ? (
                    <p className={`${ui.muted} ${styles.empty}`}>{fi.schedule.noVisits}</p>
                  ) : (
                    // A list in time order, so screen readers get the day without the layout.
                    <ol className={styles.visits}>
                      {ownVisits.map((visit) => {
                        const { topPercent, heightPercent } = blockPosition(
                          visit.startMinute,
                          visit.durationMinutes,
                          rangeStart,
                          rangeEnd,
                        );
                        const booked = visit.kind === "first";
                        return (
                          <li
                            key={visit.id}
                            className={booked ? styles.booked : styles.regular}
                            style={{ top: `${topPercent}%`, height: `${heightPercent}%` }}
                          >
                            <span className={styles.blockHead}>
                              <span className={styles.time}>
                                {formatTimeRange(visit.startMinute, visit.durationMinutes)}
                              </span>
                              {booked && (
                                <span className={styles.label}>{fi.schedule.booked}</span>
                              )}
                            </span>
                            <span>{customerName(visit.customerId)}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  {shown?.cleanerId === cleaner.id && (
                    <PreviewBlock preview={shown} rangeStart={rangeStart} rangeEnd={rangeEnd} />
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}

type PreviewProps = { preview: TimelinePreview; rangeStart: number; rangeEnd: number };

// The checked, not yet booked visit: red dashed "Ei sovi" or yellow dashed "Ehdotus".
// Semi-transparent and drawn on top; its text sits in a solid pill so it stays readable.
function PreviewBlock({ preview, rangeStart, rangeEnd }: PreviewProps) {
  const { startMinute, durationMinutes, fits } = preview;
  const { topPercent, heightPercent } = blockPosition(
    startMinute,
    durationMinutes,
    rangeStart,
    rangeEnd,
  );
  return (
    <div
      className={fits ? styles.previewFits : styles.previewFails}
      style={{ top: `${topPercent}%`, height: `${heightPercent}%` }}
    >
      <span className={styles.previewPill}>
        {fits ? fi.schedule.previewFits : fi.schedule.previewFails}{" "}
        {formatTimeRange(startMinute, durationMinutes)}
      </span>
    </div>
  );
}
