import { pool } from '../config/supabase.js';

// ==========================================
// 1. OBTENER SOLICITUDES (VISTA TÉCNICO)
// ==========================================
export const obtenerSolicitudesTecnico = async (req, res) => {
  try {
    const idTecnico = Number(req.auth?.id);
    if (!Number.isSafeInteger(idTecnico) || idTecnico <= 0) {
      return res.status(401).json({ error: 'La sesión del técnico no es válida.' });
    }

    const queryTecnico = `
      SELECT 
        s.id_solicitud,
        s.fecha_solicitud,
        s.descripcion,
        s.direccion_servicio,
        e.nombre_estado,
        eq.nombre_equipo,
        eq.marca_equipo,
        c.nombre_1,
        c.apellido_1,
        os.precio_servicio,
        t.id_ticket
      FROM orden_servicio os
      INNER JOIN solicitud s ON os.id_solicitud = s.id_solicitud
      LEFT JOIN estado e ON s.id_estado_solicitud = e.id_estado
      LEFT JOIN equipo eq ON s.id_equipo = eq.id_equipo
      LEFT JOIN usuario c ON s.usuario_id_cliente = c.id_usuario
      LEFT JOIN ticket t ON os.id_orden_servicio = t.id_orden_servicio
      WHERE os.usuario_id_tecnico = $1
      ORDER BY s.id_solicitud DESC
    `;

    const { rows } = await pool.query(queryTecnico, [idTecnico]);

    const resultadoPlano = rows.map((s) => ({
      id_solicitud: s.id_solicitud,
      fecha_solicitud: s.fecha_solicitud,
      descripcion: s.descripcion,
      direccion_servicio: s.direccion_servicio,
      nombre_estado: s.nombre_estado || "Pendiente",
      nombre_equipo: s.nombre_equipo || "Equipo no especificado",
      marca_equipo: s.marca_equipo || "No especificada",
      nombre_1: s.nombre_1 || "Cliente",
      apellido_1: s.apellido_1 || "",
      precio_servicio: Number(s.precio_servicio) > 0
        ? Number(s.precio_servicio)
        : null,
      pagado: s.id_ticket !== null
    }));

    res.json(resultadoPlano);
  } catch (error) {
    console.error("❌ Error técnico:", error);
    res.status(500).json({ error: "Error al obtener solicitudes", detalle: error.message });
  }
};

// ==========================================
// 2. GUARDAR PRECIO / COTIZACIÓN DEL SERVICIO
// ==========================================
export const guardarPrecioServicio = async (req, res) => {
  const idSolicitud = Number(req.params.id);
  const idTecnico = Number(req.auth.id);
  const precio = Number(req.body?.precio_servicio);

  if (!Number.isSafeInteger(idSolicitud) || idSolicitud <= 0) {
    return res.status(400).json({ error: 'La solicitud indicada no es válida.' });
  }
  if (!Number.isSafeInteger(idTecnico) || idTecnico <= 0) {
    return res.status(401).json({ error: 'La sesión del técnico no es válida.' });
  }
  if (!Number.isFinite(precio) || precio <= 0 || Math.round(precio * 100) !== precio * 100) {
    return res.status(400).json({ error: 'Ingresa un precio mayor que cero, con máximo dos decimales.' });
  }

  try {
    const { rows: solicitudRows } = await pool.query(
      `SELECT s.id_solicitud, s.fecha_solicitud, s.hora_servicio, s.id_estado_solicitud, e.nombre_estado
       FROM solicitud s
       LEFT JOIN estado e ON s.id_estado_solicitud = e.id_estado
       WHERE s.id_solicitud = $1
       LIMIT 1`,
      [idSolicitud]
    );

    const solicitud = solicitudRows[0];
    if (!solicitud) {
      return res.status(404).json({ error: 'No se encontró la solicitud.' });
    }

    if (!['En proceso', 'Finalizado'].includes(solicitud.nombre_estado)) {
      return res.status(409).json({ error: 'El técnico solo puede cotizar un servicio en proceso o finalizado.' });
    }

    const { rows: ordenRows } = await pool.query(
      `SELECT id_orden_servicio, precio_servicio, usuario_id_tecnico
       FROM orden_servicio
       WHERE id_solicitud = $1
       LIMIT 1`,
      [idSolicitud]
    );
    const ordenExistente = ordenRows[0];

    if (ordenExistente) {
      if (Number(ordenExistente.usuario_id_tecnico) !== idTecnico) {
        return res.status(403).json({ error: 'Este trabajo está asignado a otro técnico.' });
      }

      const { rows: ticketRows } = await pool.query(
        `SELECT id_ticket FROM ticket WHERE id_orden_servicio = $1 LIMIT 1`,
        [ordenExistente.id_orden_servicio]
      );
      if (ticketRows[0]) {
        return res.status(409).json({ error: 'El servicio ya fue pagado y su precio no se puede modificar.' });
      }

      if (Number(ordenExistente.precio_servicio) > 0
        && Number(ordenExistente.precio_servicio) !== precio) {
        return res.status(409).json({ error: 'La cotización ya fue enviada al cliente y no se puede modificar.' });
      }

      if (Number(ordenExistente.precio_servicio) === precio) {
        return res.json({
          mensaje: 'La cotización ya está guardada para el cliente.',
          precio_servicio: Number(ordenExistente.precio_servicio)
        });
      }
    }

    const { rows: ordenGuardadaRows } = await pool.query(
      `INSERT INTO orden_servicio (
        id_solicitud, fecha_orden, hora_servicio, precio_servicio, id_estado_orden, usuario_id_tecnico
      ) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (id_solicitud) DO UPDATE SET
        fecha_orden = EXCLUDED.fecha_orden,
        hora_servicio = EXCLUDED.hora_servicio,
        precio_servicio = EXCLUDED.precio_servicio,
        id_estado_orden = EXCLUDED.id_estado_orden,
        usuario_id_tecnico = EXCLUDED.usuario_id_tecnico
      RETURNING id_orden_servicio, precio_servicio`,
      [
        idSolicitud,
        solicitud.fecha_solicitud,
        solicitud.hora_servicio || '09:00:00',
        precio,
        solicitud.id_estado_solicitud,
        idTecnico
      ]
    );

    return res.json({
      mensaje: 'Precio guardado en pesos colombianos.',
      precio_servicio: Number(ordenGuardadaRows[0].precio_servicio)
    });
  } catch (error) {
    console.error('Error al guardar precio del servicio:', error);
    return res.status(500).json({ error: 'No se pudo guardar el precio del servicio.' });
  }
};

