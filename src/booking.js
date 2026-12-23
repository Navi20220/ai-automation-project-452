import { Buffer } from 'node:buffer';

const emailPattern = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const timePattern = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

const validTime = (time) => {
  const match = timePattern.exec(time);
  if (!match || Number.isNaN(Date.parse(time))) return false;

  // Date.parse can roll February 30 into March. Check the original calendar day.
  const day = match[1];
  return new Date(day).toISOString().slice(0, 10) === day;
};

const clean = (value) => typeof value === 'string' ? value.trim() : '';

export const parseBooking = ({ body, isBase64Encoded }) => {
  let data = {};
  if (body != null && typeof body !== 'string') {
    return { errors: ['body: ожидается строка JSON'] };
  }

  const text = isBase64Encoded ? Buffer.from(body ?? '', 'base64').toString('utf8') : body;
  if (text?.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      return { errors: ['body: некорректный JSON'] };
    }
  }

  const name = clean(data?.name);
  const email = clean(data?.email);
  const topic = clean(data?.topic);
  const time = clean(data?.time);
  const errors = [];
  if (!name) errors.push('name: укажите имя');
  if (!emailPattern.test(email)) errors.push('email: укажите адрес почты');
  if (!topic) errors.push('topic: укажите тему');
  if (!validTime(time)) errors.push('time: укажите время в формате 2026-11-05T12:00:00+03:00');

  return { booking: { name, email, topic, time }, errors };
};
