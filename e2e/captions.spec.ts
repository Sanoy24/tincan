import { expect, test } from "@playwright/test";

const LONG = "I am cooking dinner for the whole family tonight, so come over whenever you like, ".repeat(4) + "last";

const SCREENS = [
  { name: "laptop", width: 1280, height: 720 },
  { name: "desktop", width: 1920, height: 1080 },
  { name: "small window", width: 800, height: 600 },
  { name: "phone", width: 390, height: 844 },
  { name: "phone on its side", width: 844, height: 390 },
];

test.use({ channel: "chrome" });

for (const { name, ...viewport } of SCREENS) {
  test(`long captions stay below the face on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await page.evaluate((words) => {
      document.getElementById("lobby")!.hidden = true;
      const call = document.getElementById("call")!;
      call.hidden = false;
      call.dataset.state = "talking";
      document.getElementById("waiting")!.hidden = true;
      document.getElementById("own-caption")!.textContent = words;
      const line = `<li><p class="text">${words}</p><p class="original">${words}</p></li>`;
      document.getElementById("captions")!.innerHTML = line + line;
    }, LONG);

    const captions = (await page.locator("#captions").boundingBox())!;
    expect(captions.y).toBeGreaterThan(viewport.height * 0.45);

    const own = (await page.locator("#own-caption").boundingBox())!;
    const overlaps = own.y + own.height > captions.y && own.x < captions.x + captions.width;
    expect(overlaps).toBe(false);

    // The newest words are the ones that must survive.
    for (const selector of ["#own-caption", "#captions li:last-child .text", "#captions li:last-child .original"]) {
      const hidden = await page.locator(selector).evaluate((element) => {
        const text = element.firstChild!;
        const range = document.createRange();
        range.setStart(text, text.textContent!.length - 4);
        range.setEnd(text, text.textContent!.length);
        const [word, box] = [range.getBoundingClientRect(), element.getBoundingClientRect()];
        return word.top < box.top - 4 || word.bottom > box.bottom + 4;
      });
      expect(hidden, selector).toBe(false);
    }
    await page.screenshot({ path: test.info().outputPath("captions.png") });
  });
}
