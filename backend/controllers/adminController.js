import { pool } from '../config/supabase.js';
import bcrypt from "bcryptjs";
import nodemailer from 'nodemailer';

// Enviar credenciales
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

// ==========================================
// 1. OBTENER SOLICITUDES (ADMIN)
// ==========================================
export const obtenerSolicitudes = async (req, res) => {
  try {
    // Nota: verifica que las columnas FK en tu tabla `solicitud` se llamen `id_equipo` y `usuario_id_cliente`
    const querySolicitudes = `
      SELECT 
        s.id_solicitud,
        s.fecha_solicitud,
        s.hora_servicio,
        s.descripcion,
        s.direccion_servicio,
        s.id_estado_solicitud,
        e.nombre_estado,
        eq.nombre_equipo,
        eq.marca_equipo,
        c.nombre_1,
        c.apellido_1,
        ce.direccion_email AS email,
        os.usuario_id_tecnico AS id_tecnico_asignado,
        t.nombre_1 AS tecnico_nombre_1,
        t.apellido_1 AS tecnico_apellido_1
      FROM solicitud s
      LEFT JOIN estado e ON s.id_estado_solicitud = e.id_estado
      LEFT JOIN equipo eq ON s.id_equipo = eq.id_equipo
      LEFT JOIN usuario c ON s.usuario_id_cliente = c.id_usuario
      LEFT JOIN LATERAL (
        SELECT direccion_email
        FROM correo_electronico
        WHERE id_usuario = c.id_usuario
        LIMIT 1
      ) ce ON true
      LEFT JOIN orden_servicio os ON s.id_solicitud = os.id_solicitud
      LEFT JOIN usuario t ON os.usuario_id_tecnico = t.id_usuario
      ORDER BY s.id_solicitud DESC
    `;

    const { rows } = await pool.query(querySolicitudes);

    const resultadoPlano = rows.map((s) => ({
      id_solicitud: s.id_solicitud,
      fecha_solicitud: s.fecha_solicitud,
      hora_servicio: s.hora_servicio,
      descripcion: s.descripcion,
      direccion_servicio: s.direccion_servicio,
      id_estado_solicitud: s.id_estado_solicitud,
      nombre_estado: s.nombre_estado || "Pendiente",
      nombre_equipo: s.nombre_equipo || "Equipo",
      marca_equipo: s.marca_equipo || "N/A",
      nombre_1: s.nombre_1 || "Cliente",
      apellido_1: s.apellido_1 || "",
      email: s.email || "",
      id_tecnico_asignado: s.id_tecnico_asignado ?? null,
      nombre_tecnico: s.id_tecnico_asignado
        ? `${s.tecnico_nombre_1 || ""} ${s.tecnico_apellido_1 || ""}`.trim()
        : ""
    }));

    res.json(resultadoPlano);
  } catch (error) {
    console.error("❌ Error admin:", error);
    res.status(500).json({ error: "Error al obtener solicitudes", detalle: error.message });
  }
};

