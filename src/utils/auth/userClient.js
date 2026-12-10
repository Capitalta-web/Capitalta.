import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';

/**
 * Cliente de Supabase con la SESIÓN del usuario (cookies) y la anon key: todas las consultas
 * pasan por RLS como ese usuario. Devuelve null si falta la configuración.
 * (Archivo propio del PR #7; no existe en el #5.)
 */
export async function createUserSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // En route handlers de solo lectura no siempre se pueden escribir cookies; el proxy refresca la sesión.
        }
      }
    }
  });
}
