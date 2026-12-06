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

describe('Solicitudes asignadas al técnico', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('devuelve los trabajos asignados al técnico', async () => {
    respuestasPool.push(
      {
        rows: [{
          id_orden_servicio: 501,
          id_solicitud: 42,
          precio_servicio: 125000,
          usuario_id_tecnico: 123,
          fecha_solicitud: '2026-12-01',
          descripcion: 'La nevera no enfría',
          direccion_servicio: 'Calle 10',
          id_estado_solicitud: 2,
          nombre_estado: 'En proceso',
          nombre_equipo: 'Nevera',
          marca_equipo: 'LG',
          nombre_1: 'Ana',
          apellido_1: 'Pérez',
          pagado: true
        }]
      },
      {
        rows: [{
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          descripcion: 'La nevera no enfría',
          direccion_servicio: 'Calle 10',
          id_estado_solicitud: 2,
          nombre_estado: 'En proceso',
          nombre_equipo: 'Nevera',
          marca_equipo: 'LG',
          nombre_1: 'Ana',
          apellido_1: 'Pérez'
        }]
      },
      {
        rows: [{ id_orden_servicio: 501 }]
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toHaveLength(1);
    expect(respuesta.body[0].id_solicitud).toBe(42);
    expect(respuesta.body[0].nombre_equipo).toBe('Nevera');
    expect(respuesta.body[0].precio_servicio).toBe(125000);
    expect(respuesta.body[0].pagado).toBe(true);
    expect(mockQuery).toHaveBeenCalled();
  });

  it('devuelve una lista vacía si el técnico no tiene trabajos', async () => {
    respuestasPool.push({ rows: [] });

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([]);
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('devuelve 500 si falla la consulta de trabajos', async () => {
    respuestasPool.push(new Error('Fallo simulado de PostgreSQL'));

    jest.spyOn(console, 'error').mockImplementation(() => {});

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${token}`);

    expect(respuesta.status).toBe(500);
    expect(respuesta.body.error).toBe('Error al obtener solicitudes');
    expect(respuesta.body.detalle).toBe('Fallo simulado de PostgreSQL');
    expect(mockQuery).toHaveBeenCalled();
  });
});