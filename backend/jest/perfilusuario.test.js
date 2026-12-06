import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';

const mockQuery = jest.fn();
const mockClientQuery = jest.fn();
const mockClientRelease = jest.fn();
const mockConnect = jest.fn();

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: mockQuery,
    connect: mockConnect,
  },
}));

const { obtenerPerfil, actualizarPerfil } = await import('../controllers/perfilusuario.js');

const crearRespuestaFalsa = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Pruebas de perfil - perfilusuario', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    mockQuery.mockReset();
    mockClientQuery.mockReset();
    mockClientRelease.mockReset();
    mockConnect.mockReset();
    mockConnect.mockResolvedValue({
      query: mockClientQuery,
      release: mockClientRelease,
    });
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  test('obtenerPerfil debe devolver 400 si no llega ID válido ni correo', async () => {
    const req = { params: {}, query: {}, body: {} };
    const res = crearRespuestaFalsa();

    await obtenerPerfil(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ error: 'No se pudo identificar al usuario actual.' });
    expect(mockQuery).not.toHaveBeenCalled();
  });

  test('obtenerPerfil debe devolver 404 si el usuario no existe en PostgreSQL', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    const req = { params: { id: '999' }, query: {}, body: {} };
    const res = crearRespuestaFalsa();

    await obtenerPerfil(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Usuario no encontrado.' });
  });

  test('obtenerPerfil debe devolver los datos combinados de las 4 tablas correctamente', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            id_usuario: 5,
            nombre_1: 'Laura',
            nombre_2: '',
            apellido_1: 'Méndez',
            apellido_2: 'Ríos',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ direccion_email: 'laura@correo.com' }] })
      .mockResolvedValueOnce({ rows: [{ numero: '3101112233' }] })
      .mockResolvedValueOnce({ rows: [{ direccion_completa: 'Calle 80 # 15-20' }] });

    const req = { params: { id: '5' }, query: {}, body: {} };
    const res = crearRespuestaFalsa();

    await obtenerPerfil(req, res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      perfil: {
        nombre_1: 'Laura',
        nombre_2: '',
        apellido_1: 'Méndez',
        apellido_2: 'Ríos',
        email: 'laura@correo.com',
        numero_tel: '3101112233',
        direccion: 'Calle 80 # 15-20',
      },
    });
  });

  test('actualizarPerfil debe devolver 400 si falta primer nombre, primer apellido o correo', async () => {
    const req = {
      params: { id: '5' },
      query: {},
      body: { nombre_1: 'Laura', apellido_1: '   ', email: 'laura@correo.com' },
    };
    const res = crearRespuestaFalsa();

    await actualizarPerfil(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Primer nombre, primer apellido y correo son obligatorios.',
    });
    expect(mockClientQuery).not.toHaveBeenCalled();
  });

  test('actualizarPerfil debe actualizar usuario/correo y crear teléfono/dirección si no existían', async () => {
    mockClientQuery.mockImplementation((sql) => {
      if (sql.includes('SELECT id_usuario FROM correo_electronico')) {
        return Promise.resolve({ rows: [{ id_usuario: 5 }] });
      }
      if (sql.includes('SELECT id_usuario FROM telefono')) {
        return Promise.resolve({ rows: [] });
      }
      if (sql.includes('SELECT usuario_id_usuario FROM direccion')) {
        return Promise.resolve({ rows: [] });
      }
      return Promise.resolve({ rows: [] });
    });

    const req = {
      params: { id: '5' },
      query: {},
      body: {
        nombre_1: '  Laura ',
        nombre_2: '',
        apellido_1: 'Méndez',
        apellido_2: '',
        email: 'nuevo@correo.com',
        numero_tel: '3209998877',
        direccion: 'Av Boyacá # 10-20',
      },
    };
    const res = crearRespuestaFalsa();

    await actualizarPerfil(req, res);

    expect(mockClientQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO telefono'),
      ['3209998877', 5]
    );
    expect(mockClientQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO direccion'),
      ['Av Boyacá # 10-20', 5]
    );
    expect(mockClientRelease).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith({
      mensaje: 'Perfil actualizado correctamente.',
      perfil: {
        nombre_1: 'Laura',
        nombre_2: '',
        apellido_1: 'Méndez',
        apellido_2: '',
        email: 'nuevo@correo.com',
        numero_tel: '3209998877',
        direccion: 'Av Boyacá # 10-20',
      },
    });
  });

  // ERR-04: Va a fallar en ROJO hasta que valides el formato del correo electrónico
  test('ERR-04: actualizarPerfil debe devolver 400 si el formato del correo es inválido', async () => {
    const req = {
      params: { id: '5' },
      query: {},
      body: {
        nombre_1: 'Laura',
        apellido_1: 'Méndez',
        email: 'correo-sin-arroba',
      },
    };
    const res = crearRespuestaFalsa();

    await actualizarPerfil(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Formato de correo electrónico inválido.',
    });
    expect(mockClientQuery).not.toHaveBeenCalled();
  });
});