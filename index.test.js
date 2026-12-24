import { URL } from 'node:url';
import { parseBooking } from './src/booking.js';
import process from 'node:process';
import console from 'node:console';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { handler } from './index.js';
import consultants from './consultants.json' with { type: 'json' };
import { selectConsultant } from './src/selectConsultant.js';
import { consultationEnd, validateTime } from './src/time.js';

const calls = [];
let status;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-04T06:00:00Z'));
  vi.stubEnv('CALDAV_URL', 'https://calendar.example.com/calendar/');
  vi.stubEnv('CALDAV_USER', 'school@example.com');
  vi.stubEnv('CALDAV_PASSWORD', 'test-only');
  vi.stubEnv('ALLOWED_ORIGIN', 'https://school.example');
  calls.length = 0;
  status = 201;
  vi.stubGlobal('fetch', async (url, { method, headers, body }) => {
    calls.push({ method, url: new URL(url).pathname, headers, body });
    if (status === 0) throw new TypeError('Connection failed');
    return { status, ok: status >= 200 && status < 300 };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const booking = {
  name: 'Мария Иванова',
  email: 'maria@example.com',
  topic: 'frontend',
  time: '2030-11-05T12:00:00+03:00',
};

test('parses JSON and base64 into the same trimmed booking', () => {
  const json = JSON.stringify({ ...booking, name: '  Мария Иванова  ' });
  const expected = { booking, errors: [] };
  assert.deepEqual(parseBooking({ body: json }), expected);
  const body = Buffer.from(json).toString('base64');
  assert.deepEqual(parseBooking({ body, isBase64Encoded: true }), expected);
});

test('reports malformed JSON and missing fields', () => {
  assert.match(parseBooking({ body: '{' }).errors[0], /^body:/);
  assert.equal(parseBooking({}).errors.length, 4);
});

test('rejects weekends and starts outside working hours', () => {
  const now = new Date('2030-11-04T09:00:00Z');
  for (const time of ['05T09:59', '05T18:30', '09T12:00', '10T12:00']) {
    assert.match(validateTime(new Date('2030-11-' + time + ':00+03:00'), now), /^time:/);
  }
});

const request = async (event, status) => {
  const response = await handler({ httpMethod: 'POST', ...event });
  assert.equal(response.statusCode, status);
  assert.equal(response.headers['Access-Control-Allow-Origin'], process.env.ALLOWED_ORIGIN);
  assert.equal(response.headers['Content-Type'], 'application/json');
  const data = JSON.parse(response.body);
  if (status >= 400) assert.ok(Array.isArray(data.errors) && data.errors.length);
  return data;
};

test('reads the allowed origin on each preflight and POST without contacting CalDAV', async () => {
  for (const origin of ['https://school.example', 'https://another.example']) {
    vi.stubEnv('ALLOWED_ORIGIN', origin);
    const response = await handler({ httpMethod: 'OPTIONS', body: '{' });
    assert.equal(response.statusCode, 204);
    assert.equal(response.body, '');
    assert.equal(response.headers['Access-Control-Allow-Origin'], origin);
    assert.equal(response.headers['Access-Control-Allow-Methods'], 'POST, OPTIONS');
    assert.equal(response.headers['Access-Control-Allow-Headers'], 'Content-Type');
    await request({ body: '{}' }, 400);
  }
  assert.equal(calls.length, 0);
});

test('rejects unsupported requests before parsing the body', async () => {
  for (const httpMethod of ['GET', 'PUT', 'DELETE']) {
    await request({ httpMethod, body: '{' }, 405);
  }
});

test('selects only matching consultants at both ends of the random range', () => {
  const first = { topics: ['other', 'test'] };
  const last = { topics: ['test'] };
  const list = [{ topics: ['testing'] }, first, { topics: [] }, last];
  assert.equal(selectConsultant(list, 'test', () => 0), first);
  assert.equal(selectConsultant(list, 'test', () => 0.999), last);
  assert.equal(selectConsultant(list, 'unknown'), null);
  assert.equal(selectConsultant([], 'test'), null);
});

test('returns a consultant who teaches backend', async () => {
  const body = JSON.stringify({ ...booking, topic: 'backend' });
  const result = await request({ body }, 201);
  assert.ok(consultants.some(({ name, topics }) =>
    name === result.consultant && topics.includes('backend')));
});

test('distinguishes an unknown topic from an empty topic', async () => {
  for (const [topic, status] of [['astrology', 422], ['  ', 400]]) {
    const body = JSON.stringify({ ...booking, topic });
    const { errors } = await request({ body }, status);
    assert.ok(errors[0].startsWith('topic:'));
  }
});

test('decodes UTF-8 in base64 and accepts UTC', async () => {
  const data = { ...booking, topic: 'testing', time: '2030-11-05T09:00:00.000Z' };
  const body = Buffer.from(JSON.stringify(data)).toString('base64');
  const result = await request({ body, isBase64Encoded: true }, 201);
  assert.equal(result.consultant, consultants.find((c) => c.topics.includes(data.topic)).name);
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

test('accepts both boundaries and arbitrary minutes in Moscow on weekdays', () => {
  const now = new Date('2030-11-05T06:00:00Z');
  for (const clock of ['10:00', '12:15', '18:00']) {
    assert.equal(validateTime(new Date('2030-11-05T' + clock + ':00+03:00'), now), null);
  }
});

test('uses the supplied current instant and keeps the original date unchanged', () => {
  const start = new Date('2030-11-05T09:15:00Z');
  assert.equal(validateTime(start, new Date('2030-11-05T09:14:59Z')), null);
  assert.match(validateTime(start, new Date('2030-11-05T09:15:01Z')), /^time:/);
  assert.equal(consultationEnd(start).toISOString(), '2030-11-05T10:15:00.000Z');
  assert.equal(start.toISOString(), '2030-11-05T09:15:00.000Z');
});

test('returns the same UTC interval for equivalent time zones', async () => {
  for (const time of ['2030-11-05T12:15:00+03:00', '2030-11-05T09:15:00Z',
    '2030-11-05T04:15:00-05:00', '2030-11-04T23:15:00-10:00']) {
    const body = JSON.stringify({ ...booking, topic: 'testing', time });
    assert.deepEqual(await request({ body }, 201), {
      consultant: consultants.find((person) => person.topics.includes('testing')).name,
      start: '2030-11-05T09:15:00.000Z',
      end: '2030-11-05T10:15:00.000Z',
    });
  }
});

test('rejects early, late, weekend and past bookings with 422', async () => {
  for (const time of [
    '2030-11-05T09:00:00+03:00',
    '2030-11-05T06:59:59Z',
    '2030-11-05T18:00:00.001+03:00',
    '2030-11-05T18:30:00+03:00',
    '2030-11-09T12:00:00+03:00',
    '2030-11-10T09:00:00Z',
    '2020-11-05T12:00:00+03:00',
  ]) {
    const body = JSON.stringify({ ...booking, time });
    const { errors } = await request({ body }, 422);
    assert.match(errors[0], /^time:/);
  }
});

test('PUT creates a unique UTC event with both attendees and the organizer', async () => {
  const body = JSON.stringify({ ...booking, topic: 'testing' });
  await request({ body }, 201);
  const first = calls[0];
  assert.equal(first.method, 'PUT');
  assert.equal(first.headers.Authorization, 'Basic ' + Buffer.from('school@example.com:test-only').toString('base64'));
  assert.equal(first.headers['Content-Type'], 'text/calendar; charset=utf-8');
  assert.equal(first.headers['If-None-Match'], '*');
  const uid = first.url.match(/^\/calendar\/([\w-]+)\.ics$/)[1];
  const lines = first.body.split('\r\n');
  assert.ok(lines.includes('UID:' + uid));
  assert.ok(lines.some((line) => /^DTSTAMP:\d{8}T\d{6}Z$/.test(line)));
  assert.ok(lines.includes('DTSTART:20301105T090000Z'));
  assert.ok(lines.includes('DTEND:20301105T100000Z'));
  assert.ok(lines.includes('SUMMARY:Консультация: Мария Иванова'));
  assert.ok(lines.includes('ORGANIZER:mailto:school@example.com'));
  assert.ok(lines.includes('ATTENDEE;CN=Мария Иванова:mailto:maria@example.com'));
  assert.ok(lines.includes('ATTENDEE;CN=Ирина Ким:mailto:irina.kim@example.com'));
  assert.ok(first.body.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'));

  process.env.CALDAV_URL = process.env.CALDAV_URL.replace('/calendar/', '/other');
  process.env.CALDAV_USER = 'other@example.com';
  process.env.CALDAV_PASSWORD = 'changed';
  status = 204;
  await request({ body }, 201);
  assert.match(calls[1].url, /^\/other\//);
  assert.ok(!calls[1].url.includes(uid));
  assert.ok(calls[1].body.includes('ORGANIZER:mailto:other@example.com'));
  assert.equal(calls[1].headers.Authorization, 'Basic ' + Buffer.from('other@example.com:changed').toString('base64'));
});

test('a name cannot inject additional calendar participants', async () => {
  const name = 'Test, Name\r\nATTENDEE:mailto:other@example.com';
  await request({ body: JSON.stringify({ ...booking, name }) }, 201);
  assert.equal(calls[0].body.match(/^ATTENDEE/gm).length, 2);
});

test('invalid bookings do not contact CalDAV', async () => {
  await request({}, 400);
  await request({ body: JSON.stringify({ ...booking, topic: 'astrology' }) }, 422);
  assert.equal(calls.length, 0);
});

test('calendar errors and disconnects produce a generic 502 and a log', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const code of [401, 500, 0]) {
    status = code;
    const result = await request({ body: JSON.stringify(booking) }, 502);
    assert.doesNotMatch(JSON.stringify(result), /test-only|401|500|school@example/);
  }
  assert.equal(log.mock.calls.length, 3);
});
