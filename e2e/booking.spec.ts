// UI tests for the booking workflow, in a real browser against the production build.
// They assert visible Finnish text and behaviour, never colours: the red, yellow and
// emerald blocks are told apart by their labels "Ei sovi", "Ehdotus" and "Varattu".
import { expect, type Page, test } from "@playwright/test";

// Every test starts from the sample data. The page opens on the worked-example day,
// so no calendar date is hard-coded here.
test.beforeEach(async ({ page, request }) => {
  const reset = await request.post("/api/demo/reset");
  expect(reset.ok()).toBe(true);
  await page.goto("/");
});

// The day schedule, and one cleaner's column in it (both are labelled sections).
const schedule = (page: Page) => page.getByRole("region", { name: "Päivän aikataulu" });
const ainoColumn = (page: Page) =>
  schedule(page).getByRole("region", { name: "Aino Esimerkki" });

// A form dropdown, found by role + accessible name. Not getByLabel: each <label> wraps its
// <select>, so the label's text also contains every option and never equals "Asiakas".
const select = (page: Page, name: string) => page.getByRole("combobox", { name, exact: true });

// Fills in the worked example: customer Lumi (2 h regular -> 3 h first visit) with Aino.
// selectOption waits until the options have loaded from the API.
async function fillWorkedExample(page: Page, time: string) {
  await select(page, "Asiakas").selectOption({ label: "Uusi Asiakas Lumi (tavallisesti 2 h)" });
  await select(page, "Siivooja").selectOption({ label: "Aino Esimerkki" });
  await select(page, "Aloitusaika").selectOption({ label: time });
}

test("worked example: 9.00 fails on lunch, the 8.30 suggestion can be booked", async ({ page }) => {
  // 1. 9.00 does not fit: Aino's 12.15 visit leaves no time for lunch.
  await fillWorkedExample(page, "9.00");
  await page.getByRole("button", { name: "Tarkista", exact: true }).click();
  await expect(page.getByText("Aika ei sovi.")).toBeVisible();
  await expect(page.getByText("Lounaalle jää vain 0 min, tarvitaan 30 min.")).toBeVisible();
  // The red preview on the timeline.
  await expect(ainoColumn(page).getByText("Ei sovi 9.00–12.00")).toBeVisible();

  // 2. Pick the 8.30 suggestion. The same-cleaner group is listed first, so .first()
  // is Aino's 8.30 even if another group happened to offer 8.30 too.
  await page.getByRole("button", { name: /^klo 8\.30–11\.30/ }).first().click();

  // 3. The form is filled in and the check re-runs by itself (no "Tarkista" click).
  await expect(select(page, "Aloitusaika")).toHaveValue("510"); // 8.30 in minutes
  await expect(page.getByText("Aika sopii. Voit varata sen.")).toBeVisible();
  // The yellow preview replaces the red one.
  await expect(ainoColumn(page).getByText("Ehdotus 8.30–11.30")).toBeVisible();
  await expect(ainoColumn(page).getByText("Ei sovi 9.00–12.00")).toHaveCount(0);

  // 4. Book it.
  await page.getByRole("button", { name: "Varaa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Varaus onnistui!" })).toBeVisible();
  await expect(page.getByText("klo 8.30–11.30")).toBeVisible();

  // 5. The booked visit appears in Aino's column as "Varattu" (the emerald block).
  const booked = ainoColumn(page).getByRole("listitem").filter({ hasText: "Varattu" });
  await expect(booked).toContainText("8.30–11.30");
  await expect(booked).toContainText("Uusi Asiakas Lumi");

  // 6. Lumi now has a first visit, so she is no longer offered for a new one.
  await page.getByRole("button", { name: "Tee uusi varaus" }).click();
  const customer = select(page, "Asiakas");
  // Wait for the reloaded list first, so an empty list while loading cannot pass the check.
  await expect(customer.locator("option", { hasText: "Uusi Asiakas Sade" })).toHaveCount(1);
  await expect(customer.locator("option", { hasText: "Uusi Asiakas Lumi" })).toHaveCount(0);
});

