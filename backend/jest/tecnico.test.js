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

describe('Rutas de técnico', () => {
  it('rechaza solicitudes sin token', async () => {
    const respuesta = await request(app).get('/api/tecnico/solicitudes');
    expect(respuesta.status).toBe(401);
  });

  it('rechaza a usuarios que no son técnicos', async () => {
    const respuesta = await request(app)
      .get('/api/tecnico/solicitudes')
      .set('Authorization', `Bearer ${crearToken('cliente')}`);

    expect(respuesta.status).toBe(403);
  });

  it('rechaza un ID de solicitud inválido al guardar el precio', async () => {
    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/no-es-id/precio')
      .set('Authorization', `Bearer ${crearToken('tecnico')}`)
      .send({ precio_servicio: 100 });

    expect(respuesta.status).toBe(400);
  });

  it('rechaza un estado no permitido', async () => {
    const respuesta = await request(app)
      .put('/api/tecnico/solicitudes/123/estado')
      .set('Authorization', `Bearer ${crearToken('tecnico')}`)
      .send({ nombre_estado: 'Pendiente' });

    expect(respuesta.status).toBe(400);
  });
});