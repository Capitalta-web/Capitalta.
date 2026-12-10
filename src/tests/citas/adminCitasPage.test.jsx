import { render, screen } from '@testing-library/react';

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn()
}));

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NOT_FOUND');
  })
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href, ...props }) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

jest.mock('@/components/ContainerWrapper', () => ({
  __esModule: true,
  default: ({ children }) => <div>{children}</div>
}));

import { createSupabaseServerClient } from '@/utils/supabaseClient';
import CitasAdminPage from '@/app/admin/citas/page';

const SOLICITUD_ID = '550e8400-e29b-41d4-a716-446655440000';

function crearMockSupabase({ data = [], error = null } = {}) {
  const resultado = Promise.resolve({ data, error });
  const order = jest.fn(() => resultado);
  const select = jest.fn(() => ({ order }));

  return {
    cliente: {
      from: jest.fn(() => ({ select }))
    },
    from: jest.fn(() => ({ select })),
    select,
    order
  };
}

describe('Página admin de citas', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    delete process.env.ADMIN_CITAS_TOKEN;
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  it('muestra las citas con los campos del esquema real', async () => {
    const supabase = crearMockSupabase({
      data: [
        {
          id: 'cita-1',
          solicitud_id: SOLICITUD_ID,
          analista_id: null,
          fecha_hora: '2026-12-10T09:00:00'
        }
      ]
    });
    createSupabaseServerClient.mockReturnValue(supabase);

    const resultado = await CitasAdminPage({ searchParams: {} });
    render(resultado);

    expect(supabase.from).toHaveBeenCalledWith('citas');
    expect(supabase.select).toHaveBeenCalledWith('id, solicitud_id, analista_id, fecha_hora');
    expect(supabase.order).toHaveBeenCalledWith('fecha_hora', {
      ascending: false
    });

    expect(screen.getByText('10 de diciembre de 2026')).toBeInTheDocument();
    expect(screen.getByText('09:00')).toBeInTheDocument();
    expect(screen.getByText(SOLICITUD_ID)).toBeInTheDocument();
    expect(screen.getByText('Sin asignar')).toBeInTheDocument();
  });

  it('muestra un aviso sin filtrar el mensaje de error de la base de datos', async () => {
    const mensajeSecreto = 'detalle privado de Supabase';
    const supabase = crearMockSupabase({
      data: null,
      error: {
        code: 'PGRST116',
        message: mensajeSecreto
      }
    });
    createSupabaseServerClient.mockReturnValue(supabase);

    const resultado = await CitasAdminPage({ searchParams: {} });
    render(resultado);

    expect(screen.getByText(/No se pudieron cargar las citas/)).toBeInTheDocument();
    expect(screen.queryByText(mensajeSecreto)).not.toBeInTheDocument();
    expect(screen.queryByText(mensajeSecreto)).not.toBeInTheDocument();
  });
});
