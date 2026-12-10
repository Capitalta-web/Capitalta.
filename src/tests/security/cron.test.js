/**
 * @jest-environment node
 */

import { isCronRequest, getZonedDayRange, getZonedWeekRange, formatZonedDate } from '@/utils/cron';

describe('isCronRequest', () => {
  const secret = 'a'.repeat(32);

  test('acepta el token correcto', () => {
    const request = { headers: new Headers({ authorization: `Bearer ${secret}` }) };

    expect(isCronRequest(request, { CRON_SECRET: secret })).toBe(true);
  });

  test('rechaza un token incorrecto', () => {
    const request = { headers: new Headers({ authorization: `Bearer ${'b'.repeat(32)}` }) };

    expect(isCronRequest(request, { CRON_SECRET: secret })).toBe(false);
  });

  test('rechaza ausencia de cabecera y prefijo inválido', () => {
    expect(isCronRequest({ headers: new Headers() }, { CRON_SECRET: secret })).toBe(false);
    expect(isCronRequest({ headers: new Headers({ authorization: secret }) }, { CRON_SECRET: secret })).toBe(false);
  });

  test('rechaza secretos cortos o ausentes', () => {
    const request = { headers: new Headers({ authorization: `Bearer ${secret}` }) };

    expect(isCronRequest(request, { CRON_SECRET: 'corta' })).toBe(false);
    expect(isCronRequest(request, {})).toBe(false);
  });
});

describe('rangos de zona horaria', () => {
  test('calcula el día local', () => {
    const range = getZonedDayRange(new Date('2026-12-10T05:30:00Z'));

    expect(range.ymd).toBe('2026-12-09');
    expect(range.start.toISOString()).toBe('2026-12-09T06:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-10T05:59:59.999Z');
  });

  test('calcula el cambio de día local', () => {
    const range = getZonedDayRange(new Date('2026-12-10T06:30:00Z'));

    expect(range.ymd).toBe('2026-12-10');
  });

  test('calcula la semana local de lunes a domingo', () => {
    const range = getZonedWeekRange(new Date('2026-12-10T05:30:00Z'));

    expect(range.start.toISOString()).toBe('2026-12-07T06:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-14T05:59:59.999Z');
  });

  test('formatea una fecha', () => {
    expect(formatZonedDate(new Date('2026-12-10T05:30:00Z'))).toContain('2026');
  });
});
