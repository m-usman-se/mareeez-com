// Run after vite build + vite preview --host 127.0.0.1 --port 4180.
// Requires playwright-core and either CHROMIUM_PATH or @sparticuz/chromium.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdir } = require('node:fs/promises');
const base = 'http://127.0.0.1:' + Number(process.env.PREVIEW_PORT || 4180);
const out = process.env.SCREENSHOTS || '/tmp/mareeez-qa';
const clinic = {
  name: 'Demo Receptionist',
  role: 'clinic_admin',
  clinicName: 'Demo Family Medical Centre',
  permissions:
    'dashboard patients appointments phc_register doctors prescriptions inventory expenses earnings reports team branding whatsapp manageStaff'.split(
      ' ',
    ),
  clinic: { monthlyFeePkr: 2000 },
  allowedStaffRoles: ['Receptionist'],
};
const actions = {
  'phc-registers': 'Add Entry',
  patients: 'Add patient',
  appointments: 'New appointment',
  doctors: 'Add doctor',
  stock: 'Add item',
  expenses: 'Record expense',
  income: 'Add procedure income',
  team: 'Add team member',
  'super-admin': 'Create clinic',
};
const modules = {
  patients: 'Patients',
  appointments: 'Appointments',
  'phc-registers': 'PHC Registers',
  doctors: 'Doctors',
  stock: 'Inventory',
  expenses: 'Expenses',
  income: 'Earnings',
  team: 'Team access',
  reports: 'Reports',
  settings: 'Clinic Settings',
};

