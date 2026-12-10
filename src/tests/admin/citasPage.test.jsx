import { render, screen } from '@testing-library/react';

const citas = [
  {
    codigo_cita: 'CITA-001',
    fecha: '2026-12-01',
    hora: '10:00',
    sucursal_id: 'reforma',
    nombre_cliente: 'Cliente Falso',
    email: 'falso@example.com',
    telefono: '5500000000',
    status: 'programada',
    id: 'c1'
  }
];

// from('citas').select('*').order(...).order(...) -> promesa con { data, error }
let mockResultado = { data: [], error: null };
const mockFrom = jest.fn(() => ({
  select: jest.fn(() => ({
    order: jest.fn(() => ({
      order: jest.fn(() => Promise.resolve(mockResultado))
    }))
  }))
}));

jest.mock('@/utils/auth/serverAuth', () => ({
  requirePageRole: jest.fn().mockResolvedValue({ user: { id: 'u' }, role: 'admin' })
}));

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  redirect: jest.fn()
}));

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn(() => ({
    from: mockFrom
  }))
}));

import CitasAdminPage from '@/app/admin/citas/page';

describe('CitasAdminPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockResultado = { data: citas, error: null };
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  test('muestra las citas sin enlace a leads ni texto sobre ADMIN_CITAS_TOKEN', async () => {
    const ui = await CitasAdminPage();
    render(ui);

    expect(screen.getByRole('heading', { name: 'Citas presenciales' })).toBeInTheDocument();
    expect(screen.getByText('CITA-001')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /chats.*leads/i })).not.toBeInTheDocument();
    expect(document.querySelector('a[href*="/admin/leads"]')).not.toBeInTheDocument();
    expect(screen.queryByText(/ADMIN_CITAS_TOKEN/)).not.toBeInTheDocument();
  });

  test('si falla la consulta muestra un aviso genérico (sin 500 ni el mensaje de la base)', async () => {
    mockResultado = { data: null, error: { code: 'DB_ERROR', message: 'Detalle privado de la base' } };

    const ui = await CitasAdminPage();
    render(ui);

    expect(screen.getByRole('heading', { name: 'Citas presenciales' })).toBeInTheDocument();
    expect(screen.getByText(/No se pudieron cargar las citas/)).toBeInTheDocument();
    expect(screen.queryByText(/Detalle privado de la base/)).not.toBeInTheDocument();
  });
});
