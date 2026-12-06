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

describe('Guardar precio del técnico', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('guarda un precio válido para una solicitud en proceso', async () => {
    respuestasPool.push(
      {
        rows: [
          {
            id_solicitud: 42,
            fecha_solicitud: '2026-12-01',
            hora_servicio: '10:00:00',
            id_estado_solicitud: 2,
            nombre_estado: 'En proceso'
          }
        ]
      },
      { rows: [] },
      {
        rows: [{ id_orden_servicio: 90, precio_servicio: 125000 }]
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/precio')
      .set('Authorization', `Bearer ${token}`)
      .send({ precio_servicio: 125000 });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.precio_servicio).toBe(125000);
    expect(mockQuery).toHaveBeenCalled();
  });

  it('rechaza cotizar una solicitud pendiente', async () => {
    respuestasPool.push({
      rows: [
        {
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '10:00:00',
          id_estado_solicitud: 1,
          nombre_estado: 'Pendiente'
        }
      ]
    });

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/precio')
      .set('Authorization', `Bearer ${token}`)
      .send({ precio_servicio: 125000 });

    expect(respuesta.status).toBe(409);
    expect(respuesta.body.error).toBe(
      'El técnico solo puede cotizar un servicio en proceso o finalizado.'
    );
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('rechaza cotizar un trabajo asignado a otro técnico', async () => {
    respuestasPool.push(
      {
        rows: [
          {
            id_solicitud: 42,
            fecha_solicitud: '2026-12-01',
            hora_servicio: '10:00:00',
            id_estado_solicitud: 2,
            nombre_estado: 'En proceso'
          }
        ]
      },
      {
        rows: [
          {
            id_orden_servicio: 90,
            precio_servicio: 0,
            usuario_id_tecnico: 999
          }
        ]
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/precio')
      .set('Authorization', `Bearer ${token}`)
      .send({ precio_servicio: 125000 });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error).toBe(
      'Este trabajo está asignado a otro técnico.'
    );
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });
});