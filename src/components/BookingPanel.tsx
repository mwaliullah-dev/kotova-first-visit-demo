"use client";
// The booking form and its result panel. It sends the form to the API: the server
// runs every rule, so this file contains no scheduling logic.
import { useEffect, useRef, useState } from "react";
import { fi, formatDuration, formatTime } from "@/i18n/fi";
import { SLOT_MINUTES } from "@/lib/scheduling/time";
import type {
  CheckResponse,
  CheckResult,
  Cleaner,
  Customer,
  Settings,
  Suggestion,
  Visit,
} from "@/lib/scheduling/types";
import { BookingConfirmation, type Confirmation } from "./BookingConfirmation";
import { type BookView, type CheckView, ResultPanel } from "./ResultPanel";
import { SuggestionList } from "./SuggestionList";
import type { TimelinePreview } from "./timeline";
import styles from "./ui.module.css";

export type CustomersState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; customers: Customer[] };

type Props = {
  date: string;
  onDateChange: (date: string) => void;
  customers: CustomersState;
  cleaners: Cleaner[];
  settings: Settings | null; // null until the first schedule has loaded
  dataVersion: number; // changes whenever the schedule data is reloaded
  onBooked: () => void;
  onNewBooking: () => void; // gives a fresh form (BookingApp remounts this component)
  resetting: boolean; // true while the demo data is being reset
  onSavingChange: (saving: boolean) => void; // lets BookingApp block reset during a save
  onPreviewChange: (preview: TimelinePreview | null) => void; // the timeline draws it
};

type BookingRequest = {
  customerId: string;
  cleanerId: string;
  date: string;
  startMinute: number;
  extraPercent: number;
};

type CheckState =
  | { status: "idle" }
  | { status: "checking"; key: string }
  | { status: "error"; key: string; message: string }
  | { status: "done"; key: string; result: CheckResponse };

// Identifies exactly which form values (and which data version) a check was made for.
function requestKey(request: BookingRequest, dataVersion: number): string {
  const { customerId, cleanerId, date, startMinute, extraPercent } = request;
  return [customerId, cleanerId, date, startMinute, extraPercent, dataVersion].join("|");
}

