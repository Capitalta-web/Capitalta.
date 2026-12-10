process.env.TZ = 'UTC';

import { combinarFechaHora, esUuid, formatoFechaCita, instanteCita, separarFechaHora } from '@/utils/citasEsquema';

describe('citasEsquema', () => {
  describe('combinarFechaHora', () => {
    it('combina una fecha y una hora válidas', () => {
      expect(combinarFechaHora('2026-12-10', '09:00')).toEqual({
        ok: true,
        fechaHora: '2026-12-10T09:00:00'
      });
    });

    it('rechaza una fecha que no existe en el calendario', () => {
      expect(combinarFechaHora('2026-02-30', '09:00')).toEqual({
        ok: false,
        error: 'La fecha y hora deben tener el formato YYYY-MM-DD y HH:MM (24 h) y ser válidas.'
      });
    });

    it('rechaza una hora mayor que 23', () => {
      expect(combinarFechaHora('2026-12-10', '25:00')).toEqual({
        ok: false,
        error: 'La fecha y hora deben tener el formato YYYY-MM-DD y HH:MM (24 h) y ser válidas.'
      });
    });

    it('conserva una fecha_hora combinada sin zona horaria', () => {
      expect(combinarFechaHora('2026-12-10T09:00:00')).toEqual({
        ok: true,
        fechaHora: '2026-12-10T09:00:00'
      });
    });

    it('convierte una fecha_hora con Z a la zona de Ciudad de México', () => {
      expect(combinarFechaHora('2026-12-10T15:00:00Z')).toEqual({
        ok: true,
        fechaHora: '2026-12-10T09:00:00'
      });
    });
  });

  describe('separarFechaHora', () => {
    it('separa una fecha_hora sin zona horaria', () => {
      expect(separarFechaHora('2026-12-10 09:30:45')).toEqual({
        fecha: '2026-12-10',
        hora: '09:30'
      });
    });

    it('normaliza una fecha_hora con offset +00 a Ciudad de México', () => {
      expect(separarFechaHora('2026-12-10T15:00:00+00')).toEqual({
        fecha: '2026-12-10',
        hora: '09:00'
      });
    });

    it('normaliza una fecha_hora con Z a Ciudad de México', () => {
      expect(separarFechaHora('2026-12-10T15:00:00Z')).toEqual({
        fecha: '2026-12-10',
        hora: '09:00'
      });
    });

    it('acepta fracciones de segundo', () => {
      expect(separarFechaHora('2026-12-10T09:00:00.123456')).toEqual({
        fecha: '2026-12-10',
        hora: '09:00'
      });
    });
  });

  describe('instanteCita', () => {
    it('interpreta una fecha_hora local de Ciudad de México como UTC', () => {
      const instante = instanteCita('2026-12-10T09:00:00');

      expect(instante).toBeInstanceOf(Date);
      expect(instante.toISOString()).toBe('2026-12-10T15:00:00.000Z');
    });
  });

  describe('formatoFechaCita', () => {
    it('formatea la fecha en español sin aplicar un desfase horario', () => {
      expect(formatoFechaCita('2026-12-01')).toContain('1 de diciembre de 2026');
    });
  });

  describe('esUuid', () => {
    it('acepta un UUID válido', () => {
      expect(esUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    });

    it.each(['018f7f2e-4d1e-7c3a-8b5d-9e2f1a6c4d70', '1ec9414c-232a-6b00-b3c8-9f6bdeced846', '550e8400-e29b-11d4-a716-446655440000'])(
      'acepta las versiones 1 a 8: %s',
      (valor) => {
        expect(esUuid(valor)).toBe(true);
      }
    );

    it('rechaza la versión 0 y la 9', () => {
      expect(esUuid('550e8400-e29b-01d4-a716-446655440000')).toBe(false);
      expect(esUuid('550e8400-e29b-91d4-a716-446655440000')).toBe(false);
    });

    it.each([null, undefined, 123, '', '550e8400-e29b-41d4-a716', '550e8400e29b41d4a716446655440000', 'not-a-uuid'])(
      'rechaza el valor inválido %p',
      (valor) => {
        expect(esUuid(valor)).toBe(false);
      }
    );
  });
});
