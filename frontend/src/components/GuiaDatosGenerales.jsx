// frontend/src/components/GuiaDatosGenerales.jsx
// Recorrido guiado para llenar los datos generales, pensado para clientes que
// no están acostumbrados a la computadora (letra grande, un dato a la vez,
// lectura en voz alta).
//
// Los pasos se leen del propio formulario cada vez que se avanza, así que se
// adaptan solos a lo que se vaya eligiendo (casado, persona moral, extranjero,
// varias personas). El texto de ayuda se busca por la etiqueta del campo.
import React, { useCallback, useEffect, useRef, useState } from "react";
import "../css/GuiaDatosGenerales.css";
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import CloseIcon from '@mui/icons-material/Close';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';

const AYUDA = {
  "Cliente": "Busque su nombre en la lista. Puede escribir las primeras letras. Si no aparece, pida ayuda en recepción.",
  "Tipo de acto u operación": "Es el trámite que viene a hacer. Toque el cuadro y elíjalo. Si es un poder, fíjese si es «Poder revocable» o «Poder irrevocable». Si no está en la lista, toque «Otro (escribirlo)». Si no lo sabe, pregunte a su abogado.",
  "Tipo de persona": "Si el trámite es a su nombre, deje «Persona física». «Persona moral» es para empresas o asociaciones. «Fideicomiso» solo si el trámite es a nombre de un fideicomiso.",
  "Condición de estancia en México": "Si es extranjero: «Residente» si tiene residencia temporal o permanente; «Visitante» si está de paso, como turista o con otro permiso.",
  "Rol en el trámite": "Toque el botón que dice cuál es su papel; el elegido se pinta. En un poder: el Poderdante es quien otorga el poder, es decir, quien da a otra persona la autorización para actuar en su nombre. El Apoderado es quien recibe ese poder y actúa en nombre del poderdante. Si no está seguro, pregunte a su abogado.",
  "Nombre(s)": "Escriba solo su nombre o nombres, sin apellidos, como aparecen en su identificación. Ejemplo: María Guadalupe.",
  "Primer apellido": "Su apellido paterno. Ejemplo: Hernández.",
  "Segundo apellido": "Su apellido materno. Si no tiene, déjelo en blanco.",
  "Fecha de nacimiento": "El día, mes y año en que nació. Puede escribir los números. Ejemplo: 05/08/1950.",
  "País de nacimiento": "El país donde nació. Si nació en México, déjelo como está.",
  "País de nacionalidad": "El país del que es ciudadano. Si es mexicano, déjelo como está.",
  "Estado de nacimiento": "El estado donde nació. Haga clic en el cuadro, escriba las primeras letras y elíjalo de la lista.",
  "Estado o provincia de nacimiento": "El estado o provincia donde nació.",
  "Ciudad o municipio de nacimiento": "La ciudad o municipio donde nació. Si no aparece en la lista, escríbalo y elija «Usar».",
  "Ciudad de nacimiento": "La ciudad donde nació.",
  "Actividad u ocupación": "A qué se dedica. Toque el cuadro y elíjalo de la lista; puede escribir las primeras letras para buscarlo. Si no está, toque «Otro (escribirlo)», escríbalo con palabras y presione Enter.",
  "Estado civil": "Elija si es soltero, casado, viudo, divorciado, separado o vive en unión libre.",
  "Con quién se casó": "El nombre completo de su esposo o esposa.",
  "Lugar y fecha": "Dónde y cuándo se casó. Ejemplo: Ciudad Juárez, 15/01/1980.",
  "Régimen": "Viene en su acta de matrimonio: sociedad conyugal o bienes separados. Si no lo sabe, muestre su acta en recepción.",
  "CURP (si cuenta con ella)": "Son 18 letras y números. Viene en su credencial para votar. Si no la tiene, déjelo en blanco.",
  "RFC (si cuenta con él)": "Es su registro ante Hacienda (SAT). Si no lo tiene, déjelo en blanco.",
  "País": "El país donde vive.",
  "Estado": "El estado donde vive.",
  "Municipio o demarcación": "El municipio donde vive. Por ejemplo: Juárez.",
  "Ciudad o población": "La ciudad o pueblo donde vive.",
  "Colonia": "El nombre de su colonia o fraccionamiento. Viene en su recibo de luz o agua.",
  "Código postal": "Son 5 números. Vienen en su recibo de luz o agua.",
  "Calle": "Solo el nombre de la calle donde vive.",
  "Número exterior": "El número de su casa. Si no tiene, escriba S/N.",
  "Número interior": "Número de departamento o interior. Si no aplica, déjelo en blanco.",
  "Teléfono principal": "Un número donde podamos llamarle, con lada. Puede ser el de un familiar.",
  "Teléfono secundario": "Otro número, si lo tiene. Puede dejarlo en blanco.",
  "Correo electrónico (si cuenta con él)": "Su correo de internet. Si no usa correo, déjelo en blanco.",
  "Nombre de la identificación": "El documento que trae para identificarse. Casi siempre es la credencial para votar (INE).",
  "Autoridad que la emite": "Quién le entregó el documento. Normalmente se llena solo.",
  "Número de la identificación": "El número que viene en su identificación. En recepción le pueden indicar cuál es.",
  "El domicilio declarado coincide con el de la identificación (si no, se requiere comprobante)": "Marque el cuadro solo si la dirección que escribió es la misma que aparece en su identificación. Si es distinta, traiga un recibo reciente de luz o agua.",
  "Actúa como apoderado de otra persona (se requiere carta poder o poder notarial)": "Marque el cuadro solo si viene a hacer el trámite en nombre de otra persona. Si es para usted, déjelo sin marcar.",
  "¿Conoce la existencia de un Beneficiario Controlador?": "¿Hay otra persona que en realidad se va a beneficiar o a decidir sobre este trámite, y usted solo aparece en su lugar? Responda con la verdad. Si el trámite es solo para usted, elija «No».",
  "Denominación o razón social": "El nombre oficial de la empresa, como viene en su acta constitutiva.",
  "Fecha de constitución": "La fecha en que se creó la empresa, según su acta.",
  "Actividad, giro u objeto social": "A qué se dedica la empresa.",
};

