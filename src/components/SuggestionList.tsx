// The alternatives the server suggested when the requested time does not fit,
// in three groups. Only displays them: clicking one hands it to BookingPanel,
// which fills in the form and runs a new check. No scheduling rules here.
import { fi, formatDate, formatTimeRange, suggestionMessage } from "@/i18n/fi";
import type { CheckResponse, Cleaner, Suggestion } from "@/lib/scheduling/types";
import styles from "./ui.module.css";

type Groups = CheckResponse["suggestions"];

// Fixed display order: the smallest change for the customer comes first.
const GROUP_ORDER: (keyof Groups)[] = ["sameCleaner", "otherCleaners", "otherDays"];

type Props = {
  suggestions: Groups;
  durationMinutes: number; // every suggestion keeps the checked duration
  cleaners: Cleaner[];
  disabled: boolean; // true while a booking is saved or the demo is reset
  onPick: (suggestion: Suggestion) => void;
};

export function SuggestionList({ suggestions, durationMinutes, cleaners, disabled, onPick }: Props) {
  const cleanerName = (id: string) =>
    cleaners.find((c) => c.id === id)?.name ?? fi.suggestions.unknownCleaner;
  const total = GROUP_ORDER.reduce((sum, group) => sum + suggestions[group].length, 0);

  return (
    <section aria-labelledby="suggestions-heading" className={`${styles.card} ${styles.suggestions}`}>
      <h3 id="suggestions-heading">{fi.suggestions.heading}</h3>
      {total === 0 ? (
        <p className={styles.note}>{fi.suggestions.none}</p>
      ) : (
        <>
          <p className={styles.muted}>{fi.suggestions.intro}</p>
          {GROUP_ORDER.map((group) => (
            <div key={group} className={styles.suggestionGroup}>
              <h4>{fi.suggestions.groups[group]}</h4>
              {suggestions[group].length === 0 ? (
                <p className={styles.note}>{fi.suggestions.emptyGroup}</p>
              ) : (
                <ul className={styles.suggestionItems}>
                  {suggestions[group].map((s) => (
                    // The engine never returns the same cleaner, day and time twice in a group.
                    <li key={`${s.cleanerId}|${s.date}|${s.startMinute}`}>
                      <button
                        type="button"
                        className={styles.suggestion}
                        disabled={disabled}
                        onClick={() => onPick(s)}
                      >
                        <span className={styles.suggestionTime}>
                          {fi.suggestions.time(formatTimeRange(s.startMinute, durationMinutes))}
                        </span>
                        <span className={styles.suggestionMeta}>
                          {fi.suggestions.meta(cleanerName(s.cleanerId), formatDate(s.date))}
                        </span>
                        <span className={styles.suggestionReason}>
                          {suggestionMessage(s.messageKey, s.params)}
                        </span>
                        <span className={styles.suggestionAction}>
                          {fi.suggestions.choose} <span aria-hidden="true">→</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
