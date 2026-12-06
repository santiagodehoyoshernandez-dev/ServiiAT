import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';

const mockQuery = jest.fn();

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: mockQuery,
  },
}));

const { obtenerModoPago, crearOrdenPaypal } = await import('../controllers/pagosController.js');

const crearRespuestaFalsa = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Pruebas de pagos - pagosController', () => {
  let consoleErrorSpy;
  const envOriginal = { ...process.env };

  beforeEach(() => {
    mockQuery.mockReset();
    process.env.PAYPAL_CLIENT_ID = 'test-client-id';
    process.env.PAYPAL_CLIENT_SECRET = 'test-client-secret';
    process.env.PAYPAL_COP_TO_USD = '0.00025';
    process.env.PAYPAL_MODE = 'sandbox';
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...envOriginal };
    consoleErrorSpy.mockRestore();
  });

  test('obtenerModoPago debe devolver modo deshabilitado si faltan variables de PayPal', () => {
    delete process.env.PAYPAL_CLIENT_ID;
    const req = {};
    const res = crearRespuestaFalsa();

    obtenerModoPago(req, res);

    expect(res.json).toHaveBeenCalledWith({ modo: 'deshabilitado' });
  });

  test('obtenerModoPago debe devolver configuración de PayPal cuando las variables son válidas', () => {
    const req = {};
    const res = crearRespuestaFalsa();

    obtenerModoPago(req, res);

    expect(res.json).toHaveBeenCalledWith({
      modo: 'paypal',
      clientId: 'test-client-id',
      moneda: 'USD',
      tasaCopUsd: 0.00025,
    });
  });

  test('crearOrdenPaypal debe devolver 400 si el ID de solicitud no es válido', async () => {
    const req = { params: { id: 'abc' }, auth: { id: 10 } };
    const res = crearRespuestaFalsa();

    await crearOrdenPaypal(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'La solicitud indicada no es válida.' });
    expect(mockQuery).not.toHaveBeenCalled();
  });

  // ERR-05: Va a fallar en ROJO hasta que valides req.auth?.id antes de consultar la BD
  test('ERR-05: crearOrdenPaypal debe devolver 401 si no llega usuario autenticado en req.auth', async () => {
    const req = { params: { id: '15' } }; // Sin req.auth
    const res = crearRespuestaFalsa();

    await crearOrdenPaypal(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: 'Usuario no autenticado.' });
    expect(mockQuery).not.toHaveBeenCalled();
  });
});