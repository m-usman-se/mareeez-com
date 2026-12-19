import assert from 'node:assert/strict';
import test from 'node:test';

test('health endpoint and clinic logos support separate frontend origins', async (t) => {
  process.env.NODE_ENV = 'production';
  process.env.CLIENT_URL = 'https://mareeez.example';
  const { default: app } = await import('../src/app.js');
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  }));
  await new Promise((resolve) => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${origin}/api/health`, { headers: { Origin: 'https://mareeez.example' } });
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', service: 'mareeez-clinic-api' });
  assert.equal(health.headers.get('access-control-allow-origin'), 'https://mareeez.example');

  const logo = await fetch(`${origin}/uploads/clinic-logos/not-found.png`, { headers: { Origin: 'https://mareeez.example' } });
  assert.equal(logo.status, 404);
  assert.equal(logo.headers.get('cross-origin-resource-policy'), 'cross-origin');
});
