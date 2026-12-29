// src/components/Login.jsx
import React, { useState } from 'react';
import axios from 'axios';
import { useAuth } from '../auth/AuthContext';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';
import '../css/Login.css';
import Olas from './ui/Olas';
import { transicion } from './ui/Transicion';

const logo = '/logo-n17.svg';
const API  = process.env.REACT_APP_API_URL || 'http://localhost:8010';

export default function Login() {
  const { login } = useAuth();
  const [user,     setUser]     = useState('');
  const [password, setPassword] = useState('');
  const [showPwd,  setShowPwd]  = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [msg,      setMsg]      = useState(null);

  const onSubmit = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (!user.trim() || !password) {
      setMsg({ type: 'warn', text: 'Ingresa usuario y contraseña.' });
      return;
    }

    setLoading(true);
    try {
      const { data } = await axios.post(`${API}/auth/login`, {
        user: user.trim(),
        password,
      });

      if (!data?.token || !data?.user) throw new Error('Respuesta inválida del servidor');
      transicion('entrada', data.user.nombre, () => login({ token: data.token, user: data.user }));
    } catch (err) {
      const t =
        err.response?.data?.mensaje ||
        err.response?.data?.error  ||
        err.message                 ||
        'No se pudo iniciar sesión';
      setMsg({ type: 'error', text: t });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lg">
      <div className="lg-caja">
        <aside className="lg-marca">
          <img src={logo} alt="Notaría 17" />
          <h1>Notaría Pública No. 17</h1>
          <p>Ciudad Juárez, Chihuahua</p>
          <Olas />
        </aside>

        <form onSubmit={onSubmit} className="lg-form">
          <header>
            <h2>Iniciar sesión</h2>
            <p>Escriba sus datos para entrar al sistema.</p>
          </header>

          <label className="lg-campo">
            <span>Usuario</span>
            <div>
              <PersonOutlineIcon />
              <input autoFocus type="text" autoComplete="username" placeholder="Usuario (código / nombre / ID)" value={user} onChange={(e) => setUser(e.target.value)} disabled={loading} />
            </div>
          </label>

          <label className="lg-campo">
            <span>Contraseña</span>
            <div>
              <LockOutlinedIcon />
              <input type={showPwd ? 'text' : 'password'} autoComplete="current-password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} disabled={loading} />
              <button type="button" className="lg-ojo" tabIndex={-1} onClick={() => setShowPwd((s) => !s)} aria-label={showPwd ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                {showPwd ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
              </button>
            </div>
          </label>

          {msg && <div className={`lg-aviso ${msg.type}`} role="alert">{msg.text}</div>}

          <button type="submit" className="lg-entrar" disabled={loading}>
            {loading && <i />}{loading ? 'Entrando…' : 'Entrar'}
          </button>
          <Olas claro />
        </form>
      </div>
    </div>
  );
}
