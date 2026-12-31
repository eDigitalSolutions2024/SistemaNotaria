// Botón "¿Cómo se hace?": muestra solo lo de la sección en la que se está y,
// al elegir una tarea, la va guiando paso a paso señalando en la pantalla.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconButton, Popover } from '@mui/material';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import CloseIcon from '@mui/icons-material/Close';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import SwapHorizIcon from '@mui/icons-material/SwapHoriz';

import Boton from '../ui/Boton';
import guiaPara from './guias';
import { abrirLista, avisoPendiente, buscarObjetivo, cargando, estaDetras, listaDe, paraAbrir, valorDe, ventanasAbiertas, visible } from './senalar';

import './ayuda.css';

// pasos en los que la persona escoge algo: la guía abre la lista y espera
const ESCOGER = /^(elija|busque|seleccione|d[eé] doble clic)/i;

export default function AyudaPasoAPaso({ rol, seccion }) {
  const r = String(rol || '').toUpperCase();
  const esAdmin = r === 'ADMIN';
  const [ancla, setAncla] = useState(null);
  const [vista, setVista] = useState('A'); // solo el administrador elige cuál ver
  const [verAvisos, setVerAvisos] = useState(false);
  const [guia, setGuia] = useState(null); // { titulo, pasos, nota, i }
  const [izquierda, setIzquierda] = useState(false);
  const [marco, setMarco] = useState(null); // dónde está lo que se señala
  const objetivo = useRef(null);
  const [fin, setFin] = useState(false); // ya recorrió todos los pasos
  const [esperando, setEsperando] = useState(false); // abrió una lista y aguarda la elección
  const [estorbo, setEstorbo] = useState(''); // por qué no se puede señalar el paso
  const llevando = useRef(false); // la propia guía está cambiando de sección

  const perfil = esAdmin ? vista : (r === 'ABOGADO' || r === 'ASISTENTE' ? 'A' : 'R');
  const actual = seccion?.startsWith('gm:') ? 'gestiones' : seccion;
  // quien solo captura generales ve esa pantalla aunque la sección diga otra cosa
  const mia = guiaPara(perfil).find((s) => s.id === (r === 'PROTOCOLITO' ? 'registrar-generales' : actual));

  // al cambiar de sección se cierra, salvo que sea la guía la que lo lleva
  useEffect(() => {
    if (llevando.current) { llevando.current = false; return; }
    setGuia(null); setAncla(null);
  }, [seccion]);

  // Señala en pantalla lo que pide el paso, lo sigue si la pantalla cambia y,
  // si es una pestaña, una ventana o una lista, la abre sola.
  // cada paso: [qué hacer, qué señalar, explicación, { ir: sección, hasta: selector }]
  const [paso = '', senal = '-', detalle, extra] = guia ? guia.pasos[guia.i] : [];
  const indice = guia ? guia.i : -1;
  const hechos = useRef(new Set()); // pasos que ya abrió o avanzó: no los repite al volver atrás

  const avanzar = () => setGuia((g) => {
    if (!g) return g;
    if (g.i >= g.pasos.length - 1) { setFin(true); return g; }
    return { ...g, i: g.i + 1 };
  });

  useEffect(() => {
    setEsperando(false);
    setEstorbo('');
    if (!paso || fin) { setMarco(null); return undefined; }
    if (extra?.ir && extra.ir !== seccion) {
      llevando.current = true;
      window.dispatchEvent(new CustomEvent('ir-seccion', { detail: extra.ir }));
    }
    const objetivos = senal === '-' ? [] : senal.split('|');
    const esperas = [];
    const luego = (fn, ms) => esperas.push(setTimeout(fn, ms));
    let anterior = null;
    let antes = null; // ventanas que había al abrir la de elegir
    let lista = null; // lista desplegable abierta, y lo que decía
    let decia = '';
    let perdido = 0;

    const ubicar = () => {
      // un aviso emergente tapa todo: primero hay que cerrarlo
      const aviso = avisoPendiente();
      // con la ventana de clientes abierta, se señala la lista de clientes
      const clientes = /cliente/i.test(paso) ? document.querySelector('.sc-lista') : null;
      const el = aviso || clientes || buscarObjetivo(objetivos);
      objetivo.current = aviso ? null : el;

      if (antes !== null && ventanasAbiertas() <= antes) { antes = null; setEsperando(false); luego(avanzar, 500); }
      if (lista && valorDe(lista) !== decia && lista.getAttribute('aria-expanded') !== 'true') { lista = null; setEsperando(false); luego(avanzar, 500); }
      if (!aviso && extra?.hasta && !hechos.current.has(indice) && [...document.querySelectorAll(extra.hasta)].some(visible)) {
        hechos.current.add(indice);
        luego(avanzar, 800);
      }

      perdido = el || !objetivos.length ? 0 : perdido + 1;
      if (aviso) setEstorbo(`Primero lea el aviso que salió y presione «${aviso.textContent.trim()}».`);
      else if (perdido > 8 && cargando()) setEstorbo('Espere un momento: todavía está cargando.');
      else if (perdido > 8) setEstorbo(estaDetras(objetivos) ? 'Cierre la ventana que está abierta para seguir.' : 'No lo veo en pantalla: revise el paso anterior. Si en este caso no aplica, presione «Siguiente».');
      else if (el) setEstorbo('');

      if (!el) { setMarco(null); return; }
      if (el !== anterior) {
        anterior = el;
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        const boton = aviso ? null : paraAbrir(el);
        const campo = !aviso && ESCOGER.test(paso) ? listaDe(el) : null;
        if ((boton || campo) && !hechos.current.has(indice)) {
          luego(() => {
            if (hechos.current.has(indice)) return;
            hechos.current.add(indice);
            if (campo) { decia = valorDe(campo); lista = campo; setEsperando(true); abrirLista(campo); return; }
            const habia = ventanasAbiertas();
            boton.click();
            if (ESCOGER.test(paso)) { setEsperando(true); luego(() => { if (ventanasAbiertas() > habia) antes = habia; }, 600); }
            else luego(avanzar, 1100);
          }, 900);
        }
      }
      const r = el.getBoundingClientRect();
      setMarco({ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 });
    };
    ubicar();
    const reloj = setInterval(ubicar, 250);
    return () => { clearInterval(reloj); esperas.forEach(clearTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indice, paso, fin]);

  // si la persona toca el botón señalado, pasa sola al siguiente paso
  useEffect(() => {
    if (!guia || fin) return undefined;
    let espera;
    const alTocar = (e) => {
      const el = objetivo.current;
      if (e.isTrusted && el?.matches('button, [role="button"], [role="tab"]') && el.contains(e.target)) {
        // si ese botón lleva a otra sección («Generar recibo»), la guía se va con él
        llevando.current = true;
        // (no se cancela al avanzar de paso: si no cambia de sección hay que soltarlo)
        setTimeout(() => { llevando.current = false; }, 1500);
        espera = setTimeout(avanzar, 600);
      }
    };
    document.addEventListener('click', alTocar, true);
    return () => { document.removeEventListener('click', alTocar, true); clearTimeout(espera); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guia, fin]);

  if (!mia && !esAdmin && !guia) return null;

  const empezar = (t) => {
    hechos.current = new Set();
    setFin(false);
    setGuia({ titulo: t.t, pasos: t.p, nota: t.n, i: 0 });
    setAncla(null);
  };

  return (
    <>
      <button type="button" className="ayu-boton" onClick={(e) => { setVerAvisos(false); setAncla(e.currentTarget); }} title="Ayuda de esta pantalla">
        <HelpOutlineIcon fontSize="small" />
        <span>¿Cómo se hace?</span>
      </button>

      <Popover
        open={!!ancla} anchorEl={ancla} onClose={() => setAncla(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { width: 'min(360px, calc(100vw - 24px))', mt: 1, borderRadius: '14px' } }}
      >
        <div className="ayu-menu">
          <h2>{mia ? mia.nombre : 'Sin guía en esta pantalla'}</h2>
          {mia && (
            <>
              <p>¿Qué quiere hacer? Elija y la voy guiando.</p>
              <ul>
                {mia.tareas.map((t) => (
                  <li key={t.t}>
                    <button type="button" onClick={() => empezar(t)}><span>{t.t}</span><ChevronRightIcon fontSize="small" /></button>
                  </li>
                ))}
              </ul>
              {mia.avisos.length > 0 && (
                <button type="button" className="ayu-enlace" onClick={() => setVerAvisos((v) => !v)}>
                  <WarningAmberIcon fontSize="small" />{verAvisos ? 'Ocultar avisos' : 'Me salió un aviso'}
                </button>
              )}
              {verAvisos && mia.avisos.map((a) => (
                <div key={a.dice} className="ayu-aviso"><div><b>{a.dice}</b><p>{a.hacer}</p></div></div>
              ))}
            </>
          )}
          {esAdmin && (
            <button type="button" className="ayu-enlace" onClick={() => setVista((v) => (v === 'A' ? 'R' : 'A'))}>
              <SwapHorizIcon fontSize="small" />Viendo: {perfil === 'A' ? 'abogados y asistentes' : 'recepción'} (cambiar)
            </button>
          )}
        </div>
      </Popover>

      {guia && createPortal(
        <>
          {marco && <div className="ayu-marco" style={marco} aria-hidden="true" />}
          {/* queda encima de las ventanas para seguir los pasos mientras se captura */}
          <div className={`ayu-guia${izquierda ? ' izquierda' : ''}`} role="dialog" aria-label="Guía paso a paso">
            <header>
              <strong>{guia.titulo}</strong>
              <IconButton size="small" aria-label="Pasar al otro lado" title="Pasar al otro lado" onClick={() => setIzquierda((v) => !v)}><SwapHorizIcon fontSize="small" /></IconButton>
              <IconButton size="small" aria-label="Cerrar guía" title="Cerrar guía" onClick={() => setGuia(null)}><CloseIcon fontSize="small" /></IconButton>
            </header>
            {fin ? (
              <>
                <p className="ayu-listo"><CheckCircleIcon />Listo, terminó esta guía.</p>
                {guia.nota && <p className="ayu-nota"><InfoOutlinedIcon fontSize="small" />{guia.nota}</p>}
                <footer>
                  <Boton tipo="borde" onClick={() => { setGuia(null); setVerAvisos(false); setAncla(document.querySelector('.ayu-boton')); }}>Ver otra tarea</Boton>
                  <Boton tipo="primario" onClick={() => setGuia(null)}>Cerrar</Boton>
                </footer>
              </>
            ) : (
              <>
                <span className="ayu-cuenta">Paso {guia.i + 1} de {guia.pasos.length}</span>
                <div className="ayu-barra"><i style={{ width: `${((guia.i + 1) / guia.pasos.length) * 100}%` }} /></div>
                <p aria-live="polite">{paso}</p>
                {detalle && <p className="ayu-detalle">{detalle}</p>}
                {esperando && <p className="ayu-nota"><InfoOutlinedIcon fontSize="small" />Le abrí la lista: elija y seguimos.</p>}
                {estorbo && <p className="ayu-nota ayu-estorbo"><WarningAmberIcon fontSize="small" />{estorbo}</p>}
                {guia.nota && guia.i === guia.pasos.length - 1 && <p className="ayu-nota"><InfoOutlinedIcon fontSize="small" />{guia.nota}</p>}
                <footer>
                  <Boton tipo="borde" startIcon={<ArrowBackIcon />} disabled={guia.i === 0} onClick={() => setGuia({ ...guia, i: guia.i - 1 })}>Atrás</Boton>
                  <Boton tipo="primario" endIcon={guia.i < guia.pasos.length - 1 ? <ArrowForwardIcon /> : null} onClick={avanzar}>
                    {guia.i < guia.pasos.length - 1 ? 'Siguiente' : 'Terminar'}
                  </Boton>
                </footer>
              </>
            )}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