const INICIO = {
  titulo: "Le ayudamos a llenar sus datos",
  texto: "Iremos un dato a la vez. Tenga a la mano su identificación y un recibo de luz o agua. Presione «Comenzar».",
};

const limpiar = (t) => String(t || "").replace(/\s*\*\s*$/, "").trim();

function leerPaso(el) {
  if (el.matches('button[type="submit"]')) {
    return {
      el,
      titulo: "Guardar",
      texto: "Revise sus datos. Si todo está bien, presione el botón «Guardar datos generales». Si tiene dudas, pida ayuda en recepción.",
      obligatorio: false,
      esGuardar: true,
    };
  }
  const casilla = el.matches("label.pf-casilla");
  const etiqueta = casilla ? el : el.querySelector(":scope > label, :scope > .birthplace-field > label");
  const crudo = (etiqueta?.textContent || "").trim();
  const titulo = limpiar(crudo);
  return {
    el,
    titulo: casilla ? "Marque solo si aplica" : titulo,
    pregunta: casilla ? titulo : "",
    texto: AYUDA[titulo] || "Escriba o elija este dato. Si tiene dudas, pida ayuda en recepción.",
    obligatorio: !casilla && (crudo.endsWith("*") || !!el.querySelector("input[required], select[required]")),
    persona: el.closest(".persona-block")?.querySelector("h3")?.textContent || "",
  };
}

const listarCampos = (raiz) =>
  raiz ? Array.from(raiz.querySelectorAll('.form-group, label.pf-casilla, button[type="submit"]')) : [];

function estaVacio(el) {
  if (el.querySelector(".geo__control, .react-select__control")) {
    return !el.querySelector(".geo__single-value, .react-select__single-value");
  }
  const pastillas = el.querySelectorAll(".rol-pill input");
  if (pastillas.length) return !Array.from(pastillas).some((c) => c.checked);
  const control = el.querySelector("input, select");
  return control ? !String(control.value || "").trim() : false;
}

const puedeHablar = typeof window !== "undefined" && "speechSynthesis" in window;
const callar = () => { if (puedeHablar) window.speechSynthesis.cancel(); };
function hablar(texto) {
  if (!puedeHablar) return;
  callar();
  const voz = new window.SpeechSynthesisUtterance(texto);
  voz.lang = "es-MX";
  voz.rate = 1.35;
  window.speechSynthesis.speak(voz);
}

