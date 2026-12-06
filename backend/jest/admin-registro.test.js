import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.JWT_TOKEN = 'clave-solo-para-pruebas';

const respuestasPool = [];

const mockQuery = jest.fn((sql = '') => {
  if (/^\s*(BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)) {
    return Promise.resolve({ rows: [] });
  }
  const siguiente = respuestasPool.shift();
  if (siguiente instanceof Error) {
    return Promise.reject(siguiente);
  }
  return Promise.resolve(siguiente || { rows: [] });
});

const mockRelease = jest.fn();
const mockConnect = jest.fn().mockResolvedValue({
  query: mockQuery,
  release: mockRelease
});

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: mockQuery,
    connect: mockConnect
  }
}));

const { default: app } = await import('../server.js');

describe('Registro de personal por administrador', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('registra personal con un rol permitido', async () => {
    respuestasPool.push(
      { rows: [{ id_usuario: 55 }] },
      { rows: [] },
      { rows: [] },
      { rows: [] }
    );

    jest.spyOn(console, 'log').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .post('/api/admin/crear-usuario')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nombre_1: 'Laura',
        nombre_2: '',
        apellido_1: 'Gómez',
        apellido_2: '',
        tipo_documento: 'CC',
        documento: '123456789',
        fecha_nacimiento: '1995-03-10',
        email: 'laura@example.test',
        numero_tel: '3001234567',
        direccion_comp: 'Calle 1',
        rol: '2'
      });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.mensaje).toBe(
      'Usuario creado y credenciales generadas exitosamente.'
    );
    expect(mockQuery).toHaveBeenCalled();
  });

  it('devuelve 500 si PostgreSQL falla al crear el usuario', async () => {
    respuestasPool.push(new Error('Fallo simulado al crear el usuario'));

    jest.spyOn(console, 'error').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .post('/api/admin/crear-usuario')
      .set('Authorization', `Bearer ${token}`)
      .send({
        nombre_1: 'Laura',
        nombre_2: '',
        apellido_1: 'Gómez',
        apellido_2: '',
        tipo_documento: 'CC',
        documento: '123456789',
        fecha_nacimiento: '1995-03-10',
        email: 'laura@example.test',
        numero_tel: '3001234567',
        direccion_comp: 'Calle 1',
        rol: '2'
      });

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe('Error al registrar empleado');
    expect(respuesta.body.detalle).toBe(
      'Fallo simulado al crear el usuario'
    );
    expect(mockQuery).toHaveBeenCalled();
  });
});