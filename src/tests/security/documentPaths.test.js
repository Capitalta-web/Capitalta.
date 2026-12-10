/**
 * @jest-environment node
 */

import { sanitizeFileName, buildDocumentPath, isPathOwnedBy } from '@/utils/documentos/paths';

describe('sanitizeFileName', () => {
  test('elimina rutas y preventivas de traversal', () => {
    const result = sanitizeFileName('../../etc/passwd');

    expect(result).not.toContain('/');
    expect(result).not.toContain('..');
  });

  test('normaliza el nombre y la extensión', () => {
    expect(sanitizeFileName('C:\\fakepath\\INE frente ñandú.JPG')).toBe('INE_frente_nandu.jpg');
  });

  test('evita nombres ocultos y vacíos', () => {
    expect(sanitizeFileName('.env').startsWith('.')).toBe(false);
    expect(sanitizeFileName('')).toBe('archivo');
  });

  test('recorta nombres largos', () => {
    expect(sanitizeFileName(`${'a'.repeat(200)}.pdf`).length).toBeLessThanOrEqual(89);
  });
});

describe('buildDocumentPath', () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  test('construye una ruta privada', () => {
    const path = buildDocumentPath(userId, 'ine', 'ine.pdf');

    expect(path.startsWith(`${userId}/ine/`)).toBe(true);
  });

  test('rechaza UUID y tipo inválidos', () => {
    expect(() => buildDocumentPath('no-uuid', 'ine', 'ine.pdf')).toThrow();
    expect(() => buildDocumentPath(userId, 'otro', 'ine.pdf')).toThrow();
  });
});

describe('isPathOwnedBy', () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  test('acepta una ruta válida del usuario', () => {
    expect(isPathOwnedBy(`${userId}/ine/file.pdf`, userId)).toBe(true);
  });

  test('rechaza traversal, barras dobles y barras invertidas', () => {
    expect(isPathOwnedBy(`${userId}/../other/file.pdf`, userId)).toBe(false);
    expect(isPathOwnedBy(`${userId}/ine//file.pdf`, userId)).toBe(false);
    expect(isPathOwnedBy(`${userId}\\ine\\file.pdf`, userId)).toBe(false);
  });

  test('rechaza otro UUID', () => {
    expect(isPathOwnedBy('22222222-2222-4222-8222-222222222222/ine/file.pdf', userId)).toBe(false);
  });
});
