// Aviso al registrar a alguien que ya se registró hoy: usar ese registro (ahí
// están sus datos generales) o explicar por qué sí hace falta otro.
import React, { useEffect, useState } from 'react';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Ventana from './ui/Ventana';
import CampoTexto from './ui/CampoTexto';
import Boton from './ui/Boton';
import './SelectorCliente.css';
import CheckIcon from '@mui/icons-material/Check';

const hora = (v) => new Date(v).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });

export default function ClienteRepetido({ existentes, rol, onCerrar, onUsar, onOtro }) {
  const [esOtro, setEsOtro] = useState(false);
  const [motivo, setMotivo] = useState('');
  const abierta = !!existentes;
  useEffect(() => { if (abierta) { setEsOtro(false); setMotivo(''); } }, [abierta]);
  const hacenTramites = ['ADMIN', 'ABOGADO', 'ASISTENTE'].includes(String(rol || '').toUpperCase());

  return (
    <Ventana abierta={abierta} onCerrar={onCerrar} Icono={WarningAmberIcon} tono="rojo" titulo="Se registró hace poco" subtitulo="Use ese registro para que el trámite y los generales queden juntos.">
      {(existentes || []).map((c) => (
        <div className="sc-repetido" key={c.id}>
          <strong>{c.nombre}</strong>
          <span>Cliente #{c.id} · {hora(c.hora_llegada)} · {c.motivo || 'Sin motivo'} · {c.abogado}</span>
          <span className={c.generales ? 'bien' : ''}>{c.generales ? <><CheckIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />{`Ya tiene datos generales (${c.generales} persona${c.generales === 1 ? '' : 's'})`}</> : 'Todavía sin datos generales'}</span>
          <div>
            {hacenTramites && c.servicio !== 'Presupuesto' ? (
              <>
                <Boton tipo="primario" onClick={() => onUsar(c, 'protocolito')}>Usar en protocolito</Boton>
                <Boton tipo="borde" onClick={() => onUsar(c, 'Escrituras')}>Usar en escritura</Boton>
              </>
            ) : <Boton tipo="primario" onClick={() => onUsar(c)}>Usar este registro</Boton>}
          </div>
        </div>
      ))}
      {!esOtro ? (
        <Boton tipo="borde" onClick={() => setEsOtro(true)}>Es otra persona u otro trámite</Boton>
      ) : (
        <div className="sc-otro">
          <CampoTexto label="¿Por qué se registra de nuevo?" renglones={2} value={motivo} onChange={setMotivo} helperText="Queda en la bitácora con su nombre." />
          <Boton tipo="peligro" disabled={motivo.trim().length < 5} onClick={() => onOtro(motivo.trim())}>Registrar de todos modos</Boton>
        </div>
      )}
    </Ventana>
  );
}
