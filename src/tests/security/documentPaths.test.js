/**
 * @jest-environment node
 */

import { sanitizeFileName, buildDocumentPath, isPathOwnedBy, isValidDocumentPath } from '@/utils/documentos/paths';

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

describe('isValidDocumentPath', () => {
  const clienteId = '11111111-1111-4111-8111-111111111111';
  const ts = Date.now();

  test('acepta una ruta con la forma exacta <clienteId>/<tipo>/<ts>-<nombre>', () => {
    expect(isValidDocumentPath(`${clienteId}/ine/${ts}-INE.jpg`, clienteId, 'ine')).toBe(true);
  });

  test('rechaza un tipo distinto al del documento', () => {
    expect(isValidDocumentPath(`${clienteId}/nominas/${ts}-n.pdf`, clienteId, 'ine')).toBe(false);
  });

  test('rechaza un segmento extra', () => {
    expect(isValidDocumentPath(`${clienteId}/ine/x/${ts}-a.pdf`, clienteId, 'ine')).toBe(false);
  });

  test('rechaza rutas sin timestamp', () => {
    expect(isValidDocumentPath(`${clienteId}/ine/INE.jpg`, clienteId, 'ine')).toBe(false);
  });

  test('rechaza rutas de otro cliente', () => {
    expect(isValidDocumentPath('22222222-2222-4222-8222-222222222222/ine/1765000000000-a.pdf', clienteId, 'ine')).toBe(false);
  });

  test('rechaza URLs completas', () => {
    expect(isValidDocumentPath(`https://example.com/${clienteId}/ine/${ts}-a.pdf`, clienteId, 'ine')).toBe(false);
  });

  test('rechaza traversal', () => {
    expect(isValidDocumentPath(`${clienteId}/ine/..`, clienteId, 'ine')).toBe(false);
    expect(isValidDocumentPath(`${clienteId}/ine/${ts}-..`, clienteId, 'ine')).toBe(false);
  });
});
