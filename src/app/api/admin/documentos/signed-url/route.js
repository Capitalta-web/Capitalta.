import { NextResponse } from 'next/server';

import { requireApiUser } from '@/utils/auth/apiGuards';
import { DOCUMENT_TIPOS, isPathOwnedBy, isUuid, isValidDocumentPath } from '@/utils/documentos/paths';
import { serverErrorResponse } from '@/utils/http/serverError';
import { createSupabaseServerClient } from '@/utils/supabaseClient';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireApiUser({ roles: ['admin'] });

  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const clienteId = searchParams.get('cliente_id');
  const tipo = searchParams.get('tipo') || 'ine';

  if (!isUuid(clienteId) || !DOCUMENT_TIPOS.includes(tipo)) {
    return NextResponse.json({ error: 'Parámetros inválidos' }, { status: 400 });
  }

  const admin = createSupabaseServerClient({ admin: true });

  if (!admin) {
    return NextResponse.json({ error: 'Servicio no disponible' }, { status: 503 });
  }

  try {
    const { data: doc, error } = await admin
      .from('documentos')
      .select('id, tipo, url, status, uploaded_at')
      .eq('cliente_id', clienteId)
      .eq('tipo', tipo)
      .order('uploaded_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return serverErrorResponse('api/admin/documentos/signed-url', error);
    }

    if (!doc) {
      return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 });
    }

    // Validación estricta: la ruta debe tener la forma <clienteId>/<tipo>/<ts>-<nombre>.
    if (!isPathOwnedBy(doc.url, clienteId) || !isValidDocumentPath(doc.url, clienteId, doc.tipo)) {
      return NextResponse.json({ error: 'El documento tiene una ruta no válida' }, { status: 409 });
    }

    const { data, error: signedUrlError } = await admin.storage.from('documentos').createSignedUrl(doc.url, 60);

    if (signedUrlError) {
      return serverErrorResponse('api/admin/documentos/signed-url', signedUrlError);
    }

    return NextResponse.json(
      {
        url: data.signedUrl,
        expiresIn: 60,
        documento: {
          id: doc.id,
          tipo: doc.tipo,
          status: doc.status,
          uploaded_at: doc.uploaded_at
        }
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return serverErrorResponse('api/admin/documentos/signed-url', error);
  }
}
