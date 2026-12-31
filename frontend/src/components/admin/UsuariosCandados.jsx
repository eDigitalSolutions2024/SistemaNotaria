// frontend/src/components/admin/UsuariosCandados.jsx
// Lista de usuarios del sistema con sus candados/permisos especiales,
// gestionables sin tocar código (reemplaza las excepciones que antes
// vivían hardcodeadas por nombre o por _id en el código).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useAuth } from "../../auth/AuthContext";
import API_URL from "../../api";
import siluetas from "../ui/Siluetas";
import { notificar } from "../ui/flotantes";
import Buscador from "../ui/Buscador";
import Paginacion from "../ui/Paginacion";
import usePreferencia from "../ui/usePreferencia";
import SelectorMultiple from "../ui/SelectorMultiple";

const CANDADOS = [
  { clave: "escriturasSinRecibo", label: "Tomar Escrituras sin poner recibos" },
  { clave: "tomarSinDatos", label: "Tomar número sin datos completos del cliente" },
  { clave: "presupuestosSinLimite", label: "Más de 2 presupuestos al día por cliente" },
  { clave: "recibosMontoBajo", label: "Recibos menores a $100" },
  { clave: "escriturasVistaTotal", label: "Ver todas las Escrituras" },
  { clave: "cancelarFolios", label: "Cancelar folios (Escrituras)" },
  { clave: "marcarFoliosNoEntregados", label: "Marcar folios no entregados (Escrituras)" },
];

function roleBadgeClass(role) {
  const r = String(role || "").toUpperCase();
  if (r === "ADMIN") return "ui-role-badge admin";
  if (r === "RECEPCION") return "ui-role-badge recepcion";
  if (r === "ABOGADO") return "ui-role-badge abogado";
  if (r === "ASISTENTE") return "ui-role-badge asistente";
  return "ui-role-badge";
}

export default function UsuariosCandados() {
  const { token } = useAuth();
  const authCfg = useMemo(() => ({ headers: { Authorization: `Bearer ${token}` } }), [token]);

  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [guardandoId, setGuardandoId] = useState(null);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axios.get(`${API_URL}/abogados`, authCfg);
      setUsuarios(Array.isArray(data) ? data : []);
    } catch {
      setUsuarios([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filtrados = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return usuarios;
    return usuarios.filter(
      (u) =>
        String(u.nombre || "").toLowerCase().includes(term) ||
        String(u._id || "").includes(term) ||
        String(u.role || "").toLowerCase().includes(term)
    );
  }, [usuarios, q]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = usePreferencia("usuarios.porPagina", 10, [10, 15]);
  useEffect(() => setPage(1), [q, limit]);
  const totalPages = Math.max(1, Math.ceil(filtrados.length / limit));
  const pagina = filtrados.slice((page - 1) * limit, page * limit);

  const togglePermiso = async (usuario, clave, valorActual) => {
    setError("");
    setGuardandoId(usuario._id);
    const nuevoValor = !valorActual;
    try {
      const { data } = await axios.patch(
        `${API_URL}/abogados/${usuario._id}/permisos`,
        { [clave]: nuevoValor },
        authCfg
      );
      setUsuarios((prev) =>
        prev.map((u) => (u._id === usuario._id ? { ...u, permisosEspeciales: data.abogado.permisosEspeciales } : u))
      );
      notificar("Permiso actualizado.");
    } catch (err) {
      setError(err.response?.data?.mensaje || "No se pudo actualizar el permiso.");
    } finally {
      setGuardandoId(null);
    }
  };

  return (
    <>
      <div className="ui-toolbar">
        <Buscador value={q} onChange={setQ} placeholder="Ej. Ana López, abogado, 12…" sx={{ width: 340 }} />
        <span className="ui-conteo" style={{ alignSelf: 'center' }}>{filtrados.length} de {usuarios.length} usuarios</span>
      </div>

      {error && (
        <div style={{ color: "#b91c1c", marginBottom: 10, fontSize: "0.88rem" }}>{error}</div>
      )}

      <div className="ui-table-wrap">
        <table className="ui-table ui-usuarios">
          <colgroup>
            <col style={{ width: 80 }} /><col /><col style={{ width: 130 }} /><col style={{ width: 120 }} /><col style={{ width: 340 }} />
          </colgroup>
          <thead>
            <tr>
              <th>ID</th>
              <th>Nombre</th>
              <th>Rol</th>
              <th>Disponible</th>
              <th>Candados / permisos especiales</th>
            </tr>
          </thead>
          <tbody key={`${page}-${limit}`} className="ui-renglones">
            {pagina.map((u) => {
              const permisos = u.permisosEspeciales || {};
              return (
                <tr key={u._id}>
                  <td className="ui-ip">{u._id}</td>
                  <td>
                    <div className="ui-persona">
                      <span className="ui-avatar">{String(u.nombre || "?").trim().charAt(0).toUpperCase()}</span>
                      {u.nombre}
                    </div>
                  </td>
                  <td>
                    <span className={roleBadgeClass(u.role)}>{u.role}</span>
                  </td>
                  <td><span className={`ui-estado${u.disponible ? " si" : ""}`}>{u.disponible ? "Sí" : "No"}</span></td>
                  <td>
                    <SelectorMultiple
                      opciones={CANDADOS.map((c) => ({ valor: c.clave, texto: c.label }))}
                      values={CANDADOS.filter((c) => permisos[c.clave]).map((c) => c.clave)}
                      onToggle={(clave) => togglePermiso(u, clave, !!permisos[clave])}
                      cargando={guardandoId === u._id}
                      textoVacio="Sin permisos especiales"
                    />
                  </td>
                </tr>
              );
            })}
            {/* renglones de relleno: la paginación no se mueve aunque haya menos usuarios */}
            {loading && !pagina.length ? siluetas(limit, 5) : Array.from({ length: Math.max(0, limit - pagina.length) }, (_, i) => (
              <tr key={`vacio${i}`} className="vacio">
                <td colSpan={5}>{i === 0 && pagina.length === 0 ? (loading ? "Cargando…" : "Sin usuarios.") : "\u00a0"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Paginacion total={filtrados.length} nombre="usuarios" pagina={page} paginas={totalPages} onPagina={setPage} porPagina={limit} onPorPagina={setLimit} />
    </>
  );
}