export default function GuiaDatosGenerales({ formRef }) {
  const [activa, setActiva] = useState(false);
  const [paso, setPaso] = useState(null); // null = bienvenida
  const [avance, setAvance] = useState({ n: 0, total: 0 });
  const [aviso, setAviso] = useState("");
  const [voz, setVoz] = useState(false);
  const indice = useRef(-1);

  const cerrar = useCallback(() => {
    callar();
    setActiva(false);
    setPaso(null);
    setAviso("");
    indice.current = -1;
  }, []);

  const irA = useCallback((i) => {
    const campos = listarCampos(formRef.current);
    if (!campos.length) return;
    const n = Math.max(0, Math.min(i, campos.length - 1));
    indice.current = n;
    setAviso("");
    setAvance({ n: n + 1, total: campos.length });
    setPaso(leerPaso(campos[n]));
  }, [formRef]);

  // posición actual: el campo puede haberse movido si aparecieron otros
  const posicion = () => {
    const i = paso ? listarCampos(formRef.current).indexOf(paso.el) : -1;
    return i >= 0 ? i : indice.current;
  };

  const siguiente = () => {
    if (paso && paso.obligatorio && !aviso && estaVacio(paso.el)) {
      const msg = "Falta este dato y es necesario. Llénelo, o presione «Saltar» para volver después.";
      setAviso(msg);
      if (voz) hablar(msg);
      return;
    }
    irA(posicion() + 1);
  };

  // resaltar, acercar y poner el cursor en el campo
  useEffect(() => {
    const el = paso?.el;
    if (!el) return undefined;
    el.classList.add("guia-activa");
    el.scrollIntoView?.({ behavior: "smooth", block: "start" });
    const control = el.matches("button") ? el : el.querySelector('input:not([type="hidden"]):not([aria-hidden="true"]), select');
    control?.focus({ preventScroll: true });
    return () => el.classList.remove("guia-activa");
  }, [paso]);

  const textoActual = paso
    ? [paso.titulo, paso.pregunta, paso.texto].filter(Boolean).join(". ")
    : `${INICIO.titulo}. ${INICIO.texto}`;

  useEffect(() => {
    if (activa && voz) hablar(textoActual);
  }, [activa, voz, textoActual, paso]);

  // mientras la guía está abierta, Enter avanza en vez de enviar el formulario
  const siguienteRef = useRef(siguiente);
  siguienteRef.current = siguiente;
  useEffect(() => {
    const form = formRef.current;
    if (!activa || !form) return undefined;
    form.classList.add("guia-en-curso");
    const tecla = (e) => {
      if (e.key !== "Enter" || e.target.tagName === "BUTTON") return;
      if (e.target.closest(".ui-lista, .react-select__control")) return; // Enter elige de la lista
      e.preventDefault();
      siguienteRef.current();
    };
    const enviado = () => cerrar();
    form.addEventListener("keydown", tecla);
    form.addEventListener("submit", enviado);
    return () => {
      form.classList.remove("guia-en-curso");
      form.removeEventListener("keydown", tecla);
      form.removeEventListener("submit", enviado);
    };
  }, [activa, formRef, cerrar]);

  useEffect(() => callar, []);

  if (!activa) {
    return (
      <button type="button" className="guia-boton-inicio" onClick={() => setActiva(true)}>
        <HelpOutlineIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />¿Necesita ayuda? Le guiamos paso a paso
      </button>
    );
  }

  return (
    <div className="guia-panel" role="dialog" aria-label="Guía para llenar los datos">
      <div className="guia-cabecera">
        <span>{paso ? `Paso ${avance.n} de ${avance.total}${paso.persona ? ` · ${paso.persona}` : ""}` : "Guía"}</span>
        <button type="button" className="guia-cerrar" onClick={cerrar}><CloseIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Cerrar guía</button>
      </div>
      {paso && (
        <div className="guia-barra"><div style={{ width: `${(avance.n / avance.total) * 100}%` }} /></div>
      )}

      <div aria-live="polite">
        <h3>{paso ? paso.titulo : INICIO.titulo}</h3>
        {paso?.pregunta && <p className="guia-pregunta">{paso.pregunta}</p>}
        <p>{paso ? paso.texto : INICIO.texto}</p>
        {paso && !paso.esGuardar && (
          <p className="guia-nota">{paso.obligatorio ? "Este dato es obligatorio." : "Este dato es opcional."}</p>
        )}
        {aviso && <p className="guia-aviso">{aviso}</p>}
      </div>

      <div className="guia-botones">
        {paso && (
          <button type="button" className="guia-sec" onClick={() => irA(posicion() - 1)} disabled={avance.n <= 1}><ArrowBackIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Atrás</button>
        )}
        {puedeHablar && (
          <button type="button" className="guia-sec" aria-pressed={voz} onClick={() => { if (voz) callar(); setVoz(!voz); }}>
            {voz ? <><VolumeOffIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Quitar voz</> : <><VolumeUpIcon fontSize="inherit" sx={{ verticalAlign: '-2px', mr: 0.5 }} />Leer en voz alta</>}
          </button>
        )}
        {!paso && <button type="button" className="guia-pri" onClick={() => irA(0)}>Comenzar<ArrowForwardIcon fontSize="inherit" sx={{ verticalAlign: '-2px', ml: 0.5 }} /></button>}
        {paso && !paso.esGuardar && (
          <button type="button" className="guia-pri" onClick={siguiente}>{aviso ? "Saltar" : "Siguiente"}<ArrowForwardIcon fontSize="inherit" sx={{ verticalAlign: '-2px', ml: 0.5 }} /></button>
        )}
        {paso?.esGuardar && <button type="button" className="guia-pri" onClick={cerrar}>Terminar guía</button>}
      </div>
    </div>
  );
}
