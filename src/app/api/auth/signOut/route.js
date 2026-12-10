import { createSupabaseServerClient } from '@/utils/supabaseClient';

export async function POST(request) {
  try {
    const supabase = createSupabaseServerClient();

    if (!supabase) {
      return new Response(
        JSON.stringify({ error: 'Supabase not initialized' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      throw error;
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Signed out successfully' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.error('Sign out error:', err);
    return new Response(
      JSON.stringify({
        error: 'No se pudo cerrar la sesión. Intenta de nuevo.'
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
