const HOUR_MS = 60 * 60 * 1000;
const MOSCOW_OFFSET_MS = 3 * HOUR_MS;

export const consultationEnd = (start) => new Date(start.getTime() + HOUR_MS);

export const validateTime = (start, now) => {
  if (start < now) return 'time: нельзя записаться на прошедшее время';

  const moscow = new Date(start.getTime() + MOSCOW_OFFSET_MS);
  const day = moscow.getUTCDay();
  if (day === 0 || day === 6) return 'time: консультации проходят только по будням';

  const midnight = new Date(moscow);
  midnight.setUTCHours(0, 0, 0, 0);
  const elapsed = moscow - midnight;
  if (elapsed < 10 * HOUR_MS || elapsed + HOUR_MS > 19 * HOUR_MS) {
    return 'time: выберите начало с 10:00 до 18:00 по Москве';
  }

  return null;
};
