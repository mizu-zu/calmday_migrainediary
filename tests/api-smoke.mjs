import assert from 'node:assert/strict';
const base = process.env.TEST_API_URL ?? 'http://localhost:3001/api';
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
async function request(path, method = 'GET', body, cookie = '', headers = {}) {
  const response = await fetch(`${base}/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Diary-Request': '1',
      Origin: origin,
      Cookie: cookie,
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get('set-cookie'),
  };
}
const email = `http-${Date.now()}@example.test`,
  password = 'HttpSmoke2027!';
assert.equal((await request('health')).status, 200);
const register = await request('account/register', 'POST', {
  email,
  password,
  timezone: 'Europe/Moscow',
});
assert.equal(register.status, 201);
assert.match(register.cookie, /HttpOnly/i);
assert.match(register.cookie, /SameSite=Lax/i);
const cookie = register.cookie.split(';')[0];
assert.equal((await request('account/me', 'GET', undefined, cookie)).data.email, email);
const med = await request('pharmacy', 'POST', { name: 'HTTP проверка', category: 'other' }, cookie);
assert.equal(med.status, 201);
assert.equal(
  (
    await request(
      `pharmacy/${med.data.id}/packs`,
      'POST',
      { purchasedOn: '2026-12-01', quantity: 6 },
      cookie,
    )
  ).status,
  201,
);
const attack = await request(
  'diary',
  'POST',
  {
    startedAt: '2026-12-02T09:00:00Z',
    intensity: 4,
    intakes: [{ medicationId: med.data.id, takenAt: '2026-12-02T09:30:00Z', quantity: 1 }],
  },
  cookie,
);
assert.equal(attack.status, 201);
assert.equal((await request('pharmacy', 'GET', undefined, cookie)).data[0].packs[0].remaining, 5);
assert.equal(
  (await request('diary', 'POST', { startedAt: 'bad', intensity: 11 }, cookie)).status,
  400,
);
assert.equal(
  (
    await request('pharmacy', 'POST', { name: 'CSRF', category: 'other' }, cookie, {
      'X-Diary-Request': '',
    })
  ).status,
  403,
);
assert.equal(
  (
    await request('pharmacy', 'POST', { name: 'Origin', category: 'other' }, cookie, {
      Origin: 'https://untrusted.example',
    })
  ).status,
  403,
);
const other = await request('account/register', 'POST', {
  email: `other-${email}`,
  password,
  timezone: 'UTC',
});
const otherCookie = other.cookie.split(';')[0];
assert.equal(
  (await request(`diary/${attack.data.id}`, 'DELETE', undefined, otherCookie)).status,
  404,
);
assert.equal(
  (
    await request(
      `pharmacy/${med.data.id}/packs`,
      'POST',
      { purchasedOn: '2026-12-01', quantity: 1 },
      otherCookie,
    )
  ).status,
  404,
);
assert.deepEqual((await request('pharmacy', 'GET', undefined, otherCookie)).data, []);
assert.equal(
  (await request('analytics?month=2026-12', 'GET', undefined, cookie)).data.consumption[0].quantity,
  1,
);
await request(`diary/${attack.data.id}`, 'DELETE', undefined, cookie);
assert.equal((await request('pharmacy', 'GET', undefined, cookie)).data[0].packs[0].remaining, 6);
assert.equal((await request('account/logout', 'POST', undefined, cookie)).status, 201);
assert.equal((await request('account/me', 'GET', undefined, cookie)).status, 401);
assert.equal((await request('account/login', 'POST', { email, password })).status, 201);
console.log('HTTP smoke: сессии, cookie, CSRF, валидация, 6 → 5 → 6, аналитика и изоляция — OK');