// ==========================================
// 3. ACEPTAR / RECHAZAR / FINALIZAR SOLICITUD
// ==========================================
export const cambiarEstadoPorTecnico = async (req, res) => {
  const idSolicitud = Number(req.params.id);
  const idTecnico = Number(req.auth.id);
  const nombreEstado = req.body?.nombre_estado;
  const estadosPermitidos = ['En proceso', 'Finalizado', 'Cancelado'];

  if (!Number.isSafeInteger(idSolicitud) || idSolicitud <= 0) {
    return res.status(400).json({ error: 'La solicitud indicada no es válida.' });
  }
  if (!Number.isSafeInteger(idTecnico) || idTecnico <= 0) {
    return res.status(401).json({ error: 'La sesión del técnico no es válida.' });
  }
  if (!estadosPermitidos.includes(nombreEstado)) {
    return res.status(400).json({ error: 'Selecciona un estado válido para el trabajo.' });
  }

  const client = await pool.connect();

  try {
    const { rows: solicitudRows } = await client.query(
      `SELECT s.id_solicitud, s.fecha_solicitud, s.hora_servicio, s.id_estado_solicitud, e.nombre_estado
       FROM solicitud s
       LEFT JOIN estado e ON s.id_estado_solicitud = e.id_estado
       WHERE s.id_solicitud = $1
       LIMIT 1`,
      [idSolicitud]
    );

    const solicitud = solicitudRows[0];
    if (!solicitud) {
      return res.status(404).json({ error: 'No se encontró la solicitud.' });
    }

    const { rows: ordenRows } = await client.query(
      `SELECT id_orden_servicio, usuario_id_tecnico
       FROM orden_servicio
       WHERE id_solicitud = $1
       LIMIT 1`,
      [idSolicitud]
    );

    const ordenExistente = ordenRows[0];
    if (!ordenExistente) {
      return res.status(403).json({ error: 'Esta solicitud aún no ha sido asignada por el administrador.' });
    }
    if (Number(ordenExistente.usuario_id_tecnico) !== idTecnico) {
      return res.status(403).json({ error: 'Este trabajo está asignado a otro técnico.' });
    }

    const transicionesPermitidas = {
      Pendiente: ['En proceso', 'Cancelado'],
      'En proceso': ['Finalizado']
    };
    const estadoActual = solicitud.nombre_estado;

    if (estadoActual === nombreEstado) {
      return res.json({
        mensaje: 'El trabajo ya tiene ese estado.',
        solicitud: {
          ...solicitud,
          estado: { nombre_estado: estadoActual }
        }
      });
    }
    if (!transicionesPermitidas[estadoActual]?.includes(nombreEstado)) {
      return res.status(409).json({ error: 'No se puede cambiar el trabajo desde su estado actual.' });
    }

    const { rows: estadoRows } = await client.query(
      `SELECT id_estado FROM estado WHERE nombre_estado = $1 LIMIT 1`,
      [nombreEstado]
    );
    if (!estadoRows[0]) {
      throw new Error(`No se encontró el estado '${nombreEstado}' en la base de datos.`);
    }

    await client.query('BEGIN');

    await client.query(
      `UPDATE orden_servicio
       SET id_estado_orden = $1
       WHERE id_orden_servicio = $2 AND usuario_id_tecnico = $3`,
      [estadoRows[0].id_estado, ordenExistente.id_orden_servicio, idTecnico]
    );

    const { rows: actualizadaRows } = await client.query(
      `UPDATE solicitud
       SET id_estado_solicitud = $1
       WHERE id_solicitud = $2 AND id_estado_solicitud = $3
       RETURNING id_solicitud`,
      [estadoRows[0].id_estado, idSolicitud, solicitud.id_estado_solicitud]
    );

    if (!actualizadaRows[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'El trabajo cambió mientras se actualizaba. Actualiza el panel e intenta de nuevo.' });
    }

    await client.query('COMMIT');

    return res.json({
      mensaje: 'Estado actualizado y trabajo asignado al técnico.',
      solicitud: {
        id_solicitud: actualizadaRows[0].id_solicitud,
        estado: { nombre_estado: nombreEstado }
      }
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error("❌ Error al cambiar estado (Técnico):", error.message);
    return res.status(500).json({ error: 'No se pudo actualizar el estado del trabajo.' });
  } finally {
    client.release();
  }
};