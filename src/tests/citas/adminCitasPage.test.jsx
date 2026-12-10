import { render, screen } from '@testing-library/react';

import CitasAdminPage from '@/app/admin/citas/page';
import { createSupabaseServerClient } from '@/utils/supabaseClient';
import { requirePageRole } from '@/utils/auth/serverAuth';

jest.mock('@/utils/auth/serverAuth', () => ({
  getServerAuth: jest.fn(),
  requirePageRole: jest.fn()
}));

jest.mock('@/utils/supabaseClient', () => ({
  createSupabaseServerClient: jest.fn()
}));

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  })
}));

let mockConsulta;

function crearCliente() {
  return {
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        order: jest.fn(() => Promise.resolve({ data: mockConsulta.citas, error: mockConsulta.error }))
      }))
    }))
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.ADMIN_CITAS_TOKEN;

  mockConsulta = {
    citas: [
      {
        id: '4b8e5d2c-7a19-4f63-b2d8-1e9c7a5f3b20',
        solicitud_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
        analista_id: null,
        fecha_hora: '2026-12-10T09:00:00'
      }
    ],
    error: null
  };

  requirePageRole.mockResolvedValue({
    user: { id: '550e8400-e29b-41d4-a716-446655440000' },
    role: 'admin'
  });

  createSupabaseServerClient.mockReturnValue(crearCliente());
});

describe('Página de citas de administración', () => {
  test('exige el rol admin', async () => {
    await CitasAdminPage();

    expect(requirePageRole).toHaveBeenCalledTimes(1);
    expect(requirePageRole).toHaveBeenCalledWith(['admin']);
  });

  test('rechaza una solicitud sin sesión y no consulta las citas', async () => {
    requirePageRole.mockRejectedValue(new Error('NEXT_REDIRECT'));

    await expect(CitasAdminPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
  });

  test('no contiene enlaces a /admin/leads ni texto ADMIN_CITAS_TOKEN', async () => {
    const { container } = render(await CitasAdminPage());

    expect(container.querySelector('a[href="/admin/leads"]')).toBeNull();
    expect(container.textContent).not.toContain('ADMIN_CITAS_TOKEN');
  });

  test('ignora searchParams.token aunque ADMIN_CITAS_TOKEN esté definido', async () => {
    process.env.ADMIN_CITAS_TOKEN = 'token-secreto';

    const { container } = render(await CitasAdminPage());

    expect(container.textContent).toContain('Citas presenciales');
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(container.textContent).not.toContain('token-secreto');
    expect(container.textContent).not.toContain('ADMIN_CITAS_TOKEN');
  });

  test('muestra la fecha en español, la hora y Sin asignar', async () => {
    render(await CitasAdminPage());

    expect(screen.getByText('10 de diciembre de 2026')).toBeInTheDocument();
    expect(screen.getByText('09:00')).toBeInTheDocument();
    expect(screen.getByText('Sin asignar')).toBeInTheDocument();
  });

  test('muestra un error controlado si falla la consulta y oculta el mensaje de la base', async () => {
    mockConsulta.error = {
      code: 'XX000',
      message: 'Mensaje secreto de la base de datos'
    };

    const espiaConsola = jest.spyOn(console, 'error').mockImplementation(() => {});

    const { container } = render(await CitasAdminPage());

    expect(screen.getByText('No se pudieron cargar las citas. Intenta de nuevo más tarde.')).toBeInTheDocument();
    expect(container.textContent).not.toContain('Mensaje secreto de la base de datos');
    expect(espiaConsola).toHaveBeenCalledWith('[admin/citas]', { code: 'XX000', message: 'Mensaje secreto de la base de datos' });

    espiaConsola.mockRestore();
  });

  test('consulta las citas con la selección y orden requeridos', async () => {
    await CitasAdminPage();

    const cliente = createSupabaseServerClient.mock.results[0].value;
    const tabla = cliente.from.mock.results[0].value;
    const seleccion = tabla.select.mock.results[0].value;

    expect(createSupabaseServerClient).toHaveBeenCalledWith({ admin: true });
    expect(cliente.from).toHaveBeenCalledWith('citas');
    expect(tabla.select).toHaveBeenCalledWith('id, solicitud_id, analista_id, fecha_hora');
    expect(seleccion.order).toHaveBeenCalledWith('fecha_hora', { ascending: false });
  });
});
