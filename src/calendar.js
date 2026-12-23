import { URL } from 'node:url';
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';

const utc = (date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

const escapeText = (text) => text
  .replace(/[\\;,]/g, '\\$&')
  .replace(/\r\n|\r|\n/g, '\\n');

const attendee = ({ name, email }) => {
  const cn = name.replaceAll('^', '^^').replaceAll('"', "^'").replace(/\r\n|\r|\n/g, '^n');
  return `ATTENDEE;CN=${/[,;:]/.test(cn) ? '"' + cn + '"' : cn}:mailto:${email}`;
};

export const buildEvent = ({ booking, consultant, start, end }, organizer, uid, created) => {
  const description = `Тема: ${booking.topic}. Консультант: ${consultant.name}. Почта клиента: ${booking.email}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Hexlet//Booking//RU',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${utc(created)}`,
    `DTSTART:${utc(start)}`,
    `DTEND:${utc(end)}`,
    `SUMMARY:Консультация: ${escapeText(booking.name)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `ORGANIZER:mailto:${organizer}`,
    attendee(consultant),
    attendee(booking),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
};

export const saveEvent = async (appointment, { url, user, password }) => {
  if (!url || !user || !password) throw new Error('Missing CalDAV configuration');

  const uid = randomUUID();
  const target = new URL(url);
  target.pathname = target.pathname.replace(/\/?$/, '/') + uid + '.ics';
  const auth = Buffer.from(`${user}:${password}`).toString('base64');
  const response = await fetch(target, {
    method: 'PUT',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'text/calendar; charset=utf-8',
      'If-None-Match': '*',
    },
    body: buildEvent(appointment, user, uid, new Date()),
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  });
  await response.body?.cancel();
  if (!response.ok) throw new Error(`CalDAV HTTP ${response.status}`);
};
