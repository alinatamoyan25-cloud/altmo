export const deliveryExceptions = [
  { date: "2026-12-28", label: "28 декабря 2026 года" },
  { date: "2027-01-11", label: "11 января 2027 года" },
] as const;

const moscowDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Moscow",
  calendar: "gregory",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const moscowDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Moscow",
  calendar: "gregory",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function getParts(formatter: Intl.DateTimeFormat, date: Date) {
  return Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
}

function getMoscowDateParts(date: Date) {
  const parts = getParts(moscowDateFormatter, date);
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

function getMoscowUtcOffsetMilliseconds(date: Date) {
  const parts = getParts(moscowDateTimeFormatter, date);
  const localDateAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return localDateAsUtc - date.getTime();
}

export function getMoscowDateKey(date: Date) {
  const { year, month, day } = getMoscowDateParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getUpcomingDeliveryExceptions(now: Date = new Date()) {
  const todayInMoscow = getMoscowDateKey(now);
  return deliveryExceptions.filter(({ date }) => date >= todayInMoscow);
}

export function getMillisecondsUntilNextMoscowMidnight(now: Date = new Date()) {
  const { year, month, day } = getMoscowDateParts(now);
  const nextUtcMidnight = Date.UTC(year, month - 1, day + 1);
  const moscowOffset = getMoscowUtcOffsetMilliseconds(new Date(nextUtcMidnight));
  const nextMoscowMidnight = nextUtcMidnight - moscowOffset;
  return Math.max(1, nextMoscowMidnight - now.getTime() + 5);
}

export function formatDeliveryExceptionText(
  exceptions: readonly (typeof deliveryExceptions)[number][],
) {
  if (exceptions.length === 0) return null;
  const dateList = exceptions.length === 1
    ? exceptions[0].label
    : `${exceptions.slice(0, -1).map(({ label }) => label).join(", ")} и ${exceptions.at(-1)?.label}`;
  const dateReference = exceptions.length === 1 ? "В эту дату" : "В указанные даты";
  return `${dateList} — доставка на следующий день. ${dateReference} доставка возможна по индивидуальной договорённости.`;
}
