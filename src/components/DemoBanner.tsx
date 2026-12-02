"use client";
// The "reset demo data" button and its error message, shown in the header.
// (The "fictional data" notice itself is the yellow strip in BookingApp.)
import { useState } from "react";
import { fi } from "@/i18n/fi";
import styles from "./ui.module.css";

// `disabled` is true while a booking is being saved, so the data cannot be reset under it.
type Props = { onReset: () => Promise<void>; disabled: boolean };

export function DemoBanner({ onReset, disabled }: Props) {
  const [resetting, setResetting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleReset() {
    setResetting(true);
    setFailed(false);
    try {
      await onReset();
    } catch {
      setFailed(true);
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className={styles.banner}>
      <button type="button" onClick={handleReset} disabled={resetting || disabled}>
        {resetting ? fi.banner.resetting : fi.banner.reset}
      </button>
      {failed && (
        <p role="alert" className={styles.error}>
          {fi.banner.resetFailed}
        </p>
      )}
    </div>
  );
}