// ==========================================
// 2. OBTENER TÉCNICOS Y RESOLVER SOLICITUD
// ==========================================
export const obtenerTecnicos = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id_usuario, nombre_1, apellido_1
       FROM usuario
       WHERE id_roles = 2
       ORDER BY nombre_1 ASC`
    );

    res.json(
      rows.map((tecnico) => ({
        id_usuario: tecnico.id_usuario,
        nombre: `${tecnico.nombre_1 || ""} ${tecnico.apellido_1 || ""}`.trim() || "Técnico"
      }))
    );
  } catch (error) {
    console.error("Error al obtener técnicos para asignación:", error);
    res.status(500).json({ error: "No se pudo cargar la lista de técnicos." });
  }
};

export const resolverSolicitud = async (req, res) => {
  const idSolicitud = Number(req.params.id);
  const decision = req.body?.decision;
  const idTecnico = Number(req.body?.id_tecnico);

  if (!Number.isSafeInteger(idSolicitud) || idSolicitud <= 0) {
    return res.status(400).json({ error: "La solicitud indicada no es válida." });
  }
  if (!["aprobar", "rechazar"].includes(decision)) {
    return res.status(400).json({ error: "Selecciona aprobar o rechazar la solicitud." });
  }
  if (decision === "aprobar" && (!Number.isSafeInteger(idTecnico) || idTecnico <= 0)) {
    return res.status(400).json({ error: "Selecciona un técnico válido para asignar el servicio." });
  }

  try {
    const { rows: solicitudRows } = await pool.query(
      `SELECT s.id_solicitud, s.fecha_solicitud, s.hora_servicio, s.id_estado_solicitud, e.nombre_estado
       FROM solicitud s
       LEFT JOIN estado e ON s.id_estado_solicitud = e.id_estado
       WHERE s.id_solicitud = $1`,
      [idSolicitud]
    );

    const solicitud = solicitudRows[0];
    if (!solicitud) {
      return res.status(404).json({ error: "No se encontró la solicitud." });
    }
    if (solicitud.nombre_estado !== "Pendiente") {
      return res.status(409).json({ error: "Solo se pueden resolver solicitudes pendientes." });
    }

    const { rows: ordenRows } = await pool.query(
      `SELECT id_orden_servicio, usuario_id_tecnico
       FROM orden_servicio
       WHERE id_solicitud = $1
       LIMIT 1`,
      [idSolicitud]
    );
    const ordenExistente = ordenRows[0];

    if (decision === "rechazar") {
      if (ordenExistente?.usuario_id_tecnico) {
        return res.status(409).json({ error: "La solicitud ya fue asignada a un técnico." });
      }

      const { rows: estadoRows } = await pool.query(
        `SELECT id_estado FROM estado WHERE nombre_estado = 'Cancelado' LIMIT 1`
      );
      if (!estadoRows[0]) {
        throw new Error("No se encontró el estado 'Cancelado' en la base de datos.");
      }

      const { rows: actualizadaRows } = await pool.query(
        `UPDATE solicitud
         SET id_estado_solicitud = $1
         WHERE id_solicitud = $2 AND id_estado_solicitud = $3
         RETURNING id_solicitud`,
        [estadoRows[0].id_estado, idSolicitud, solicitud.id_estado_solicitud]
      );

      if (!actualizadaRows[0]) {
        return res.status(409).json({ error: "La solicitud cambió mientras se procesaba. Actualiza el panel." });
      }

      return res.json({
        mensaje: "Solicitud rechazada.",
        solicitud: { id_solicitud: idSolicitud, nombre_estado: "Cancelado" }
      });
    }

    const { rows: tecnicoRows } = await pool.query(
      `SELECT id_usuario, id_roles FROM usuario WHERE id_usuario = $1`,
      [idTecnico]
    );
    const tecnico = tecnicoRows[0];

    if (!tecnico || Number(tecnico.id_roles) !== 2) {
      return res.status(400).json({ error: "El usuario seleccionado no es un técnico válido." });
    }
    if (ordenExistente?.usuario_id_tecnico) {
      if (Number(ordenExistente.usuario_id_tecnico) !== idTecnico) {
        return res.status(409).json({ error: "La solicitud ya está asignada a otro técnico." });
      }
    }

    const horaServicio = solicitud.hora_servicio || "09:00:00";

    if (!ordenExistente?.usuario_id_tecnico) {
      if (ordenExistente) {
        const { rows: asignadaRows } = await pool.query(
          `UPDATE orden_servicio
           SET fecha_orden = $1,
               hora_servicio = $2,
               id_estado_orden = $3,
               usuario_id_tecnico = $4
           WHERE id_orden_servicio = $5 AND usuario_id_tecnico IS NULL
           RETURNING id_orden_servicio`,
          [
            solicitud.fecha_solicitud,
            horaServicio,
            solicitud.id_estado_solicitud,
            idTecnico,
            ordenExistente.id_orden_servicio
          ]
        );

        if (!asignadaRows[0]) {
          return res.status(409).json({ error: "Otro administrador asignó esta solicitud. Actualiza el panel." });
        }
      } else {
        try {
          await pool.query(
            `INSERT INTO orden_servicio (
              id_solicitud, precio_servicio, fecha_orden, hora_servicio, id_estado_orden, usuario_id_tecnico
            ) VALUES ($1, 0, $2, $3, $4, $5)`,
            [
              idSolicitud,
              solicitud.fecha_solicitud,
              horaServicio,
              solicitud.id_estado_solicitud,
              idTecnico
            ]
          );
        } catch (crearOrdenError) {
          if (crearOrdenError?.code === "23505") {
            return res.status(409).json({ error: "Otro administrador asignó esta solicitud. Actualiza el panel." });
          }
          throw crearOrdenError;
        }
      }
    }

    return res.json({
      mensaje: ordenExistente?.usuario_id_tecnico
        ? "La solicitud ya estaba aprobada y asignada a este técnico."
        : "Solicitud aprobada y asignada al técnico.",
      solicitud: {
        id_solicitud: idSolicitud,
        id_tecnico_asignado: idTecnico,
        nombre_estado: "Pendiente"
      }
    });
  } catch (error) {
    console.error("Error al aprobar/rechazar una solicitud:", error);
    return res.status(500).json({
      error: "No se pudo resolver la solicitud.",
      detalle: error.message
    });
  }
};

// ==========================================
// 3. REGISTRAR TÉCNICOS Y ADMIN
// ==========================================
export const registrarUsuarioPorAdmin = async (req, res) => {
  const {
    nombre_1, nombre_2, apellido_1, apellido_2,
    tipo_documento, documento, fecha_nacimiento,
    email, numero_tel, direccion_comp, rol
  } = req.body;

  const id_roles = parseInt(rol);

  if (id_roles !== 2 && id_roles !== 3) {
    return res.status(400).json({ error: "Solo se pueden crear Técnicos o Administradores." });
  }

  const prefijo = id_roles === 2 ? "Tech" : "Admin";
  const nombreRol = id_roles === 2 ? "Técnico" : "Administrador";
  const passwordTemporal = `${prefijo}-${Math.random().toString(36).slice(-6)}*`;

  const salt = bcrypt.genSaltSync(10);
  const claveHasheada = bcrypt.hashSync(passwordTemporal, salt);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const { rows: resultUser } = await client.query(
      `INSERT INTO usuario (
        nombre_1, nombre_2, apellido_1, apellido_2,
        tipo_documento, documento, clave,
        fecha_nacimiento, id_roles
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id_usuario`,
      [
        nombre_1, nombre_2, apellido_1, apellido_2,
        tipo_documento, documento, claveHasheada,
        fecha_nacimiento, id_roles
      ]
    );

    const nuevoId = resultUser[0].id_usuario;

    await Promise.all([
      client.query(
        `INSERT INTO correo_electronico (direccion_email, tipo, id_usuario) VALUES ($1, 'Laboral', $2)`,
        [email.trim(), nuevoId]
      ),
      client.query(
        `INSERT INTO telefono (numero, tipo, id_usuario) VALUES ($1, 'Celular', $2)`,
        [numero_tel, nuevoId]
      ),
      client.query(
        `INSERT INTO direccion (direccion_completa, usuario_id_usuario) VALUES ($1, $2)`,
        [direccion_comp, nuevoId]
      )
    ]);

    await client.query('COMMIT');

    // Enviar las credenciales al correo del empleado
    await transporter.sendMail({
      from: `"Administración del Sistema" <${process.env.GMAIL_USER}>`,
      to: email.trim(),
      subject: `Bienvenido - Tus credenciales de acceso (${nombreRol})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
          <h2 style="color: #E57373;">Bienvenido, ${nombre_1} ${apellido_1 || ''}</h2>
          <p>Se ha creado tu cuenta con el rol de <strong>${nombreRol}</strong>. Usa estas credenciales para iniciar sesión en la plataforma:</p>
          <div style="background-color: #f9fafb; padding: 15px; border-radius: 6px; margin: 15px 0;">
            <p style="margin: 5px 0;"><strong>Correo:</strong> ${email.trim()}</p>
            <p style="margin: 5px 0;"><strong>Contraseña temporal:</strong> ${passwordTemporal}</p>
          </div>
          <p style="font-size: 12px; color: #777;">Te recomendamos cambiar esta contraseña desde la opción "¿Olvidaste tu contraseña?" en el inicio de sesión.</p>
        </div>
      `,
    });

    console.log(`✅ Empleado creado y correo enviado a: ${email} | Clave temporal: ${passwordTemporal}`);

    res.json({ mensaje: "Usuario creado y credenciales enviadas al correo exitosamente." });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error("❌ Error al registrar empleado:", error);
    res.status(500).json({ error: "Error al registrar empleado", detalle: error.message });
  } finally {
    client.release();
  }
};