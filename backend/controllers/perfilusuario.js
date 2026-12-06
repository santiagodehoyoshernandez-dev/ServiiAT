import { pool } from '../config/supabase.js';

// Busca el id_usuario ya sea por ID o por correo guardado en sesión
const resolverIdUsuario = async (req) => {
  const idRecibido = Number(req.params.id || req.query.id || req.body?.id_usuario);
  if (Number.isSafeInteger(idRecibido) && idRecibido > 0) {
    return idRecibido;
  }

  const email = (req.query.email || req.body?.email_actual || req.body?.email || '').trim();
  if (!email) return null;

  const { rows } = await pool.query(
    `SELECT id_usuario
     FROM correo_electronico
     WHERE direccion_email = $1
     LIMIT 1`,
    [email]
  );

  return rows[0]?.id_usuario || null;
};

// ==========================================
// 1. OBTENER PERFIL DEL USUARIO
// ==========================================
export const obtenerPerfil = async (req, res) => {
  try {
    const idUsuario = await resolverIdUsuario(req);
    if (!idUsuario) {
      return res.status(400).json({ error: 'No se pudo identificar al usuario actual.' });
    }

    const [usuarioRes, correoRes, telefonoRes, direccionRes] = await Promise.all([
      pool.query(
        `SELECT id_usuario, nombre_1, nombre_2, apellido_1, apellido_2
         FROM usuario
         WHERE id_usuario = $1
         LIMIT 1`,
        [idUsuario]
      ),
      pool.query(
        `SELECT direccion_email
         FROM correo_electronico
         WHERE id_usuario = $1
         LIMIT 1`,
        [idUsuario]
      ),
      pool.query(
        `SELECT numero
         FROM telefono
         WHERE id_usuario = $1
         LIMIT 1`,
        [idUsuario]
      ),
      pool.query(
        `SELECT direccion_completa
         FROM direccion
         WHERE usuario_id_usuario = $1
         LIMIT 1`,
        [idUsuario]
      )
    ]);

    const usuario = usuarioRes.rows[0];
    if (!usuario) {
      return res.status(404).json({ error: 'Usuario no encontrado.' });
    }

    return res.json({
      perfil: {
        nombre_1: usuario.nombre_1 || '',
        nombre_2: usuario.nombre_2 || '',
        apellido_1: usuario.apellido_1 || '',
        apellido_2: usuario.apellido_2 || '',
        email: correoRes.rows[0]?.direccion_email || '',
        numero_tel: telefonoRes.rows[0]?.numero || '',
        direccion: direccionRes.rows[0]?.direccion_completa || ''
      }
    });
  } catch (error) {
    console.error('❌ Error al obtener perfil:', error);
    return res.status(500).json({ error: 'No se pudo cargar el perfil.', detalle: error.message });
  }
};

// ==========================================
// 2. ACTUALIZAR PERFIL DEL USUARIO
// ==========================================
export const actualizarPerfil = async (req, res) => {
  const client = await pool.connect();

  try {
    const idUsuario = await resolverIdUsuario(req);
    if (!idUsuario) {
      return res.status(400).json({ error: 'No se pudo identificar al usuario actual.' });
    }

    const nombre_1 = (req.body?.nombre_1 || '').trim();
    const nombre_2 = (req.body?.nombre_2 || '').trim();
    const apellido_1 = (req.body?.apellido_1 || '').trim();
    const apellido_2 = (req.body?.apellido_2 || '').trim();
    const email = (req.body?.email || '').trim();
    const numero_tel = (req.body?.numero_tel || '').trim();
    const direccion = (req.body?.direccion || '').trim();

    if (!nombre_1 || !apellido_1 || !email) {
      return res.status(400).json({ error: 'Primer nombre, primer apellido y correo son obligatorios.' });
    }

    const regexEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!regexEmail.test(email)) {
      return res.status(400).json({ error: 'Formato de correo electrónico inválido.' });
    }
    await client.query('BEGIN');

    // 1. Actualizar tabla usuario
    await client.query(
      `UPDATE usuario
       SET nombre_1 = $1, nombre_2 = $2, apellido_1 = $3, apellido_2 = $4
       WHERE id_usuario = $5`,
      [nombre_1, nombre_2, apellido_1, apellido_2, idUsuario]
    );

    // 2. Actualizar o crear correo
    const { rows: correoActual } = await client.query(
      `SELECT id_usuario FROM correo_electronico WHERE id_usuario = $1 LIMIT 1`,
      [idUsuario]
    );

    if (correoActual.length > 0) {
      await client.query(
        `UPDATE correo_electronico SET direccion_email = $1 WHERE id_usuario = $2`,
        [email, idUsuario]
      );
    } else {
      await client.query(
        `INSERT INTO correo_electronico (direccion_email, tipo, id_usuario) VALUES ($1, 'Personal', $2)`,
        [email, idUsuario]
      );
    }

    // 3. Actualizar o crear teléfono
    const { rows: telActual } = await client.query(
      `SELECT id_usuario FROM telefono WHERE id_usuario = $1 LIMIT 1`,
      [idUsuario]
    );

    if (telActual.length > 0) {
      await client.query(
        `UPDATE telefono SET numero = $1 WHERE id_usuario = $2`,
        [numero_tel, idUsuario]
      );
    } else if (numero_tel) {
      await client.query(
        `INSERT INTO telefono (numero, tipo, id_usuario) VALUES ($1, 'Celular', $2)`,
        [numero_tel, idUsuario]
      );
    }

    // 4. Actualizar o crear dirección
    const { rows: dirActual } = await client.query(
      `SELECT usuario_id_usuario FROM direccion WHERE usuario_id_usuario = $1 LIMIT 1`,
      [idUsuario]
    );

    if (dirActual.length > 0) {
      await client.query(
        `UPDATE direccion SET direccion_completa = $1 WHERE usuario_id_usuario = $2`,
        [direccion, idUsuario]
      );
    } else if (direccion) {
      await client.query(
        `INSERT INTO direccion (direccion_completa, usuario_id_usuario) VALUES ($1, $2)`,
        [direccion, idUsuario]
      );
    }

    await client.query('COMMIT');

    return res.json({
      mensaje: 'Perfil actualizado correctamente.',
      perfil: {
        nombre_1,
        nombre_2,
        apellido_1,
        apellido_2,
        email,
        numero_tel,
        direccion
      }
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Error al actualizar perfil:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el perfil.', detalle: error.message });
  } finally {
    client.release();
  }
};