import { pool } from '../config/supabase.js';
import bcrypt from "bcryptjs";
import jwt from 'jsonwebtoken';

export const registro = async (req, res) => {
  const { 
    nombre_1, nombre_2, apellido_1, apellido_2,
    tipo_documento, documento, clave, fecha_nacimiento,
    email, numero_tel, direccion_comp, 
  } = req.body;
  const id_roles = 1;


  if (!clave || !clave.trim()) {
  return res.status(400).json({ mensaje: 'La contraseña es requerida' });
}

  const salt = bcrypt.genSaltSync(10);
  const claveHasheada = bcrypt.hashSync(clave.trim(), salt);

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
        `INSERT INTO correo_electronico (direccion_email, tipo, id_usuario) VALUES ($1, 'Personal', $2)`,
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

    res.json({ mensaje: "Registro completo en PostgreSQL" });

  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: "Error al guardar en PostgreSQL", detalle: error.message });
  } finally {
    client.release();
  }
}; 

export const login = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !email.trim() || !password || !password.trim()) {
    return res.status(400).json({ mensaje: 'Correo y contraseña requeridos' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT 
        u.id_usuario, 
        u.nombre_1, 
        u.id_roles, 
        u.clave, 
        ce.direccion_email
      FROM usuario u
      INNER JOIN correo_electronico ce ON u.id_usuario = ce.id_usuario
      WHERE ce.direccion_email = $1
      LIMIT 1`,
      [email.trim()]
    );

    const data = rows[0];

    if (!data) {
      return res.status(401).json({ mensaje: "Correo no registrado" });
    }

    const rolesMap = { 3: 'administrador', 2: 'tecnico', 1: 'cliente' };
    const rolTexto = rolesMap[data.id_roles] || 'cliente';

    const generarToken = () => jwt.sign(
      { id: data.id_usuario, rol: rolTexto, id_roles: data.id_roles },
      process.env.JWT_TOKEN,
      { expiresIn: '15m' }
    );

    const claveValida = bcrypt.compareSync(password.trim(), data.clave);
    if (!claveValida) {
      return res.status(401).json({ mensaje: "Contraseña incorrecta" });
    }

    res.json({
      mensaje: "Bienvenido",
      rol: rolTexto,
      id: data.id_usuario,
      nombre: data.nombre_1,
      email: data.direccion_email,
      token: generarToken()
    });

  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}; 

export const recuperarcontrasena = async (req, res) => {
  const { email, nuevaPassword } = req.body;

  if (!email || !nuevaPassword) {
    return res.status(400).json({ mensaje: 'Completa todos los campos.' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT u.id_usuario
       FROM usuario u
       INNER JOIN correo_electronico ce ON u.id_usuario = ce.id_usuario
       WHERE ce.direccion_email = $1
       LIMIT 1`,
      [email.trim()]
    );

    const usuario = rows[0];

    if (!usuario) {
      return res.status(404).json({ mensaje: 'No existe una cuenta registrada con ese correo.' });
    }

    const salt = bcrypt.genSaltSync(10);
    const claveHasheada = bcrypt.hashSync(nuevaPassword.trim(), salt);

    await pool.query(
      `UPDATE usuario SET clave = $1 WHERE id_usuario = $2`,
      [claveHasheada, usuario.id_usuario]
    );

    res.json({ mensaje: 'Contraseña actualizada correctamente.' });
  } catch (err) {
    console.error('Error al actualizar contraseña:', err);
    res.status(500).json({ mensaje: 'Error interno al cambiar la contraseña.' });
  }
};