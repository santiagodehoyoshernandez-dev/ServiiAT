import { describe, expect, it, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

// Valores de prueba: estas pruebas no se conectan a PostgreSQL.
process.env.JWT_TOKEN = 'clave-solo-para-pruebas';

jest.unstable_mockModule('../config/supabase.js', () => ({
  pool: {
    query: jest.fn(),
    connect: jest.fn()
  }
}));

const { default: app } = await import('../server.js');

const crearToken = (rol) =>
  jwt.sign({ id: 123, rol }, process.env.JWT_TOKEN);

describe('Rutas de administrador', () => {
  it('rechaza solicitudes sin token', async () => {
    const respuesta = await request(app).get('/api/admin/tecnicos');
    expect(respuesta.status).toBe(401);
  });

  it('rechaza a usuarios que no son administradores', async () => {
    const respuesta = await request(app)
      .get('/api/admin/tecnicos')
      .set('Authorization', `Bearer ${crearToken('tecnico')}`);

    expect(respuesta.status).toBe(403);
  });

  it('rechaza una decisión con un ID de solicitud inválido', async () => {
    const respuesta = await request(app)
      .put('/api/admin/solicitudes/no-es-id/decision')
      .set('Authorization', `Bearer ${crearToken('administrador')}`)
      .send({ decision: 'aprobar', id_tecnico: 5 });

    expect(respuesta.status).toBe(400);
  });

  it('rechaza crear usuarios con un rol no permitido', async () => {
    const respuesta = await request(app)
      .post('/api/admin/crear-usuario')
      .set('Authorization', `Bearer ${crearToken('administrador')}`)
      .send({ rol: '1' });

    expect(respuesta.status).toBe(400);
  });
});