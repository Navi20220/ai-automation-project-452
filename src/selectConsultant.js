export const selectConsultant = (consultants, topic, random = Math.random) => {
  const matches = consultants.filter(({ topics }) => topics.includes(topic));
  if (matches.length === 0) return null;

  return matches[Math.floor(random() * matches.length)];
};
