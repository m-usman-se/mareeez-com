# Clinic regression checks

Use Node 22 and run `npm ci`, `npm test` and `npm run build` from the client directory. Run the browser suite against a local preview built with the default API path. No real clinic credentials or network access to a clinic API are needed. The test page intercepts API calls with synthetic fixtures and blocks other external requests.

Install the browser harness separately from the production dependencies in a temporary folder or CI environment. One Linux example is below.

```sh
harness=$(mktemp -d)
npm install --prefix "$harness" playwright-core@1.66.1 @sparticuz/chromium@133.0.0
export NODE_PATH="$harness/node_modules"
npm run preview -- --host 127.0.0.1 --port 4180 --strictPort
```

In a second terminal with the same NODE_PATH, run the following commands. Alternatively use an installed Chrome executable via CHROMIUM_PATH with playwright-core.

```sh
node tests/clinic.browser.cjs
node tests/session.browser.cjs
```

The first suite saves local screenshots under /tmp/mareeez-qa. The second tests authentication, retry, pagination, filtering and session expiry. These checks cover the browser against fixtures. Separately verify API writes, role enforcement, printing and recovery in a dedicated test environment.
