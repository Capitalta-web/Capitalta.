export const DOCUMENT_TIPOS = ['ine', 'comprobante_domicilio', 'nominas', 'rfc'];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function sanitizeFileName(name) {
  let value = typeof name === 'string' ? name : '';
  value = value.split(/[\\/]/).pop() || '';
  value = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  value = value
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/\.{2,}/g, '.');
  value = value.replace(/^[._]+/, '');

  const dotIndex = value.lastIndexOf('.');
  let base = value;
  let extension = '';

  if (dotIndex > 0) {
    const candidate = value.slice(dotIndex + 1);
    if (/^[a-z0-9]{1,8}$/i.test(candidate)) {
      base = value.slice(0, dotIndex);
      extension = candidate.toLowerCase();
    }
  }

  base = base.slice(0, 80).replace(/^[._]+/, '');
  if (!base) return extension ? `archivo.${extension}` : 'archivo';

  return extension ? `${base}.${extension}` : base;
}

export function buildDocumentPath(userId, tipo, fileName, now = Date.now()) {
  if (!isUuid(userId)) throw new Error('userId inválido');
  if (!DOCUMENT_TIPOS.includes(tipo)) throw new Error('tipo inválido');

  return `${userId}/${tipo}/${now}-${sanitizeFileName(fileName)}`;
}

export function isPathOwnedBy(path, userId) {
  if (typeof path !== 'string' || !isUuid(userId)) return false;
  if (!path.startsWith(`${userId}/`)) return false;
  if (path.includes('..') || path.includes('\\') || path.includes('//')) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  if (path.length > 300) return false;

  return true;
}
