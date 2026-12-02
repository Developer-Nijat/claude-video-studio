// Template scenes file. Copy it to projects/<p>/scripts/scenes.cjs and adapt.
// Credentials come from the environment, never from this file:
//   APP_EMAIL=... APP_PASSWORD=... node tools/web-recorder/run.cjs projects/<p>/scripts/scenes.cjs projects/<p>/intermediates/recordings
// From projects/<p>/scripts/ the studio root is three levels up.
const {move, to, click, wheel, smoothScroll, yOfText, settle, wait} = require('../../../tools/web-recorder/recorder.cjs');

module.exports = {
  baseUrl: 'http://localhost:3000',
  preset: 'desktop', // 'desktop' 1440x810 @1.5x, or 'mobile' 390x844 @3x
  colorScheme: 'light',
  locale: 'az-AZ',

  // Runs before each scene, not recorded. Remove it for public pages.
  async login(page, baseUrl) {
    await page.goto(baseUrl + '/login');
    await page.fill('input[type=email]', process.env.APP_EMAIL || '');
    await page.fill('input[type=password]', process.env.APP_PASSWORD || '');
    await page.click('button[type=submit]');
    await page.waitForURL(u => !u.pathname.startsWith('/login'), {timeout: 120000});
  },

  scenes: {
    // Desktop: hover a few cards, scroll, hover a list item. ~8 s of footage.
    s01_dashboard: {
      start: '/',
      scenario: async p => {
        await wait(p, 800);
        await to(p, p.getByText('Some card title'), 900);
        await wait(p, 600);
        await wheel(p, 250, 900);
        await wait(p, 1500);
      },
    },
    // Navigate by clicking (client-side routing avoids white flashes), then let data load.
    s02_detail: {
      start: '/items',
      scenario: async p => {
        await wait(p, 700);
        await click(p, p.getByText('An item name'), 900);
        await p.waitForURL(/items\/./);
        await settle(p);
        await wait(p, 1500);
        await click(p, p.getByRole('tab', {name: 'A tab'}), 900);
        await settle(p);
        await wait(p, 2000);
      },
    },
    // Mobile page (no cursor): eased scroll to sections by their heading text.
    s03_mobile: {
      preset: 'mobile',
      baseUrl: 'http://localhost:3002',
      login: false,
      start: '/public/page',
      pre: 5000, // let entrance animations finish before recording
      scenario: async p => {
        await wait(p, 2400);
        await smoothScroll(p, (await yOfText(p, 'Section title')) - 110, 2000);
        await wait(p, 2000);
      },
    },
  },
};
