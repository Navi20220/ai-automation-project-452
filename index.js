import process from 'node:process';
import console from 'node:console';
import { saveEvent } from './src/calendar.js';
import { parseBooking } from './src/booking.js';
import consultants from './consultants.json' with { type: 'json' };
import { selectConsultant } from './src/selectConsultant.js';
import { consultationEnd, validateTime } from './src/time.js';

const json = (statusCode, data, headers = {}) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(data),
});

export const handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { errors: ['method: используйте POST'] }, { Allow: 'POST' });
  }

  const { booking, errors } = parseBooking(event);
  if (errors.length) return json(400, { errors });

  const start = new Date(booking.time);
  const timeError = validateTime(start, new Date());
  if (timeError) return json(422, { errors: [timeError] });

  const consultant = selectConsultant(consultants, booking.topic);
  if (!consultant) {
    return json(422, { errors: ['topic: нет консультанта по этой теме'] });
  }

  const end = consultationEnd(start);
  const { CALDAV_URL: url, CALDAV_USER: user, CALDAV_PASSWORD: password } = process.env;
  try {
    await saveEvent({ booking, consultant, start, end }, { url, user, password });
  } catch (error) {
    const reason = error instanceof TypeError ? error.cause?.code || error.name : error.message;
    console.error('CalDAV:', reason);
    return json(502, { errors: ['Не удалось записать консультацию в календарь'] });
  }

  return json(201, {
    consultant: consultant.name,
    start: start.toISOString(),
    end: end.toISOString(),
  });
};
