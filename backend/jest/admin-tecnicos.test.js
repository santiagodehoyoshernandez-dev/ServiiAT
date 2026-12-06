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

describe('Lista de técnicos para el administrador', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('devuelve los técnicos registrados', async () => {
    respuestasPool.push({
      rows: [
        { id_usuario: 25, nombre_1: 'Laura', apellido_1: 'Pérez' },
        { id_usuario: 26, nombre_1: null, apellido_1: null }
      ]
    });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/tecnicos')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([
      { id_usuario: 25, nombre: 'Laura Pérez' },
      { id_usuario: 26, nombre: 'Técnico' }
    ]);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('devuelve 500 si falla la consulta de técnicos', async () => {
    respuestasPool.push(new Error('Fallo simulado de PostgreSQL'));

    jest.spyOn(console, 'error').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/tecnicos')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe(
      'No se pudo cargar la lista de técnicos.'
    );
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });
});