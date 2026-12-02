// Unit tests for the suggestion functions.
import { describe, expect, it } from "vitest";
import {
  addedTravelMinutes,
  suggestOtherCleaners,
  suggestOtherDays,
  suggestSameCleaner,
} from "./suggest";
import type { PlacedVisit, ScheduledVisit, Settings, SuggestInput, TravelTime } from "./types";

const settings: Settings = {
  firstVisitExtraPercent: 50,
  lunchMinutes: 30,
  defaultTravelMinutes: 15,
  workStartMinute: 480, // 08:00
  workEndMinute: 1020, // 17:00
};

const WEDNESDAY = "2026-12-02";
const FRIDAY = "2026-12-04";

// Fictional areas: A↔B is 10 min in the table; every other pair uses the 15-min default.
const travelTimes: TravelTime[] = [{ fromAreaId: "A", toAreaId: "B", minutes: 10 }];

function visit(
  cleanerId: string,
  date: string,
  startMinute: number,
  durationMinutes: number,
  areaId = "A",
): ScheduledVisit {
  return { cleanerId, date, startMinute, durationMinutes, areaId };
}

// A 3-h first visit for cleaner c1 at 09:00 on `date`, in area A.
function input(visits: ScheduledVisit[], date = WEDNESDAY, startMinute = 540): SuggestInput {
  return {
    request: { cleanerId: "c1", date, startMinute, durationMinutes: 180, areaId: "A" },
    cleaners: [
      { id: "c1", name: "Siivooja Yksi" },
      { id: "c2", name: "Siivooja Kaksi" },
      { id: "c3", name: "Siivooja Kolme" },
      { id: "c4", name: "Siivooja Neljä" },
      { id: "c5", name: "Siivooja Viisi" },
    ],
    visits,
    travelTimes,
    settings,
  };
}

const startsOf = (suggestions: { startMinute: number }[]) => suggestions.map((s) => s.startMinute);

describe("suggestSameCleaner", () => {
  it("worked example: suggests 08:30 first, then 08:15 and 08:00", () => {
    // c1 has a visit at 12:15. c2's busy morning must not affect c1's suggestions.
    const visits = [visit("c1", WEDNESDAY, 735, 120), visit("c2", WEDNESDAY, 480, 240)];
    const result = suggestSameCleaner(input(visits));
    expect(startsOf(result)).toEqual([510, 495, 480]);
    expect(result[0]).toEqual({
      kind: "sameCleaner",
      cleanerId: "c1",
      date: WEDNESDAY,
      startMinute: 510,
      messageKey: "suggestion.sameCleaner",
      params: {},
    });
  });

  it("never returns the requested time, and breaks distance ties with the earlier time", () => {
    // An empty day: 09:00 itself fits, but alternatives are 08:45, 09:15, then 08:30.
    expect(startsOf(suggestSameCleaner(input([])))).toEqual([525, 555, 510]);
  });

  it("returns nothing when the day is full", () => {
    expect(suggestSameCleaner(input([visit("c1", WEDNESDAY, 480, 540)]))).toEqual([]); // 08:00–17:00
  });
});

describe("suggestOtherDays", () => {
  it("skips weekends and uses the requested time on free days", () => {
    const result = suggestOtherDays(input([], FRIDAY));
    expect(result.map((s) => s.date)).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
    ]);
    expect(startsOf(result)).toEqual([540, 540, 540, 540, 540]);
    expect(result[0].kind).toBe("otherDay");
    expect(result[0].messageKey).toBe("suggestion.otherDay");
  });

  it("uses the earliest time that fits when the requested time does not, and skips full days", () => {
    const visits = [
      // Mon: busy 09:00–11:00. Earliest fit is 11:45 (15 travel + 30 lunch after 11:00).
      visit("c1", "2026-12-07", 540, 120),
      // Tue: busy all day, so no suggestion.
      visit("c1", "2026-12-08", 480, 540), // 08:00–17:00
    ];
    const result = suggestOtherDays(input(visits, FRIDAY));
    expect(result.map((s) => [s.date, s.startMinute])).toEqual([
      ["2026-12-07", 705],
      ["2026-12-09", 540],
      ["2026-12-10", 540],
      ["2026-12-11", 540],
    ]);
  });
});

describe("addedTravelMinutes", () => {
  // The new visit is 09:00–12:00 in area A.
  const newVisit: PlacedVisit = { startMinute: 540, durationMinutes: 180, areaId: "A" };
  const at = (startMinute: number, areaId: string): PlacedVisit => ({
    startMinute,
    durationMinutes: 30,
    areaId,
  });

  it("between two visits: prev → new + new → next − prev → next", () => {
    // B → A 10 + A → C 15 − B → C 15 = 10
    expect(addedTravelMinutes(newVisit, [at(480, "B"), at(780, "C")], travelTimes, settings)).toBe(10);
  });

  it("no previous visit: only travel to the next visit", () => {
    expect(addedTravelMinutes(newVisit, [at(780, "B")], travelTimes, settings)).toBe(10);
  });

  it("no next visit: only travel from the previous visit", () => {
    expect(addedTravelMinutes(newVisit, [at(480, "C")], travelTimes, settings)).toBe(15);
  });

  it("no visits that day: 0", () => {
    expect(addedTravelMinutes(newVisit, [], travelTimes, settings)).toBe(0);
  });
});

describe("suggestOtherCleaners", () => {
  // Requested: c1 at 09:00–12:00 on Wednesday, area A.
  const visits = [
    visit("c2", WEDNESDAY, 735, 120, "A"), // 12:15 → fails on lunch, like the worked example
    visit("c3", WEDNESDAY, 780, 60, "B"), // 13:00 in B → adds 10, 1 visit
    // c4 has no visits → adds 0
    visit("c5", WEDNESDAY, 480, 30, "B"), // 08:00 in B → prev, then next at 13:00 in C
    visit("c5", WEDNESDAY, 780, 60, "C"), // adds 10 + 15 − 15 = 10, 2 visits
  ];

  it("ranks fitting cleaners by added travel, then fewest visits, and skips the requested cleaner", () => {
    const result = suggestOtherCleaners(input(visits));
    expect(result.map((s) => [s.cleanerId, s.params])).toEqual([
      ["c4", { addedTravelMinutes: 0, visitCount: 0 }],
      ["c3", { addedTravelMinutes: 10, visitCount: 1 }], // ties with c5 on travel, fewer visits
      ["c5", { addedTravelMinutes: 10, visitCount: 2 }],
    ]);
  });

  it("leaves out cleaners the visit does not fit for", () => {
    const ids = suggestOtherCleaners(input(visits)).map((s) => s.cleanerId);
    expect(ids).not.toContain("c2");
    expect(ids).not.toContain("c1");
  });

  it("keeps the requested date and time and gives a reason", () => {
    const [first] = suggestOtherCleaners(input(visits));
    expect(first).toEqual({
      kind: "otherCleaner",
      cleanerId: "c4",
      date: WEDNESDAY,
      startMinute: 540,
      messageKey: "suggestion.otherCleaner",
      params: { addedTravelMinutes: 0, visitCount: 0 },
    });
  });
});
