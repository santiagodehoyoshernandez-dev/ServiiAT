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

describe('Solicitudes para el administrador', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('devuelve las solicitudes registradas', async () => {
    respuestasPool.push(
      {
        rows: [{
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '09:00:00',
          descripcion: 'La nevera no enfría',
          direccion_servicio: 'Calle 10',
          id_estado_solicitud: 1,
          nombre_estado: 'Pendiente',
          nombre_equipo: 'Nevera',
          marca_equipo: 'LG',
          nombre_1: 'Ana',
          apellido_1: 'Pérez',
          direccion_email: 'ana@example.test',
          email: 'ana@example.test',
          id_tecnico_asignado: null
        }]
      },
      { rows: [] }
    );

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(1);
    expect(respuesta.body[0].id_solicitud).toBe(42);
    expect(respuesta.body[0].nombre_estado).toBe('Pendiente');
    expect(respuesta.body[0].email).toBe('ana@example.test');
    expect(respuesta.body[0].id_tecnico_asignado).toBeNull();
    expect(mockQuery).toHaveBeenCalled();
  });

  it('devuelve 500 si falla la consulta de solicitudes', async () => {
    respuestasPool.push(new Error('Fallo simulado de PostgreSQL'));

    jest.spyOn(console, 'error').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/admin/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe('Error al obtener solicitudes');
    expect(respuesta.body.detalle).toBe('Fallo simulado de PostgreSQL');
    expect(mockQuery).toHaveBeenCalled();
  });
});