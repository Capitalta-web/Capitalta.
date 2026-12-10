/**
 * @jest-environment node
 */

import { uploadDocumento, validateDocumentFile } from '@/utils/documentos/upload';

const userId = '11111111-1111-4111-8111-111111111111';

function crearSupabaseFalso() {
  const documento = {
    id: 'documento-1',
    cliente_id: userId,
    tipo: 'ine',
    url: null,
    status: 'pendiente'
  };

  const upload = jest.fn().mockResolvedValue({ data: {}, error: null });
  const select = jest.fn(() => ({
    single: jest.fn().mockResolvedValue({ data: documento, error: null })
  }));
  const upsert = jest.fn(() => ({
    select
  }));

  return {
    documento,
    storage: {
      from: jest.fn(() => ({
        upload
      }))
    },
    from: jest.fn(() => ({
      upsert
    })),
    upload,
    upsert
  };
}

describe('uploadDocumento', () => {
  test('normaliza el nombre, mantiene el prefijo del usuario y guarda la ruta', async () => {
    const supabase = crearSupabaseFalso();
    const file = {
      name: '../../x/INE.JPG',
      size: 1024,
      type: 'image/jpeg'
    };
    const now = 1735689600000;

    const resultado = await uploadDocumento({
      supabase,
      userId,
      tipo: 'ine',
      file,
      now
    });

    expect(resultado.path.startsWith(`${userId}/ine/`)).toBe(true);
    expect(resultado.path).not.toContain('..');
    expect(supabase.storage.from).toHaveBeenCalledWith('documentos');
    expect(supabase.upload).toHaveBeenCalledWith(resultado.path, file, {
      upsert: false,
      contentType: 'image/jpeg'
    });
    expect(supabase.upsert).toHaveBeenCalledWith(
      [
        {
          cliente_id: userId,
          tipo: 'ine',
          url: resultado.path,
          status: 'pendiente',
          uploaded_at: new Date(now).toISOString()
        }
      ],
      { onConflict: 'cliente_id,tipo' }
    );
  });

  test('oculta el error de Supabase cuando falla Storage', async () => {
    const supabase = crearSupabaseFalso();
    supabase.upload.mockResolvedValue({
      data: null,
      error: new Error('Detalle privado de Supabase')
    });
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      uploadDocumento({
        supabase,
        userId,
        tipo: 'ine',
        file: {
          name: 'ine.pdf',
          size: 1024,
          type: 'application/pdf'
        }
      })
    ).rejects.toThrow('No pudimos subir el documento. Intenta de nuevo.');

    try {
      await uploadDocumento({
        supabase,
        userId,
        tipo: 'ine',
        file: {
          name: 'ine.pdf',
          size: 1024,
          type: 'application/pdf'
        }
      });
    } catch (error) {
      expect(error.message).not.toContain('Detalle privado de Supabase');
    }

    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  test('rechaza archivos mayores a 5MB', () => {
    const validacion = validateDocumentFile({
      name: 'ine.pdf',
      size: 5 * 1024 * 1024 + 1,
      type: 'application/pdf'
    });

    expect(validacion).toEqual({
      valid: false,
      error: 'El archivo es muy grande (máx 5MB)'
    });
  });

  test('rechaza tipos de archivo no permitidos', () => {
    const validacion = validateDocumentFile({
      name: 'ine.txt',
      size: 1024,
      type: 'text/plain'
    });

    expect(validacion).toEqual({
      valid: false,
      error: 'Formato no válido. Solo PDF, JPG o PNG'
    });
  });
});
