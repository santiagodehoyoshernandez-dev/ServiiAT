import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.JWT_TOKEN = 'clave-solo-para-pruebas';

const respuestasPool = [];

const mockQuery = jest.fn((sql = '') => {
  if (/^\s*(BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)) {
    return Promise.resolve({ rows: [] });
  }
  return Promise.resolve(respuestasPool.shift() || { rows: [] });
});

const mockRelease = jest.fn();
const mockConnect = jest.fn().mockResolvedValue({
  query: mockQuery,
  release: mockRelease,
});

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: mockQuery,
    connect: mockConnect,
  },
}));

const { default: app } = await import('../server.js');

describe('Decisiones del administrador sobre solicitudes', () => {
  beforeEach(() => {
    respuestasPool.length = 0;
    mockQuery.mockClear();
    mockConnect.mockClear();
    mockRelease.mockClear();
  });

  it('aprueba la solicitud y la asigna a un técnico válido', async () => {
    respuestasPool.push(
      {
        rows: [
          {
            id_solicitud: 42,
            fecha_solicitud: '2026-12-01',
            hora_servicio: '10:00:00',
            id_estado_solicitud: 1,
            nombre_estado: 'Pendiente',
          },
        ],
      },
      { rows: [] },
      { rows: [{ id_usuario: 25, id_roles: 2 }] },
      { rows: [{ id_solicitud: 42, id_tecnico_asignado: 25 }] }
    );

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/42/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'aprobar', id_tecnico: 25 });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.solicitud.id_solicitud).toBe(42);
    expect(respuesta.body.solicitud.id_tecnico_asignado).toBe(25);
    expect(mockQuery).toHaveBeenCalled();
  });

  it('rechaza resolver una solicitud que ya no está pendiente', async () => {
    respuestasPool.push({
      rows: [
        {
          id_solicitud: 42,
          fecha_solicitud: '2026-12-01',
          hora_servicio: '10:00:00',
          id_estado_solicitud: 2,
          nombre_estado: 'En proceso',
        },
      ],
    });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/42/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'aprobar', id_tecnico: 25 });

    expect(respuesta.status).toBe(409);
    expect(respuesta.body.error).toBe(
      'Solo se pueden resolver solicitudes pendientes.'
    );
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('devuelve 404 cuando la solicitud no existe', async () => {
    respuestasPool.push({ rows: [] });

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/999/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'rechazar' });

    expect(respuesta.status).toBe(404);
    expect(respuesta.body.error).toBe('No se encontró la solicitud.');
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('rechaza una solicitud pendiente y la marca como Cancelado', async () => {
    respuestasPool.push(
      {
        rows: [
          {
            id_solicitud: 42,
            fecha_solicitud: '2026-12-01',
            hora_servicio: '10:00:00',
            id_estado_solicitud: 1,
            nombre_estado: 'Pendiente',
          },
        ],
      },
      { rows: [] },
      { rows: [{ id_estado: 4 }] },
      { rows: [{ id_solicitud: 42 }] }
    );

    const token = jwt.sign(
      { id: 10, rol: 'administrador' },
      process.env.JWT_TOKEN
    );

    const respuesta = await request(app)
      .put('/api/admin/solicitudes/42/decision')
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'rechazar' });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.solicitud.nombre_estado).toBe('Cancelado');
    expect(mockQuery).toHaveBeenCalled();
  });
});