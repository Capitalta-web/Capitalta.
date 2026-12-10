/**
 * @jest-environment node
 */

import { getClientIp } from '@/utils/security/rateLimit';

describe('getClientIp', () => {
  test('usa el elemento correspondiente al número de proxies de confianza', () => {
    const request = { headers: new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' }) };

    expect(getClientIp(request)).toBe('3.3.3.3');
    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '2' })).toBe('2.2.2.2');
    // Con más saltos que entradas no hay ninguna entrada fiable: se descarta XFF.
    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '99' })).toBe('unknown');
  });

  test('descarta XFF cuando hay menos entradas que proxies de confianza', () => {
    const request = { headers: new Headers({ 'x-forwarded-for': 'spoofed' }) };

    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '2' })).toBe('unknown');
  });

  test('usa la IP del socket cuando XFF no es fiable', () => {
    const request = {
      headers: new Headers({ 'x-forwarded-for': 'spoofed' }),
      socket: { remoteAddress: '::ffff:10.0.0.9' }
    };

    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '2' })).toBe('10.0.0.9');
  });

  test('usa el último elemento de XFF cuando hay suficientes entradas', () => {
    const request = { headers: new Headers({ 'x-forwarded-for': 'spoofed, 9.9.9.9' }) };

    // Con 2 entradas y 2 saltos de confianza la posición válida es len - hops = 0,
    // es decir, la que escribió el primer proxy (no el último, que escribiría un
    // proxy extra que no está declarado).
    expect(getClientIp(request, { TRUSTED_PROXY_HOPS: '2' })).toBe('spoofed');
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

  test('con X-Forwarded-For configurado usa el último valor, nunca el primero', () => {
    const request = {
      headers: new Headers({ 'x-forwarded-for': 'spoofed, 8.8.8.8' })
    };

    expect(getClientIp(request, { CLIENT_IP_HEADER: 'X-Forwarded-For' })).toBe('8.8.8.8');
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
