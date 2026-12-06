import { describe, test, expect, jest, beforeEach } from '@jest/globals';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

// Dobles de acción para PostgreSQL (pool)
const mockQuery = jest.fn();
const mockClientQuery = jest.fn();
const mockRelease = jest.fn();
const mockConnect = jest.fn();

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: mockQuery,
    connect: mockConnect,
  },
}));

const { registro, login } = await import('../controllers/authController.js');

const crearRespuestaFalsa = () => {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json = jest.fn().mockReturnValue(res);
  return res;
};

describe('Pruebas de autenticación - authController (PostgreSQL)', () => {
  const SECRETO_PRUEBA = 'clave_secreta_de_pruebas';

  beforeEach(() => {
    mockQuery.mockReset();
    mockClientQuery.mockReset();
    mockRelease.mockReset();
    mockConnect.mockReset();
    mockConnect.mockResolvedValue({
      query: mockClientQuery,
      release: mockRelease,
    });
    process.env.JWT_TOKEN = SECRETO_PRUEBA;
  });

  // LOGIN

  test('login debe devolver 401 si el correo no está registrado', async () => {
    mockQuery.mockResolvedValue({ rows: [] });

    const req = { body: { email: 'noexiste@correo.com', password: '123' } };
    const res = crearRespuestaFalsa();

    await login(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ mensaje: 'Correo no registrado' });
  });

  test('login debe devolver 401 si la contraseña no coincide con el hash guardado', async () => {
    const hashGuardado = bcrypt.hashSync('ClaveCorrecta123', 4);

    mockQuery.mockResolvedValue({
      rows: [
        {
          id_usuario: 10,
          nombre_1: 'Carlos',
          id_roles: 1,
          clave: hashGuardado,
          direccion_email: 'carlos@correo.com',
        },
      ],
    });

    const req = { body: { email: 'carlos@correo.com', password: 'ClaveEquivocada' } };
    const res = crearRespuestaFalsa();

    await login(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ mensaje: 'Contraseña incorrecta' });
  });

  test('login exitoso debe mapear el rol, devolver datos y firmar un JWT válido', async () => {
    const hashGuardado = bcrypt.hashSync('ClaveCorrecta123', 4);

    mockQuery.mockResolvedValue({
      rows: [
        {
          id_usuario: 20,
          nombre_1: 'Ana',
          id_roles: 2,
          clave: hashGuardado,
          direccion_email: 'ana@correo.com',
        },
      ],
    });

    const req = { body: { email: 'ana@correo.com', password: '  ClaveCorrecta123  ' } };
    const res = crearRespuestaFalsa();

    await login(req, res);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        mensaje: 'Bienvenido',
        rol: 'tecnico',
        id: 20,
        nombre: 'Ana',
        email: 'ana@correo.com',
        token: expect.any(String),
      })
    );

    const respuestaEnviada = res.json.mock.calls[0][0];
    const tokenDecodificado = jwt.verify(respuestaEnviada.token, SECRETO_PRUEBA);
    expect(tokenDecodificado.id).toBe(20);
    expect(tokenDecodificado.rol).toBe('tecnico');
    expect(tokenDecodificado.id_roles).toBe(2);
  });

  test('login debe devolver 500 si ocurre una excepción inesperada', async () => {
    mockQuery.mockRejectedValue(new Error('Fallo de conexión'));

    const req = { body: { email: 'ana@correo.com', password: '123' } };
    const res = crearRespuestaFalsa();

    await login(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Fallo de conexión' });
  });

  // REGISTRO

  test('registro exitoso debe encriptar la clave, asignar rol cliente (1) y hacer COMMIT', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id_usuario: 55 }] }) // INSERT usuario
      .mockResolvedValueOnce({}) // INSERT correo_electronico
      .mockResolvedValueOnce({}) // INSERT telefono
      .mockResolvedValueOnce({}) // INSERT direccion
      .mockResolvedValueOnce({}); // COMMIT

    const req = {
      body: {
        nombre_1: 'Juan',
        nombre_2: 'David',
        apellido_1: 'Pérez',
        apellido_2: 'Gómez',
        tipo_documento: 'CC',
        documento: '10101010',
        clave: 'MiPassword2026',
        fecha_nacimiento: '2000-05-10',
        email: 'juan@correo.com',
        numero_tel: '3001234567',
        direccion_comp: 'Calle 10 # 20-30',
      },
    };
    const res = crearRespuestaFalsa();

    await registro(req, res);

    // Verificamos los valores enviados al INSERT INTO usuario (llamada índice 1)
    const paramsUsuario = mockClientQuery.mock.calls[1][1];
    const claveGuardada = paramsUsuario[6];
    const rolGuardado = paramsUsuario[8];

    expect(rolGuardado).toBe(1);
    expect(claveGuardada).not.toBe('MiPassword2026');
    expect(bcrypt.compareSync('MiPassword2026', claveGuardada)).toBe(true);

    expect(mockClientQuery).toHaveBeenCalledWith('BEGIN');
    expect(mockClientQuery).toHaveBeenCalledWith('COMMIT');
    expect(mockRelease).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ mensaje: 'Registro completo en PostgreSQL' });
  });

  test('registro debe hacer ROLLBACK y devolver 500 si falla al guardar en PostgreSQL', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockRejectedValueOnce(new Error('duplicate key value')) // Falla INSERT usuario
      .mockResolvedValueOnce({}); // ROLLBACK

    const req = {
      body: {
        nombre_1: 'Juan',
        documento: '10101010',
        clave: 'MiPassword2026',
        email: 'juan@correo.com',
      },
    };
    const res = crearRespuestaFalsa();

    await registro(req, res);

    expect(mockClientQuery).toHaveBeenCalledWith('ROLLBACK');
    expect(mockRelease).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Error al guardar en PostgreSQL',
      detalle: 'duplicate key value',
    });
  });

  // ERR-01: Esta prueba va a fallar en ROJO hasta que valides la clave en authController.js
  test('ERR-01: registro debe devolver 400 si falta la contraseña', async () => {
    const req = {
      body: {
        nombre_1: 'Juan',
        email: 'juan@correo.com',
      },
    };
    const res = crearRespuestaFalsa();

    await registro(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});
// ERR-02: Esta prueba va a fallar en ROJO hasta que valides email y password en login
  test('ERR-02: login debe devolver 400 si falta el correo o la contraseña', async () => {
    const req = { body: { email: 'ana@correo.com' } }; // sin password
    const res = crearRespuestaFalsa();

    await login(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });