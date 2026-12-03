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

  // Reset: the booking is gone and the day looks exactly as it did at the start.
  await page.getByRole("button", { name: "Palauta demotiedot" }).click();
  await expect(page.getByRole("heading", { name: "Uusi ensikäynti" })).toBeVisible();
  await expect(ainoColumn(page).getByText("Varattu")).toHaveCount(0);
  await expect(visits).toHaveText(original, { useInnerText: true });

  // Lumi needs a first visit again, so she is back in the list.
  const lumi = select(page, "Asiakas").locator("option", { hasText: "Uusi Asiakas Lumi" });
  await expect(lumi).toHaveCount(1);
});
