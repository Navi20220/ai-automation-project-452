import { parseBooking } from './src/booking.js';
import consultants from './consultants.json' with { type: 'json' };
import { selectConsultant } from './src/selectConsultant.js';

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

  const consultant = selectConsultant(consultants, booking.topic);
  if (!consultant) {
    return json(422, { errors: ['topic: нет консультанта по этой теме'] });
  }

  return json(200, { consultant: consultant.name });
};
