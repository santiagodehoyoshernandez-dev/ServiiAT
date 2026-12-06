import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import "./login.css";

const API_URL = (
  import.meta.env.VITE_IP_ELASTICA_URL || "https://44.197.89.200:4000"
).replace(/\/$/, "");

const Login = ({ setEstaAutenticado, setRol }) => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password.trim()) {
  setError("Completa tu correo y contraseña.");
  return;
}
    setLoading(true);

    try {
      const resp = await fetch(`${API_URL}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      const data = await resp.json();

      if (!resp.ok) {
        setError(data.mensaje || "Credenciales incorrectas.");
        return;
      }

      sessionStorage.setItem("user", JSON.stringify({
        id: data.id,
        nombre: data.nombre,
        email: data.email,
        rol: data.rol
      }));
      sessionStorage.setItem("token", data.token || data.id);
      sessionStorage.setItem("rol", data.rol);
      if (data.email) sessionStorage.setItem("userEmail", data.email);

      sessionStorage.setItem("id_usuario", data.id);

      setEstaAutenticado(true);
      if (setRol) setRol(data.rol);

      // Redirección dinámica y corregida
      if (data.rol === 'administrador') {
        navigate('/admin');
      } else if (data.rol === 'tecnico') {
        navigate('/tecnico');
      } else {
        navigate('/');
      }

    } catch (err) {
      console.error('Error:', err.message);
      setError("Error de conexión.");
    } finally {
      setLoading(false);
    }
  };

return (
    <div className="modal-overlay" style={{ zIndex: 1050 }}>
      <div className="ventana-login">
        <button className="btn-cerrar" onClick={() => navigate('/')}>✕</button>
        <h2>Iniciar Sesión</h2>

        {error && (
          <p style={{ color: 'red', backgroundColor: '#fee2e2', padding: '10px', borderRadius: '5px', textAlign: 'center' }}>
            {error}
          </p>
        )}

        <form className="formulario-datos" onSubmit={handleLogin}>
          <label>Correo Electrónico *</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />

          <label>Contraseña *</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />

          <button
            type="button"
            onClick={() => navigate('/recuperar-contrasena')}
            style={{
              background: 'none',
              border: 'none',
              color: '#E57373',
              fontWeight: 'bold',
              cursor: 'pointer',
              alignSelf: 'flex-end',
              padding: 0,
              marginBottom: '12px',
              fontSize: '0.9rem'
            }}
          >
            ¿Olvidaste tu contraseña?
          </button>

          <button type="submit" className="btn-enviar-login" disabled={loading}>
            {loading ? 'Ingresando...' : 'Ingresar al Sistema'}
          </button>
        </form>

        <p className="footer-link" onClick={() => navigate('/registro')} style={{ marginTop: '15px', cursor: 'pointer' }}>
          ¿No tienes cuenta? <span style={{ color: '#E57373', fontWeight: 'bold' }}>Regístrate aquí</span>
        </p>
      </div>
    </div>
  );
};

export default Login;