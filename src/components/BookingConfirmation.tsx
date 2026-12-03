"use client";
// Shown instead of the booking form after a successful booking.
// Time and duration come from the visit the server saved.
import { useEffect, useRef } from "react";
import { fi, formatDate, formatDuration, formatTimeRange } from "@/i18n/fi";
import styles from "./ui.module.css";

export type Confirmation = {
  customerName: string;
  cleanerName: string;
  date: string; // YYYY-MM-DD
  startMinute: number;
  durationMinutes: number;
};

type Props = { confirmation: Confirmation; onNewBooking: () => void };

export function BookingConfirmation({ confirmation, onNewBooking }: Props) {
  const { customerName, cleanerName, date, startMinute, durationMinutes } = confirmation;
  const heading = useRef<HTMLHeadingElement>(null);

  // Move focus to the heading once, so keyboard and screen-reader users notice that the
  // form was replaced (the focused "Varaa" button no longer exists).
  useEffect(() => heading.current?.focus(), []);

  return (
    <section
      aria-labelledby="confirmation-heading"
      className={`${styles.card} ${styles.confirmation}`}
    >
      <div className={styles.confirmationHead}>
        {/* Decorative: the heading itself says the booking succeeded. */}
        <span aria-hidden="true" className={styles.icon}>
          ✓
        </span>
        <h2 id="confirmation-heading" tabIndex={-1} ref={heading} className={styles.success}>
          {fi.confirmation.heading}
        </h2>
      </div>
      <dl className={styles.details}>
        <dt>{fi.confirmation.customer}</dt>
        <dd>{customerName}</dd>
        <dt>{fi.confirmation.cleaner}</dt>
        <dd>{cleanerName}</dd>
        <dt>{fi.confirmation.date}</dt>
        <dd>{formatDate(date)}</dd>
        <dt>{fi.confirmation.time}</dt>
        <dd>{fi.confirmation.timeValue(formatTimeRange(startMinute, durationMinutes))}</dd>
        <dt>{fi.confirmation.duration}</dt>
        <dd>{formatDuration(durationMinutes)}</dd>
      </dl>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={onNewBooking}>
          {fi.confirmation.newBooking}
        </button>
      </div>
    </section>
  );
}
