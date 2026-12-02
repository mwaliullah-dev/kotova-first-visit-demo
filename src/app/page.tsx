// Home page: the booking app. A Server Component that picks the starting date.
import { BookingApp } from "@/components/BookingApp";
import { todayInHelsinki, workedExampleDate } from "@/data/sample";

// Render on every request. Without this, Next.js prerenders the page at build time
// and "today" would stay stuck at the build date.
export const dynamic = "force-dynamic";

export default function Home() {
  // The first weekday from today (Helsinki time), which is the worked-example day.
  const initialDate = workedExampleDate(todayInHelsinki(new Date()));
  return <BookingApp initialDate={initialDate} />;
}
