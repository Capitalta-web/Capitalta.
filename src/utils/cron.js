import { isValidSharedToken } from '@/utils/auth/apiGuards';

export const MX_TZ = 'America/Mexico_City';

function getZonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second)
  };
}

function getOffsetMinutes(date, timeZone) {
  const parts = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return (asUtc - date.getTime()) / 60000;
}

function zonedMidnightUtc(year, month, day, timeZone) {
  const target = Date.UTC(year, month - 1, day);
  let result = target;

  for (let iteration = 0; iteration < 2; iteration += 1) {
    const offset = getOffsetMinutes(new Date(result), timeZone);
    result = target - offset * 60000;
  }

  return new Date(result);
}

function addLocalDays(year, month, day, amount) {
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function isCronRequest(request, env = process.env) {
  const authorization = request?.headers?.get?.('authorization');
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return false;

  const provided = authorization.slice('Bearer '.length);
  return isValidSharedToken(provided, env?.CRON_SECRET);
}

export function getZonedDayRange(date = new Date(), timeZone = MX_TZ) {
  const parts = getZonedParts(date, timeZone);
  const start = zonedMidnightUtc(parts.year, parts.month, parts.day, timeZone);
  const next = addLocalDays(parts.year, parts.month, parts.day, 1);
  const end = new Date(zonedMidnightUtc(next.year, next.month, next.day, timeZone).getTime() - 1);
  const ymd = `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;

  return { start, end, ymd };
}

export function getZonedWeekRange(date = new Date(), timeZone = MX_TZ) {
  const { start: dayStart } = getZonedDayRange(date, timeZone);
  const parts = getZonedParts(dayStart, timeZone);
  const dayOfWeek = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = addLocalDays(parts.year, parts.month, parts.day, mondayOffset);
  const nextMonday = addLocalDays(monday.year, monday.month, monday.day, 7);
  const start = zonedMidnightUtc(monday.year, monday.month, monday.day, timeZone);
  const end = new Date(zonedMidnightUtc(nextMonday.year, nextMonday.month, nextMonday.day, timeZone).getTime() - 1);

  return { start, end };
}

export function formatZonedDate(date, timeZone = MX_TZ) {
  return new Intl.DateTimeFormat('es-MX', { timeZone, dateStyle: 'medium' }).format(date);
}
