/**
 * @jest-environment node
 */

import { getClientIp } from '@/utils/security/rateLimit';

describe('getClientIp', () => {
  test('usa el elemento correspondiente al número de proxies de confianza', () => {
    const request = { headers: new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' }) };

    expect(getClientIp(request)).toBe('3.3.3.3');
    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '2' })).toBe('2.2.2.2');
    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '99' })).toBe('1.1.1.1');
  });

  test('permite configurar una cabecera de IP', () => {
    const request = {
      headers: new Headers({
        'cf-connecting-ip': '4.4.4.4',
        'x-forwarded-for': '1.1.1.1'
      })
    };

    expect(getClientIp(request, { CLIENT_IP_HEADER: 'CF-Connecting-IP' })).toBe('4.4.4.4');
  });

  test('ignora nombres de cabecera inválidos', () => {
    const request = { headers: new Headers({ 'x-forwarded-for': '1.1.1.1' }) };

    expect(getClientIp(request, { CLIENT_IP_HEADER: 'x bad' })).toBe('1.1.1.1');
  });

  test('usa x-real-ip cuando no existe x-forwarded-for', () => {
    const request = { headers: new Headers({ 'x-real-ip': '5.5.5.5' }) };

    expect(getClientIp(request)).toBe('5.5.5.5');
  });

  test('devuelve unknown si no hay IP disponible', () => {
    expect(getClientIp({ headers: new Headers() })).toBe('unknown');
  });

  test('acepta objetos con headers.get', () => {
    expect(getClientIp({ headers: new Headers({ 'x-forwarded-for': '6.6.6.6' }) })).toBe('6.6.6.6');
  });

  test('no confía en el primer elemento ante una IP falsa', () => {
    const request = {
      headers: new Headers({
        'x-forwarded-for': '9.9.9.9, 8.8.8.8, 7.7.7.7'
      })
    };

    expect(getClientIp(request)).toBe('7.7.7.7');
  });
});
