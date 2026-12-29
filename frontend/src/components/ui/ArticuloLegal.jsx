// components/ui/ArticuloLegal.jsx — etiqueta "Art. …" que al pasar el cursor muestra la parte
// del artículo relacionada con el indicador. Las frases entre comillas son literales del
// Código Penal Federal (Cámara de Diputados, última reforma DOF 13-11-2026).
// OJO: qué parte corresponde a cada indicador es una propuesta; la debe validar la notaría.
import React from 'react';
import { Tooltip } from '@mui/material';
import './base.css';

const DELITOS = { '400 Bis': 'Lavado de dinero', '139 Quáter': 'Financiamiento al terrorismo' };

const MOVER = '«Adquiera, enajene, administre, custodie… deposite, retire, dé o reciba por cualquier motivo, invierta, traspase, transporte o transfiera… recursos, derechos o bienes de cualquier naturaleza», sabiendo que proceden de una actividad ilícita.';
const SIN_PROCEDENCIA = 'Son producto de una actividad ilícita los recursos que «provienen directa o indirectamente, o representan las ganancias derivadas de la comisión de algún delito y no pueda acreditarse su legítima procedencia».';
const APORTAR = '«Ya sea directa o indirectamente, aporte o recaude fondos económicos o recursos de cualquier naturaleza, con conocimiento de que serán destinados para financiar o apoyar actividades de individuos u organizaciones terroristas».';
const EXTRANJERO = '«Para la comisión, en territorio nacional o en el extranjero», de terrorismo y los demás delitos que enlista el artículo.';

// id del indicador -> [parte del artículo, texto, por qué se relaciona]
const PARTES = {
  lav_inmueble_efectivo: ['fracción I', MOVER, 'Comprar o vender un inmueble en efectivo o metales es adquirir y enajenar bienes con recursos sin rastro.'],
  EFECTIVO: ['fracción I', MOVER, 'El efectivo permite dar, recibir y transportar recursos sin dejar rastro de su origen.'],
  METALES: ['fracción I', MOVER, 'Los metales preciosos permiten convertir y transportar valor fuera del sistema financiero.'],
  lav_pep_mexicana: ['definición de actividad ilícita', SIN_PROCEDENCIA, 'En una persona políticamente expuesta se debe poder acreditar de dónde vienen los recursos.'],
  pep_extranjera: ['definición de actividad ilícita', SIN_PROCEDENCIA, 'En una persona políticamente expuesta se debe poder acreditar de dónde vienen los recursos.'],
  lav_regimen: ['fracción I', '«…transporte o transfiera, dentro del territorio nacional, de éste hacia el extranjero o a la inversa, recursos, derechos o bienes».', 'Un régimen fiscal preferente facilita mover recursos fuera del país o traerlos.'],
  ft_acto_extranjero: ['aportación de recursos', APORTAR, 'Estos actos permiten pasar bienes o el control de ellos a un tercero en el extranjero.'],
  ft_lista: ['destino de los recursos', APORTAR, 'La persona aparece en una lista de personas bloqueadas o sancionadas.'],
  ft_gafi: ['en territorio nacional o extranjero', EXTRANJERO, 'El cliente está ligado a un país que el GAFI señala.'],
  ft_pago_pais: ['aportación de recursos', APORTAR, 'El dinero viene de un cliente ligado a un país que el GAFI señala.'],
};

export default function ArticuloLegal({ numero, indicador }) {
  const parte = PARTES[indicador];
  const etiqueta = <span className={`ui-accion${parte ? ' ui-articulo' : ''}`} tabIndex={parte ? 0 : undefined}>Art. {numero}</span>;
  if (!parte) return etiqueta;
  const [donde, texto, porque] = parte;
  return (
    <Tooltip
      arrow placement="top" enterTouchDelay={0} leaveTouchDelay={8000}
      slotProps={{ tooltip: { sx: { maxWidth: 380, p: 0, bgcolor: 'var(--t11)', borderRadius: '12px' } }, arrow: { sx: { color: 'var(--t11)' } } }}
      title={(
        <div className="ui-ley">
          <strong>Art. {numero}, {donde}</strong>
          <small>Código Penal Federal · {DELITOS[numero]}</small>
          <p>{texto}</p>
          <p><b>En este indicador:</b> {porque}</p>
        </div>
      )}
    >
      {etiqueta}
    </Tooltip>
  );
}
