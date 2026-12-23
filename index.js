import { parseBooking } from './src/booking.js';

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
  return errors.length ? json(400, { errors }) : json(200, booking);
};
