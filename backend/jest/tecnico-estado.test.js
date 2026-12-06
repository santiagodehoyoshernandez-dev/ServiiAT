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

describe('Cambios de estado del técnico', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('acepta un trabajo pendiente que está asignado al técnico', async () => {
    respuestasPool.push(
      {
        rows: [
          {
            id_solicitud: 42,
            fecha_solicitud: '2026-12-01',
            hora_servicio: '10:00:00',
            id_estado_solicitud: 1,
            nombre_estado: 'Pendiente'
          }
        ]
      },
      {
        rows: [{ id_orden_servicio: 90, usuario_id_tecnico: 123 }]
      },
      {
        rows: [{ id_estado: 2 }]
      },
      {
        rows: []
      },
      {
        rows: [{ id_solicitud: 42, nombre_estado: 'En proceso' }]
      }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/estado')
      .set('Authorization', `Bearer ${token}`)
      .send({ nombre_estado: 'En proceso' });

    expect(respuesta.status).toBe(200);
    expect(
      respuesta.body.solicitud?.estado?.nombre_estado ||
      respuesta.body.solicitud?.nombre_estado
    ).toBe('En proceso');
    expect(mockQuery).toHaveBeenCalled();
  });

  it('rechaza cambiar el estado si el trabajo no está asignado', async () => {
    respuestasPool.push(
      {
        rows: [
          {
            id_solicitud: 42,
            fecha_solicitud: '2026-12-01',
            hora_servicio: '10:00:00',
            id_estado_solicitud: 1,
            nombre_estado: 'Pendiente'
          }
        ]
      },
      { rows: [] }
    );

    const token = jwt.sign(
      { id: 123, rol: 'tecnico' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/42/estado')
      .set('Authorization', `Bearer ${token}`)
      .send({ nombre_estado: 'En proceso' });

    expect(respuesta.status).toBe(403);
    expect(respuesta.body.error).toBe(
      'Esta solicitud aún no ha sido asignada por el administrador.'
    );
    expect(mockQuery).toHaveBeenCalled();
  });
});