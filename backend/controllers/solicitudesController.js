import { pool } from '../config/supabase.js';

// ==========================================
// 1. OBTENER HORARIOS OCUPADOS
// ==========================================
export const obtenerHorariosOcupados = async (req, res) => {
  try {
    // TO_CHAR asegura que fecha_solicitud llegue como texto 'YYYY-MM-DD' igual que en Supabase
    const { rows } = await pool.query(
      `SELECT 
        TO_CHAR(fecha_solicitud, 'YYYY-MM-DD') AS fecha_solicitud, 
        hora_servicio
       FROM solicitud
       WHERE id_estado_solicitud <> 4`
    );

    const agrupado = rows.reduce((acc, item) => {
      if (!item.fecha_solicitud || !item.hora_servicio) return acc;

      const fechaExistente = acc.find((f) => f.fecha === item.fecha_solicitud);
      if (fechaExistente) {
        fechaExistente.horas.push(item.hora_servicio);
      } else {
        acc.push({ fecha: item.fecha_solicitud, horas: [item.hora_servicio] });
      }
      return acc;
    }, []);

    res.json(agrupado);
  } catch (error) {
    console.error("Error al consultar horarios ocupados:", error);
    res.status(500).json({ error: "No se pudieron verificar los horarios disponibles." });
  }
};

// ==========================================
// 2. CREAR SOLICITUD Y EQUIPO
// ==========================================
export const crearSolicitud = async (req, res) => {
  const {
    equipo, modelo, categoria, fecha,
    descripcion, direccion, id_cliente, hora_servicio
  } = req.body;

  const horaCoincide = typeof hora_servicio === 'string'
    ? hora_servicio.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
    : null;

  if (!horaCoincide || Number(horaCoincide[1]) < 1 || Number(horaCoincide[1]) > 12) {
    return res.status(400).json({ error: 'Selecciona una hora de servicio válida.' });
  }

  const hora12 = Number(horaCoincide[1]) % 12;
  const hora24 = hora12 + (horaCoincide[3].toUpperCase() === 'PM' ? 12 : 0);
  const horaServicioDb = `${String(hora24).padStart(2, '0')}:${horaCoincide[2]}:00`;

  try {
    const { rows: horarioOcupado } = await pool.query(
      `SELECT id_solicitud
       FROM solicitud
       WHERE fecha_solicitud = $1
         AND hora_servicio = $2
         AND id_estado_solicitud <> 4`,
      [fecha, horaServicioDb]
    );

    if (horarioOcupado.length > 0) {
      return res.status(409).json({
        error: "Lo sentimos, esta fecha y hora ya fue reservada por otro usuario."
      });
    }
  } catch (error) {
    console.error("❌ Error en validación de horario:", error);
    return res.status(500).json({ error: error.message || "Error al verificar disponibilidad" });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Buscar el ID de la categoría ('Industrial' o 'Doméstico')
    const { rows: catRows } = await client.query(
      `SELECT id_categoria_equipo
       FROM categoria_equipo
       WHERE nombre_categoria = $1
       LIMIT 1`,
      [categoria]
    );

    if (!catRows[0]) throw new Error("Categoría no encontrada");

    // 2. Buscar el ID del estado 'Pendiente'
    const { rows: estadoRows } = await client.query(
      `SELECT id_estado
       FROM estado
       WHERE nombre_estado = 'Pendiente'
       LIMIT 1`
    );

    if (!estadoRows[0]) throw new Error("Estado no encontrado");

    // 3. Insertar equipo
    const { rows: equipoResult } = await client.query(
      `INSERT INTO equipo (
        nombre_equipo, marca_equipo, modelo_equipo, id_categoria_equipo
      ) VALUES ($1, 'No especificada', $2, $3)
      RETURNING id_equipo`,
      [equipo, modelo || 'N/A', catRows[0].id_categoria_equipo]
    );

    const idDelNuevoEquipo = equipoResult[0].id_equipo;
    const idAdministrador = 2;

    // 4. Insertar solicitud
    const { rows: solicitudResult } = await client.query(
      `INSERT INTO solicitud (
        fecha_solicitud, descripcion, direccion_servicio,
        usuario_id_administrador, usuario_id_cliente,
        id_estado_solicitud, id_equipo, hora_servicio
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id_solicitud`,
      [
        fecha,
        descripcion,
        direccion,
        idAdministrador,
        id_cliente,
        estadoRows[0].id_estado,
        idDelNuevoEquipo,
        horaServicioDb
      ]
    );

    await client.query('COMMIT');

    res.json({
      mensaje: "¡Solicitud y equipo guardados en PostgreSQL con éxito!",
      id_solicitud: solicitudResult[0].id_solicitud
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error("❌ Error al insertar solicitud:", error);
    res.status(500).json({ error: error.message || "Error al guardar solicitud" });
  } finally {
    client.release();
  }
};