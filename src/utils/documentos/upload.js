import { buildDocumentPath } from '@/utils/documentos/paths';

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

export function validateDocumentFile(file) {
  if (!file || file.size > MAX_DOCUMENT_BYTES) {
    return {
      valid: false,
      error: 'El archivo es muy grande (máx 5MB)'
    };
  }

  if (!DOCUMENT_MIME_TYPES.includes(file.type)) {
    return {
      valid: false,
      error: 'Formato no válido. Solo PDF, JPG o PNG'
    };
  }

  return {
    valid: true,
    error: null
  };
}

export async function uploadDocumento({ supabase, userId, tipo, file, now = Date.now() }) {
  const validation = validateDocumentFile(file);

  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const path = buildDocumentPath(userId, tipo, file.name, now);

  try {
    const { error: uploadError } = await supabase.storage.from('documentos').upload(path, file, {
      upsert: false,
      contentType: file.type
    });

    if (uploadError) {
      throw uploadError;
    }

    const { data, error: databaseError } = await supabase
      .from('documentos')
      .upsert(
        [
          {
            cliente_id: userId,
            tipo,
            url: path,
            status: 'pendiente',
            uploaded_at: new Date(now).toISOString()
          }
        ],
        { onConflict: 'cliente_id,tipo' }
      )
      .select()
      .single();

    if (databaseError) {
      throw databaseError;
    }

    return {
      documento: data,
      path
    };
  } catch (error) {
    console.error(error);
    throw new Error('No pudimos subir el documento. Intenta de nuevo.');
  }
}