// The text field -> a number, or null if it is not a number >= 0.
// Only for a helpful message: the server validates the value again.
function parsePercent(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

// Start times every 15 minutes across the working day from the server's settings.
function timeOptions(settings: Settings): number[] {
  const options: number[] = [];
  for (let m = settings.workStartMinute; m < settings.workEndMinute; m += SLOT_MINUTES) {
    options.push(m);
  }
  return options;
}

const JSON_HEADERS = { "content-type": "application/json" };

export function BookingPanel(props: Props) {
  const { date, onDateChange, customers, cleaners, settings, dataVersion } = props;
  const { onBooked, onNewBooking, resetting, onSavingChange, onPreviewChange } = props;

  // The customer must be chosen by the user. For the other fields, empty or null
  // means "not chosen yet" and the defaults below are used instead.
  const [customerId, setCustomerId] = useState("");
  const [cleanerId, setCleanerId] = useState("");
  const [startMinute, setStartMinute] = useState<number | null>(null);
  const [percentText, setPercentText] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckState>({ status: "idle" });
  const [book, setBook] = useState<BookView>({ status: "idle" });
  // Set after a successful booking; replaces the form until "Tee uusi varaus".
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  // Counts check requests. A response is used only if no newer request or edit happened.
  const latestCheck = useRef(0);
  // True from the moment "Varaa" is clicked until the response is handled. A ref changes
  // immediately, so even a fast double click cannot send two bookings.
  const saving = useRef(false);

  // Defaults come from the API data, not from constants in the UI. No default customer:
  // a booked customer leaves the list, and the next one must not be picked silently.
  const customerList = customers.status === "ready" ? customers.customers : [];
  const customer = customerList.find((c) => c.id === customerId);
  const cleaner = cleaners.find((c) => c.id === cleanerId) ?? cleaners[0];
  const start = startMinute ?? settings?.workStartMinute;
  const percentValue = percentText ?? (settings ? String(settings.firstVisitExtraPercent) : "");
  const percent = parsePercent(percentValue);

  const request: BookingRequest | null =
    customer && cleaner && start !== undefined && percent !== null
      ? { customerId: customer.id, cleanerId: cleaner.id, date, startMinute: start, extraPercent: percent }
      : null;
  const key = request ? requestKey(request, dataVersion) : null;

  // A check result only counts if it was made for exactly the current form values.
  const current = check.status !== "idle" && check.key === key ? check : null;
  // While a booking is being saved or the demo is being reset, the form is read-only.
  const locked = book.status === "booking" || resetting;
  const canBook = current?.status === "done" && current.result.feasible && !locked;

  // The timeline preview comes from the same result: `current` only exists for a finished
  // check of exactly the current form values, so an edit, a newer check or a stale
  // response means no preview. Plain values, so the effect below only runs when one changes.
  const done = current?.status === "done" ? current.result : null;
  const previewCleaner = done && request ? request.cleanerId : null;
  const previewDate = done && request ? request.date : null;
  const previewStart = done && request ? request.startMinute : null;
  const previewDuration = done ? done.durationMinutes : null;
  const previewFits = done ? done.feasible : null;

  // Tell BookingApp, which passes the preview to the timeline. On unmount (a new form
  // after a booking or a reset) the preview is cleared.
  useEffect(() => {
    if (
      previewCleaner === null ||
      previewDate === null ||
      previewStart === null ||
      previewDuration === null ||
      previewFits === null
    ) {
      onPreviewChange(null);
      return;
    }
    onPreviewChange({
      cleanerId: previewCleaner,
      date: previewDate,
      startMinute: previewStart,
      durationMinutes: previewDuration,
      fits: previewFits,
    });
    return () => onPreviewChange(null);
  }, [previewCleaner, previewDate, previewStart, previewDuration, previewFits, onPreviewChange]);

  // Any edit makes the old result outdated and drops any check still in flight.
  function edited() {
    latestCheck.current += 1;
    setCheck({ status: "idle" });
    if (book.status !== "booking") setBook({ status: "idle" });
  }

  // Takes the request as an argument (not from the render) so that pickSuggestion can
  // check the new values right away, before React has re-rendered with them.
  async function runCheck(request: BookingRequest) {
    if (locked) return;
    const key = requestKey(request, dataVersion);
    const id = ++latestCheck.current;
    setCheck({ status: "checking", key });
    setBook({ status: "idle" });
    try {
      const response = await fetch("/api/bookings/check", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(request),
      });
      if (id !== latestCheck.current) return; // outdated: a newer check or an edit happened
      if (!response.ok) {
        const message = response.status === 400 ? fi.result.invalidInput : fi.result.checkFailed;
        setCheck({ status: "error", key, message });
        return;
      }
      const result: CheckResponse = await response.json();
      if (id !== latestCheck.current) return;
      setCheck({ status: "done", key, result });
    } catch {
      if (id === latestCheck.current) {
        setCheck({ status: "error", key, message: fi.result.checkFailed });
      }
    }
  }

  // A suggestion fills in the form fields and is checked again on the server at once.
  // Booking stays disabled until that new check says it fits, because canBook needs a
  // "done" result for exactly the current form values.
  function pickSuggestion(suggestion: Suggestion) {
    if (locked || !request) return;
    setCleanerId(suggestion.cleanerId);
    setStartMinute(suggestion.startMinute);
    // Only change the date when it differs: BookingApp shows "loading" on a date change
    // and reloads only when the date really changes, so the same date would stay loading.
    if (suggestion.date !== date) onDateChange(suggestion.date);
    const { cleanerId, date: suggestedDate, startMinute } = suggestion;
    void runCheck({ ...request, cleanerId, date: suggestedDate, startMinute });
  }

  async function runBook() {
    if (saving.current || !canBook || !request || !customer || !cleaner) return;
    saving.current = true;
    onSavingChange(true);
    setBook({ status: "booking" });
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify(request),
      });
      // Whatever happened, the earlier "fits" result must not enable booking again.
      latestCheck.current += 1;
      setCheck({ status: "idle" });

      if (response.status === 201) {
        // Show what the server saved (its duration includes the extra %).
        const { visit }: { visit: Visit } = await response.json();
        setConfirmation({
          customerName: customer.name,
          cleanerName: cleaner.name,
          date: visit.date,
          startMinute: visit.startMinute,
          durationMinutes: visit.durationMinutes,
        });
        setBook({ status: "idle" });
        onBooked(); // reloads the schedule and the new-customer list
        return;
      }
      if (response.status === 409) {
        const body: { error?: string; failedChecks?: CheckResult[] } = await response.json();
        const message =
          body.error === "alreadyBooked" ? fi.booking.alreadyBooked : fi.booking.doesNotFit;
        setBook({ status: "error", message, failedChecks: body.failedChecks ?? [] });
        return;
      }
      setBook({ status: "error", message: fi.booking.failed, failedChecks: [] });
    } catch {
      setBook({ status: "error", message: fi.booking.failed, failedChecks: [] });
    } finally {
      // Success or failure, the form and the reset button become usable again.
      saving.current = false;
      onSavingChange(false);
    }
  }

  const checkView: CheckView =
    current?.status === "checking"
      ? { status: "checking" }
      : current?.status === "error"
        ? { status: "error", message: current.message }
        : current?.status === "done" && customer && percent !== null
          ? {
              status: "done",
              result: current.result,
              regularMinutes: customer.regularMinutes,
              extraPercent: percent,
            }
          : { status: "none" };

  const percentInvalid = percent === null && settings !== null;

  if (confirmation) {
    return <BookingConfirmation confirmation={confirmation} onNewBooking={onNewBooking} />;
  }

  return (
    <div className={styles.bookingLayout}>
      <section aria-labelledby="booking-heading" className={styles.card}>
        <h2 id="booking-heading">{fi.form.heading}</h2>
        <form
          noValidate
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            if (request) void runCheck(request);
          }}
        >
          <label className={styles.field}>
            <span>{fi.form.customer}</span>
            <select
              value={customer?.id ?? ""}
              disabled={locked || customerList.length === 0}
              onChange={(e) => {
                setCustomerId(e.target.value);
                edited();
              }}
            >
              <option value="" disabled>
                {fi.form.chooseCustomer}
              </option>
              {customerList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({fi.form.regularDuration(formatDuration(c.regularMinutes))})
                </option>
              ))}
            </select>
          </label>
          {customers.status === "loading" && (
            <p role="status" className={styles.muted}>
              {fi.form.loadingCustomers}
            </p>
          )}
          {customers.status === "error" && (
            <p role="alert" className={styles.error}>
              {fi.form.customersFailed}
            </p>
          )}
          {customers.status === "ready" && customerList.length === 0 && (
            <p className={styles.muted}>{fi.form.noCustomers}</p>
          )}

          <label className={styles.field}>
            <span>{fi.form.cleaner}</span>
            <select
              value={cleaner?.id ?? ""}
              disabled={locked || cleaners.length === 0}
              onChange={(e) => {
                setCleanerId(e.target.value);
                edited();
              }}
            >
              {cleaners.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>{fi.form.date}</span>
            <input
              type="date"
              value={date}
              disabled={locked}
              onChange={(e) => {
                onDateChange(e.target.value);
                edited();
              }}
            />
          </label>

          <label className={styles.field}>
            <span>{fi.form.time}</span>
            <select
              value={start ?? ""}
              disabled={locked || !settings}
              onChange={(e) => {
                setStartMinute(Number(e.target.value));
                edited();
              }}
            >
              {settings &&
                timeOptions(settings).map((m) => (
                  <option key={m} value={m}>
                    {formatTime(m)}
                  </option>
                ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>{fi.form.extraPercent}</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={percentValue}
              disabled={locked || !settings}
              aria-invalid={percentInvalid}
              aria-describedby={percentInvalid ? "percent-error" : undefined}
              onChange={(e) => {
                setPercentText(e.target.value);
                edited();
              }}
            />
          </label>
          {percentInvalid && (
            <p id="percent-error" className={styles.error}>
              {fi.form.extraPercentInvalid}
            </p>
          )}
          {!settings && (
            <p role="status" className={styles.muted}>
              {fi.form.loadingSettings}
            </p>
          )}

          <div className={styles.actions}>
            <button
              type="submit"
              disabled={locked || !request || current?.status === "checking"}
            >
              {current?.status === "checking" ? fi.form.checking : fi.form.check}
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={() => void runBook()}
              disabled={!canBook}
              aria-describedby={canBook ? undefined : "book-hint"}
            >
              {book.status === "booking" ? fi.form.booking : fi.form.book}
            </button>
          </div>
          {!canBook && !locked && (
            <p id="book-hint" className={styles.muted}>
              {fi.form.bookHint}
            </p>
          )}
        </form>
      </section>

      <ResultPanel check={checkView} book={book} />

      {/* The server only sends suggestions when the requested time does not fit. They
          are their own card, so on wide screens they can sit next to the day schedule
          (see .page in ui.module.css) instead of making the result card very tall. */}
      {checkView.status === "done" && !checkView.result.feasible && (
        <SuggestionList
          suggestions={checkView.result.suggestions}
          durationMinutes={checkView.result.durationMinutes}
          cleaners={cleaners}
          disabled={locked}
          onPick={pickSuggestion}
        />
      )}
    </div>
  );
}
