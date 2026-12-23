import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { handler } from './index.js';

const booking = {
  name: 'Мария Иванова',
  email: 'maria@example.com',
  topic: 'frontend',
  time: '2030-11-05T12:00:00+03:00',
};

const request = async (event, status) => {
  const response = await handler({ httpMethod: 'POST', ...event });
  assert.equal(response.statusCode, status);
  assert.equal(response.headers['Content-Type'], 'application/json');
  const data = JSON.parse(response.body);
  if (status !== 200) assert.ok(Array.isArray(data.errors) && data.errors.length);
  return data;
};

test('rejects non-POST requests before parsing the body', async () => {
  for (const httpMethod of ['GET', 'PUT', 'DELETE', 'OPTIONS']) {
    await request({ httpMethod, body: '{' }, 405);
  }
});

test('accepts a JSON booking and returns only the four booking fields', async () => {
  const body = JSON.stringify({ ...booking, extra: true });
  assert.deepEqual(await request({ body }, 200), booking);
});

test('decodes UTF-8 in base64 and accepts UTC', async () => {
  const data = { ...booking, time: '2030-11-05T09:00:00.000Z' };
  const body = Buffer.from(JSON.stringify(data)).toString('base64');
  assert.deepEqual(await request({ body, isBase64Encoded: true }, 200), data);
});

test('reports all invalid fields together', async () => {
  for (const body of [undefined, null, '', '  ', 'null', '[]', '{}', '{"email":"maria"}']) {
    const { errors } = await request({ body }, 400);
    assert.deepEqual(errors.map((e) => e.split(':')[0]), ['name', 'email', 'topic', 'time']);
  }
});

test('returns errors for invalid JSON and encoded garbage', async () => {
  await request({ body: '{' }, 400);
  await request({ body: 'bm90IGpzb24=', isBase64Encoded: true }, 400);
});

const invalid = {
  name: ['  ', 1, null],
  email: ['missing.at', 'no@dot', 'a@@b.com', 'a@b.', 'a@b..org', 'a b@c.org'],
  topic: ['', {}, false],
  time: ['2030-11-05T12:00:00', '2030-02-29T12:00:00Z', '2030-11-05T12:00:00+25:00'],
};

for (const [field, values] of Object.entries(invalid)) {
  test('identifies an invalid ' + field, async () => {
    for (const value of values) {
      const body = JSON.stringify({ ...booking, [field]: value });
      const { errors } = await request({ body }, 400);
      assert.equal(errors.length, 1);
      assert.ok(errors[0].startsWith(field + ':'));
    }
  });
}