async function check(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 860 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(6500);
  let user = clinic;
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/api/')) {
      const fixtures = {
        '/api/auth/me': { user },
        '/api/dashboard': { patients: 2, todayAppointments: 1 },
        '/api/analytics/finance': {},
        '/api/income/summary': {},
        '/api/phc-registers/status/today': {},
        '/api/super-admin/backups': { enabled: true, entries: [] },
        '/api/patients': [
          { _id: 'fake', name: 'Example Patient', patientId: 'DEMO-001', age: 34, gender: 'Female' },
        ],
      };
      return route.fulfill({
        json: fixtures[url.pathname] ?? [],
        headers: {
          'Access-Control-Allow-Origin': base,
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        },
      });
    }
    if (url.origin !== base) return route.abort();
    return route.continue();
  });
  async function capture(name) {
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    const dims = await page.evaluate(() => {
      const root = document.documentElement;
      const modal = document.querySelector('[role=dialog],dialog[open]');
      return [root.scrollWidth - root.clientWidth, modal ? modal.scrollWidth - modal.clientWidth : 0];
    });
    if (dims.some((d) => d > 2)) errors.push(name + ' overflow page/dialog ' + dims.join('/'));
    await page.screenshot({ path: path.join(out, width + '-' + name + '.png') });
  }
  const heading = page.locator('main h1:visible').first();
  async function review(name) {
    await page.waitForURL(base + '/' + name);
    await heading.waitFor();
    await capture(name);
    if (name === 'dashboard') {
      const stacked = await page.locator('.quick-action').evaluateAll((items) => {
        const rects = items.map((el) => el.getBoundingClientRect());
        return rects.length > 1 && rects.every((r, i) => !i || r.top >= rects[i - 1].bottom - 1);
      });
      if (!stacked) errors.push('dashboard actions should stack vertically');
    }
    if (['expenses', 'income'].includes(name)) {
      await page.getByRole('button', { name: 'Charts', exact: true }).click();
      await page.locator('.chart-card').first().waitFor();
      await page.getByRole('button', { name: 'Records', exact: true }).click();
      await page.locator('.table-toolbar').waitFor();
    }
    if (name === 'reports') {
      await page.locator('.report-card-launch').first().click();
    } else if (actions[name]) {
      await page.getByRole('button', { name: actions[name], exact: true }).first().click();
    } else return;
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.ok(await dialog.locator('input,select,textarea').count(), name + ' form fields missing');
    await capture(name + '-form');
    await dialog
      .getByRole('button', { name: /^Close/i })
      .first()
      .click();
    await dialog.waitFor({ state: 'hidden' });
    if (name === 'patients') {
      await page.getByRole('tab', { name: /Scanned Slips/i }).click();
      await page.getByRole('group', { name: 'Filter prescription slips' }).waitFor();
      await capture('prescriptions');
    }
  }
  try {
    await page.goto(base + '/login');
    await page.locator('input[type=password]').waitFor();
    await capture('login');
    await page.evaluate(() => localStorage.setItem('clinic-token', 'local-fictional-session'));
    await page.goto(base + '/dashboard');
    await review('dashboard');
    const origin = await page.evaluate(() => performance.timeOrigin);
    assert.equal(await page.getByRole('button', { name: 'Book appointment' }).count(), 1);
    assert.equal(await page.locator('.chart-card').count(), 0);
    await page.getByRole('button', { name: /Show trends/ }).click();
    await page.locator('.chart-card').first().waitFor();
    await page.getByRole('button', { name: /Hide/ }).first().click();
    await page.getByRole('searchbox', { name: 'Find patient' }).fill('Example');
    await page.keyboard.press('Enter');
    await page.waitForURL(base + '/patients');
    await page.locator('.profile-link').first().waitFor();
    assert.equal(await page.locator('.search-box input').inputValue(), 'Example');
    if (width < 681) {
      await page.locator('.pocket-nav').getByText('Visits').click();
      await page.waitForURL(base + '/appointments');
      await page.locator('.pocket-nav').getByText('Home').click();
    } else await page.goBack();
    await page.waitForURL(base + '/dashboard');
    await heading.waitFor();
    await page.getByRole('button', { name: 'Quick access' }).click();
    const finder = page.getByRole('dialog', { name: 'Quick access' });
    await finder.waitFor();
    await capture('quick');
    await finder.getByRole('searchbox').fill('Doctors');
    await page.keyboard.press('Enter');
    await page.waitForURL(base + '/doctors');
    await page.goBack();
    await page.waitForURL(base + '/dashboard');
    await heading.waitFor();
    for (const [name, query] of Object.entries(modules)) {
      await page.keyboard.press('Control+k');
      await finder.getByRole('button', { name: query }).first().click();
      await finder.waitFor({ state: 'hidden' });
      await review(name);
    }
    assert.equal(await page.evaluate(() => performance.timeOrigin), origin, 'Unexpected full reload');
    user = { name: 'Demo Platform', role: 'super_admin', permissions: [] };
    await page.goto(base + '/super-admin');
    await review('super-admin');
    user = { ...clinic, permissions: ['dashboard'] };
    await page.goto(base + '/dashboard');
    await heading.waitFor();
    await page.getByRole('button', { name: 'Quick access' }).click();
    await finder.waitFor();
    assert.equal(await finder.getByText('Doctors / Specialists').count(), 0);
    await page.keyboard.press('Escape');
    await page.goto(base + '/patients');
    await page.locator('.access-denied').waitFor();
    await capture('denied');
    user = { ...clinic, subscriptionStatus: 'Expired' };
    await page.goto(base + '/dashboard');
    await page.locator('.subscription-lock').waitFor();
    await capture('expired');
  } catch (e) {
    await capture('failure').catch(() => {});
    errors.push(page.url() + ' ' + e.message.slice(0, 500));
  } finally {
    await page.close();
  }
  console.log(width, errors.length ? errors : 'passed');
  return errors;
}
(async () => {
  await mkdir(out, { recursive: true });
  const executablePath = process.env.CHROMIUM_PATH || (await require('@sparticuz/chromium').executablePath());
  const browser = await chromium.launch({ executablePath, args: ['--disable-gpu'] });
  try {
    const failures = (
      await Promise.all(
        (process.env.QA_WIDTHS || '320,390,768,1440')
          .split(',')
          .map(Number)
          .map((width) => check(browser, width)),
      )
    ).flat();
    assert.equal(failures.length, 0, 'See failures above and screenshots in ' + out);
  } finally {
    await browser.close();
  }
})();
