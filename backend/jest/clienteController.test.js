import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';

const mockQuery = jest.fn();

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: mockQuery,
  },
}));

const { obtenerHistorialCliente } = await import('../controllers/clienteController.js');

const crearRespuestaFalsa = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Pruebas de cliente - clienteController', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    mockQuery.mockReset();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('obtenerHistorialCliente debe devolver [] si el cliente no tiene solicitudes', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const req = { params: { id: '12' } };
    const res = crearRespuestaFalsa();

    await obtenerHistorialCliente(req, res);

    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith([]);
  });

  test('obtenerHistorialCliente debe formatear precios y marcar servicios pagados y pendientes', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id_solicitud: 101,
          fecha_solicitud: '2026-11-20',
          descripcion: 'Cambio de motor',
          direccion_servicio: 'Calle 10',
          nombre_estado: 'Finalizado',
          nombre_equipo: 'Lavadora',
          marca_equipo: 'Samsung',
          precio_servicio: '120000',
          id_ticket: 500,
        },
        {
          id_solicitud: 102,
          fecha_solicitud: '2026-11-21',
          descripcion: 'Revisión general',
          direccion_servicio: 'Calle 20',
          nombre_estado: null,
          nombre_equipo: null,
          marca_equipo: null,
          precio_servicio: null,
          id_ticket: null,
        },
      ],
    });

    const req = { params: { id: '12' } };
    const res = crearRespuestaFalsa();

    await obtenerHistorialCliente(req, res);

    expect(res.json).toHaveBeenCalledWith([
      {
        id_solicitud: 101,
        fecha_solicitud: '2026-11-20',
        descripcion: 'Cambio de motor',
        direccion_servicio: 'Calle 10',
        nombre_estado: 'Finalizado',
        nombre_equipo: 'Lavadora',
        marca_equipo: 'Samsung',
        precio_servicio: 120000,
        pagado: true,
      },
      {
        id_solicitud: 102,
        fecha_solicitud: '2026-11-21',
        descripcion: 'Revisión general',
        direccion_servicio: 'Calle 20',
        nombre_estado: 'Pendiente',
        nombre_equipo: 'Equipo no especificado',
        marca_equipo: 'No especificada',
        precio_servicio: null,
        pagado: false,
      },
    ]);
  });

  test('obtenerHistorialCliente debe devolver 500 si PostgreSQL falla', async () => {
    mockQuery.mockRejectedValueOnce(new Error('DB caída'));

    const req = { params: { id: '12' } };
    const res = crearRespuestaFalsa();

    await obtenerHistorialCliente(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Error al cargar historial',
      detalle: 'DB caída',
    });
  });

  // ERR-04: Va a fallar en ROJO hasta que valides que req.params.id sea un número válido
  test('ERR-04: obtenerHistorialCliente debe devolver 400 si el ID del cliente no es numérico', async () => {
    const req = { params: { id: 'abc' } };
    const res = crearRespuestaFalsa();

    await obtenerHistorialCliente(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});