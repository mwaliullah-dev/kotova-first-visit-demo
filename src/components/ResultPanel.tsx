// Shows the result of a check (status, duration, and each check with an icon, a status
// word and its sentence) and a failed booking. The suggestions are a separate card
// (SuggestionList, placed by BookingPanel). Only displays what the server returned.
import { checkMessage, fi, formatDuration, formatPercent } from "@/i18n/fi";
import type { CheckResponse, CheckResult } from "@/lib/scheduling/types";
import styles from "./ui.module.css";

export type CheckView =
  | { status: "none" }
  | { status: "checking" }
  | { status: "error"; message: string }
  | { status: "done"; result: CheckResponse; regularMinutes: number; extraPercent: number };

export type BookView =
  | { status: "idle" }
  | { status: "booking" }
  | { status: "error"; message: string; failedChecks: CheckResult[] };

type Props = {
  check: CheckView;
  book: BookView;
};

export function ResultPanel({ check, book }: Props) {
  return (
    // aria-live: screen readers announce new results without the user moving focus.
    <section aria-labelledby="result-heading" aria-live="polite" className={styles.card}>
      <h2 id="result-heading">{fi.result.heading}</h2>

      {book.status === "error" && (
        <>
          <Status ok={false} text={book.message} />
          {book.failedChecks.length > 0 && <CheckList checks={book.failedChecks} />}
        </>
      )}

      {check.status === "none" && (
        <p className={styles.muted}>{fi.result.idle}</p>
      )}
      {check.status === "checking" && <p className={styles.muted}>{fi.result.checking}</p>}
      {check.status === "error" && <p className={styles.error}>{check.message}</p>}
      {check.status === "done" && (
        <>
          <Status
            ok={check.result.feasible}
            text={check.result.feasible ? fi.result.fits : fi.result.doesNotFit}
          />
          <p className={styles.muted}>
            {fi.result.duration(
              formatDuration(check.result.durationMinutes),
              formatDuration(check.regularMinutes),
              formatPercent(check.extraPercent),
            )}
          </p>
          <CheckList checks={check.result.checks} />
        </>
      )}
    </section>
  );
}

// The overall result: icon + text in a tinted box (emerald fits, red does not).
function Status({ ok, text }: { ok: boolean; text: string }) {
  return (
    <p className={ok ? styles.statusOk : styles.statusFail}>
      <span aria-hidden="true" className={styles.icon}>
        {ok ? "✓" : "✗"}
      </span>
      {text}
    </p>
  );
}

function CheckList({ checks }: { checks: CheckResult[] }) {
  return (
    <ul className={styles.checks}>
      {checks.map((c) => (
        <li key={c.id} className={c.passed ? styles.pass : styles.fail}>
          {/* The symbol is decorative; the visible status word says pass/fail in text. */}
          <span aria-hidden="true" className={styles.icon}>
            {c.passed ? "✓" : "✗"}
          </span>
          <div className={styles.checkBody}>
            <div className={styles.checkHead}>
              <strong>{fi.result.checkLabels[c.id]}</strong>
              <span className={styles.statusWord}>
                {c.passed ? fi.result.passed : fi.result.failed}
              </span>
            </div>
            <span>{checkMessage(c.messageKey, c.params)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
