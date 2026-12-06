import { pool } from '../config/supabase.js';

export const obtenerHistorialCliente = async (req, res) => {
  const { id } = req.params; // El ID del cliente que inició sesión
  if (!id || !/^\d+$/.test(String(id))) {
    return res.status(400).json({ error: "ID de cliente inválido" });
  }

  try {
    const queryHistorial = `
      SELECT 
        s.id_solicitud,
        s.fecha_solicitud,
        s.descripcion,
        s.direccion_servicio,
        e.nombre_estado,
        eq.nombre_equipo,
        eq.marca_equipo,
        os.precio_servicio,
        t.id_ticket
      FROM solicitud s
      LEFT JOIN estado e ON s.id_estado_solicitud = e.id_estado
      LEFT JOIN equipo eq ON s.id_equipo = eq.id_equipo
      LEFT JOIN orden_servicio os ON s.id_solicitud = os.id_solicitud
      LEFT JOIN ticket t ON os.id_orden_servicio = t.id_orden_servicio
      WHERE s.usuario_id_cliente = $1
      ORDER BY s.id_solicitud DESC
    `;

    const { rows } = await pool.query(queryHistorial, [id]);

    const resultadoPlano = rows.map((s) => ({
      id_solicitud: s.id_solicitud,
      fecha_solicitud: s.fecha_solicitud,
      descripcion: s.descripcion,
      direccion_servicio: s.direccion_servicio,
      nombre_estado: s.nombre_estado || "Pendiente",
      nombre_equipo: s.nombre_equipo || "Equipo no especificado",
      marca_equipo: s.marca_equipo || "No especificada",
      precio_servicio: s.precio_servicio !== null ? Number(s.precio_servicio) : null,
      pagado: s.id_ticket !== null
    }));

    res.json(resultadoPlano);
  } catch (error) {
    console.error("❌ Error al obtener historial del cliente:", error);
    res.status(500).json({ error: "Error al cargar historial", detalle: error.message });
  }
};