test("reset restores the sample data", async ({ page }) => {
  // The day's visits as shown before any booking, to compare against after the reset.
  const visits = schedule(page).getByRole("listitem");
  await expect(ainoColumn(page).getByText("12.15–14.15")).toBeVisible(); // schedule loaded
  const original = await visits.allInnerTexts();

  // Make a booking.
  await fillWorkedExample(page, "8.30");
  await page.getByRole("button", { name: "Tarkista", exact: true }).click();
  await expect(page.getByText("Aika sopii. Voit varata sen.")).toBeVisible();
  await page.getByRole("button", { name: "Varaa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Varaus onnistui!" })).toBeVisible();
  await expect(ainoColumn(page).getByText("Varattu")).toBeVisible();

  // Back to the form (the confirmation replaced it), then move to the next day, as a tab
  // left open past midnight would be on another day than the server's worked example.
  await page.getByRole("button", { name: "Tee uusi varaus" }).click();
  const dateField = page.getByRole("textbox", { name: "Päivä", exact: true });
  const exampleDate = await dateField.inputValue();
  const nextDay = new Date(Date.parse(`${exampleDate}T00:00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await dateField.fill(nextDay);
  // The schedule shows the next day (Finnish "d.m.yyyy", e.g. "4.12.2026"; also on a
  // weekend, which simply has no visits). Only the worked-example day has Aino at 12.15.
  const [year, month, day] = nextDay.split("-").map(Number);
  await expect(schedule(page)).toContainText(`${day}.${month}.${year}`);
  await expect(ainoColumn(page).getByText("12.15–14.15")).toHaveCount(0);

  // Reset: the UI returns to the server's worked-example day, the booking is gone and
  // the day looks exactly as it did at the start.
  await page.getByRole("button", { name: "Palauta demotiedot" }).click();
  await expect(dateField).toHaveValue(exampleDate);
  await expect(page.getByRole("heading", { name: "Uusi ensikäynti" })).toBeVisible();
  await expect(ainoColumn(page).getByText("Varattu")).toHaveCount(0);
  await expect(visits).toHaveText(original, { useInnerText: true });

  // Lumi needs a first visit again, so she is back in the list.
  const lumi = select(page, "Asiakas").locator("option", { hasText: "Uusi Asiakas Lumi" });
  await expect(lumi).toHaveCount(1);
});

// Concurrency (PLAN.md step 9): while a booking or reset request is in flight, the UI must
// lock the right controls, and after a failed request it must work again. Requests are held
// or failed with page.route, so the tests control the timing instead of sleeping.
test.describe("concurrency", () => {
  // Gates still closed when a test ends (for example an assertion failed while a request
  // was held). afterEach opens them and removes the routes, so nothing is left hanging.
  let openGates: (() => void)[] = [];
  test.afterEach(async ({ page }) => {
    openGates.forEach((open) => open());
    openGates = [];
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  // Holds the page's requests to `url` until release() is called, and counts them.
  async function holdRequests(page: Page, url: string) {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    openGates.push(open);
    const held = { count: 0, release: () => open() };
    await page.route(url, async (route) => {
      held.count += 1;
      await gate;
      await route.continue();
    });
    return held;
  }

  // Every form field, as the user sees them.
  const formFields = (page: Page) => [
    select(page, "Asiakas"),
    select(page, "Siivooja"),
    page.getByRole("textbox", { name: "Päivä", exact: true }),
    select(page, "Aloitusaika"),
    page.getByRole("spinbutton", { name: "Ensikäynnin lisäaika (%)" }),
  ];
  const checkButton = (page: Page) => page.getByRole("button", { name: "Tarkista", exact: true });
  const bookButton = (page: Page) => page.getByRole("button", { name: "Varaa", exact: true });
  const resetButton = (page: Page) => page.getByRole("button", { name: "Palauta demotiedot" });

  // Lumi with Aino at 8.30 fits, so "Varaa" becomes enabled.
  async function prepareBooking(page: Page) {
    await fillWorkedExample(page, "8.30");
    await checkButton(page).click();
    await expect(page.getByText("Aika sopii. Voit varata sen.")).toBeVisible();
  }

  test("clicking Varaa repeatedly sends only one booking", async ({ page }) => {
    // "**/api/bookings" does not match /api/bookings/check, so checks are not held.
    const bookings = await holdRequests(page, "**/api/bookings");
    await prepareBooking(page);

    // Three clicks in one fast action, before the response can arrive.
    await bookButton(page).click({ clickCount: 3 });
    await expect(page.getByRole("button", { name: "Varataan…" })).toBeDisabled();
    await expect.poll(() => bookings.count).toBe(1);

    bookings.release();
    await expect(page.getByRole("heading", { name: "Varaus onnistui!" })).toBeVisible();
    expect(bookings.count).toBe(1); // still one after the response
    await expect(ainoColumn(page).getByRole("listitem").filter({ hasText: "Varattu" })).toHaveCount(1);
  });

  test("while a booking is saved, the form, Varaa, Tarkista and reset are disabled", async ({ page }) => {
    const bookings = await holdRequests(page, "**/api/bookings");
    await prepareBooking(page);
    await bookButton(page).click();

    // While saving, "Varaa" reads "Varataan…".
    await expect(page.getByRole("button", { name: "Varataan…" })).toBeDisabled();
    for (const field of formFields(page)) await expect(field).toBeDisabled();
    await expect(checkButton(page)).toBeDisabled();
    await expect(resetButton(page)).toBeDisabled();

    bookings.release();
    await expect(page.getByRole("heading", { name: "Varaus onnistui!" })).toBeVisible();
  });

  test("while a reset runs, the form, Tarkista and Varaa are disabled", async ({ page }) => {
    await prepareBooking(page);
    // Enabled first, so the test shows that the reset is what disables them.
    await expect(checkButton(page)).toBeEnabled();
    await expect(bookButton(page)).toBeEnabled();

    // Only the page's reset is held; beforeEach resets through `request`, not the page.
    const resets = await holdRequests(page, "**/api/demo/reset");
    await resetButton(page).click();

    await expect(page.getByRole("button", { name: "Palautetaan…" })).toBeDisabled();
    for (const field of formFields(page)) await expect(field).toBeDisabled();
    await expect(checkButton(page)).toBeDisabled();
    await expect(bookButton(page)).toBeDisabled();

    resets.release();
    await expect(resetButton(page)).toBeEnabled();
    await expect(select(page, "Asiakas")).toBeEnabled();
  });

  test("after a failed booking, an error is shown and the form works again", async ({ page }) => {
    // The server never sees this request: Playwright answers it with a 500.
    await page.route("**/api/bookings", (route) => route.fulfill({ status: 500 }));
    await prepareBooking(page);
    await bookButton(page).click();

    await expect(page.getByText("Varaus epäonnistui. Yritä uudelleen.")).toBeVisible();
    for (const field of formFields(page)) await expect(field).toBeEnabled();
    await expect(checkButton(page)).toBeEnabled();
    await expect(resetButton(page)).toBeEnabled();

    // With the server reachable again, a new check and booking succeed. (After any booking
    // response the app clears the old check, so "Varaa" needs a fresh "Tarkista".)
    await page.unroute("**/api/bookings");
    await checkButton(page).click();
    await expect(page.getByText("Aika sopii. Voit varata sen.")).toBeVisible();
    await bookButton(page).click();
    await expect(page.getByRole("heading", { name: "Varaus onnistui!" })).toBeVisible();
  });

  test("after a failed reset, an error is shown and the controls work again", async ({ page }) => {
    await page.route("**/api/demo/reset", (route) => route.fulfill({ status: 500 }));
    await resetButton(page).click();

    const error = page.getByText("Palautus epäonnistui. Yritä uudelleen.");
    await expect(error).toBeVisible();
    await expect(resetButton(page)).toBeEnabled();
    for (const field of formFields(page)) await expect(field).toBeEnabled();

    // The form works: a check runs and fits.
    await prepareBooking(page);

    // With the server reachable again, the reset succeeds and the error goes away.
    await page.unroute("**/api/demo/reset");
    await resetButton(page).click();
    await expect(error).toHaveCount(0);
    await expect(resetButton(page)).toBeEnabled();
  });
});
