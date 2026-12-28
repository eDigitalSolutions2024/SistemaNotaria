// components/ui/ListaEditable.jsx — lista de textos como tabla de trabajo: buscar, agregar
// (o pegar varios, uno por renglón), editar y eliminar. Se muestra en orden alfabético y
// reparte en páginas según el alto disponible, para no desplazarse.
import React, { useCallback, useEffect, useState } from 'react';
import { IconButton, Tooltip } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Boton from './Boton';
import Paginacion from './Paginacion';
import Buscador from './Buscador';
import CampoTexto from './CampoTexto';
import { confirmar, pedirTexto } from './dialogos';
import './base.css';

const ALTO_TITULOS = 34;
const ALTO_RENGLON = 38;
const igualar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const ordenar = (lista) => [...lista].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

// cuántos renglones caben en la caja de la tabla
function useRenglones() {
  const [caja, setCaja] = useState(null);
  const [n, setN] = useState(8);
  const medir = useCallback(() => {
    if (caja) setN(Math.max(3, Math.floor((caja.clientHeight - ALTO_TITULOS) / ALTO_RENGLON)));
  }, [caja]);
  useEffect(() => {
    medir();
    if (!caja || !window.ResizeObserver) return undefined;
    const observador = new ResizeObserver(medir);
    observador.observe(caja);
    return () => observador.disconnect();
  }, [caja, medir]);
  return [setCaja, n];
}

export default function ListaEditable({ titulo, ayuda, columna, valores, onChange, placeholder, vacio }) {
  const [nuevo, setNuevo] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [reciente, setReciente] = useState('');
  const [nota, setNota] = useState('');
  const [refCaja, porPagina] = useRenglones();

  const orden = ordenar(valores);
  const filtrados = orden.filter((v) => igualar(v).includes(igualar(busqueda)));
  const paginas = Math.max(1, Math.ceil(filtrados.length / porPagina));
  const actual = Math.min(pagina, paginas);
  const desde = (actual - 1) * porPagina;
  const visibles = filtrados.slice(desde, desde + porPagina);

  const existe = (texto, salvo) => valores.some((v) => v !== salvo && igualar(v) === igualar(texto));
  // salta a la página donde quedó y lo resalta
  const mostrar = (texto, lista) => {
    setBusqueda('');
    setReciente(texto);
    setPagina(Math.floor(ordenar(lista).indexOf(texto) / porPagina) + 1);
  };

  const agregar = (textos) => {
    const vistos = new Set(valores.map(igualar));
    const nuevos = [];
    let repetidos = 0;
    textos.map((t) => t.trim()).filter(Boolean).forEach((t) => {
      if (vistos.has(igualar(t))) { repetidos += 1; return; }
      vistos.add(igualar(t));
      nuevos.push(t);
    });
    setNota(repetidos ? `${repetidos === 1 ? 'Ese ya estaba' : `${repetidos} ya estaban`} en la lista.` : '');
    if (!nuevos.length) return; // se conserva lo escrito
    const lista = [...valores, ...nuevos];
    onChange(lista);
    setNuevo('');
    mostrar(nuevos[0], lista);
  };
  const editar = async (v) => {
    const respuesta = (await pedirTexto(`Editar «${v}»:`, v))?.trim();
    if (!respuesta || respuesta === v) return;
    if (existe(respuesta, v)) { setNota(`«${respuesta}» ya está en la lista.`); return; }
    const lista = valores.map((x) => (x === v ? respuesta : x));
    onChange(lista);
    setNota('');
    mostrar(respuesta, lista);
  };
  const eliminar = async (v) => {
    if (await confirmar(`¿Seguro que quiere eliminar «${v}» de la lista?`)) onChange(valores.filter((x) => x !== v));
  };

  return (
    <section className="ui-tarjeta ui-editable">
      <div className="ui-editable-cabeza">
        <div>
          <h3 className="ui-tarjeta-titulo">{titulo}</h3>
          {ayuda && <span className="ui-conteo">{ayuda}</span>}
        </div>
        <span className="ui-editable-total">{valores.length}</span>
      </div>

      <div className="ui-editable-entrada">
        <CampoTexto
          value={nuevo} onChange={(t) => { setNuevo(t); setNota(''); }} placeholder={placeholder} sx={{ flex: 1 }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar([nuevo]); } }}
          onPaste={(e) => {
            const pegado = e.clipboardData.getData('text');
            if (/[\r\n;]/.test(pegado)) { e.preventDefault(); agregar(pegado.split(/[\r\n;]+/)); }
          }}
        />
        <Boton tipo="primario" grande startIcon={<AddIcon />} onClick={() => agregar([nuevo])} disabled={!nuevo.trim()}>Agregar</Boton>
      </div>
      {nota && <span className="ui-conteo">{nota}</span>}
      <Buscador value={busqueda} onChange={(t) => { setBusqueda(t); setPagina(1); }} placeholder="Buscar en la lista…" />

      <div ref={refCaja} className="ui-editable-caja">
        <table className="ui-editable-tabla">
          <colgroup><col style={{ width: 56 }} /><col /><col style={{ width: 96 }} /></colgroup>
          <thead><tr><th>#</th><th>{columna}</th><th /></tr></thead>
          <tbody key={actual} className="ui-renglones">
            {visibles.map((v, i) => (
              <tr key={v} className={v === reciente ? 'reciente' : ''}>
                <td className="ui-conteo">{desde + i + 1}</td>
                <td title={v}>{v}</td>
                <td>
                  <Tooltip title="Editar"><IconButton size="small" className="editar" aria-label={`Editar ${v}`} onClick={() => editar(v)}><EditOutlinedIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
                  <Tooltip title="Eliminar"><IconButton size="small" className="eliminar" aria-label={`Eliminar ${v}`} onClick={() => eliminar(v)}><DeleteOutlineIcon sx={{ fontSize: 17 }} /></IconButton></Tooltip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visibles.length && <div className="ui-editable-vacio">{valores.length ? 'Ninguno coincide.' : vacio}</div>}
      </div>

      <div className="ui-editable-pie">
        <Paginacion compacta total={filtrados.length} pagina={actual} paginas={paginas} porPagina={porPagina} onPagina={setPagina} />
      </div>
    </section>
  );
}
