// Local, fictional clinic only. Use the same preview and Playwright setup as clinic.browser.cjs.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4180);
(async () => {
  const executablePath = process.env.CHROMIUM_PATH || (await require('@sparticuz/chromium').executablePath());
  const browser = await chromium.launch({ executablePath, args: ['--disable-gpu'] });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    p.setDefaultTimeout(7000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const user = { name: 'Demo staff', role: 'staff', permissions: ['patients'], clinicName: 'Demo' };
    let status = 503;
    const patients = Array.from({ length: 27 }, (_, i) => ({
      _id: String(i + 1),
      name: 'Example ' + (i + 1),
      patientId: 'P-' + (i + 1),
    }));
    await p.route('**/*', (route) => {
      const url = new URL(route.request().url());
      const reply = (json, status = 200) =>
        route.fulfill({
          json,
          status,
          headers: {
            'Access-Control-Allow-Origin': base,
            'Access-Control-Allow-Headers': 'Authorization, Content-Type',
            'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          },
        });
      if (url.pathname.startsWith('/api/')) {
        if (route.request().method() === 'OPTIONS') return reply({});
        if (url.pathname === '/api/auth/login') return reply({ user, token: 'demo-session' });
        if (url.pathname === '/api/auth/me') return reply({ user });
        if (url.pathname === '/api/patients') {
          if (status !== 200) return reply({ message: 'Records unavailable' }, status);
          return reply(url.searchParams.has('search') ? [] : patients);
        }
        return reply([]);
      }
      return url.origin === base ? route.continue() : route.abort();
    });
    await p.goto(base + '/login');
    const time = await p.evaluate(() => performance.timeOrigin);
    const button = (name) => p.getByRole('button', { name, exact: true });
    await p.locator('[name=email]').fill('clinic@example.com');
    await p.locator('[name=password]').fill('Example1234!');
    await button('Show password').click();
    await button('Hide password').click();
    await button('Sign in').click();
    await p.waitForURL(base + '/patients');
    await button('Retry').waitFor();
    status = 200;
    await button('Retry').click();
    await button('Next page').click();
    await p.getByText('P-27', { exact: true }).waitFor();
    assert.equal(await p.locator('.table-panel tbody tr').count(), 2);
    await button('Previous page').click();
    await p.getByText('P-1', { exact: true }).waitFor();
    const search = p.locator('.search-box input');
    await search.fill('No such person');
    await button('Clear filters').click();
    await button('Next page').waitFor();
    status = 401;
    await search.fill('expired');
    await p.waitForURL(base + '/login');
    assert.equal(await p.evaluate(() => localStorage.getItem('clinic-token')), null);
    assert.equal(time, await p.evaluate(() => performance.timeOrigin));
    assert.deepEqual(errors, []);
    console.log('Mocked login, data retry, pagination, filters and session expiry passed');
  } finally {
    await browser.close();
  }
})();
