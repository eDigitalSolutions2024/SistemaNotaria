import React, { useEffect, useRef, useState } from "react";

import EventOutlinedIcon from "@mui/icons-material/EventOutlined";
import { Checkbox, Chip, FormControlLabel, Switch } from "@mui/material";
import Boton from "./ui/Boton";
import Calendario from "./ui/Calendario";
import CampoTexto from "./ui/CampoTexto";
import Nota from "./ui/Nota";
import Selector from "./ui/Selector";
import Ventana from "./ui/Ventana";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SHOW_AS = [
  { v: "busy", t: "Ocupada" },
  { v: "free", t: "Libre" },
  { v: "tentative", t: "Provisional" },
  { v: "oof", t: "Fuera de la oficina" },
  { v: "workingElsewhere", t: "Trabajando en otro lugar" },
];

const REMINDERS = [
  { v: "none", t: "Sin recordatorio" },
  { v: "0", t: "Al inicio" },
  { v: "5", t: "5 minutos antes" },
  { v: "15", t: "15 minutos antes" },
  { v: "30", t: "30 minutos antes" },
  { v: "60", t: "1 hora antes" },
  { v: "1440", t: "1 día antes" },
];

const pad = (n) => String(n).padStart(2, "0");
const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Suma minutos a (fecha "YYYY-MM-DD", hora "HH:mm") y devuelve [fecha, hora]
function addMinutes(dateStr, timeStr, mins) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const dt = new Date(y, m - 1, d, hh, mm + mins);
  return [toDateStr(dt), toTimeStr(dt)];
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return toDateStr(new Date(y, m - 1, d + days));
}

const palabrasDe = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter((x) => x.length > 2 && x !== "lic");
// "Gabriela Villalba" es la misma persona que "LIC GABRIELA VILLALBA"
function mismaPersona(calendario, abogado) {
  const a = palabrasDe(calendario);
  const b = palabrasDe(abogado);
  return a.length > 1 && a.every((x) => b.includes(x));
}

// Valores iniciales: a partir de lo que se seleccionó en el calendario (o ahora)
function buildInitial(initial) {
  const now = new Date();
  now.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0);
  const s = initial?.start ? new Date(initial.start) : now;
  const allDay = !!initial?.allDay;

  if (allDay) {
    const sd = toDateStr(s);
    // FullCalendar entrega el fin de eventos de día completo como exclusivo
    const e = initial?.end ? new Date(new Date(initial.end).getTime() - 24 * 3600 * 1000) : s;
    const ed = toDateStr(e) < sd ? sd : toDateStr(e);
    return { allDay: true, startDate: sd, startTime: "09:00", endDate: ed, endTime: "09:30" };
  }

  // Un clic en la vista mes llega sin hora: se propone 9:00 – 9:30
  const hasTime = initial?.start && !(s.getHours() === 0 && s.getMinutes() === 0);
  const sd = toDateStr(s);
  const st = hasTime || !initial?.start ? toTimeStr(s) : "09:00";
  let [ed, et] = addMinutes(sd, st, 30);
  if (initial?.end && hasTime) {
    const e = new Date(initial.end);
    ed = toDateStr(e);
    et = toTimeStr(e);
  }
  return { allDay: false, startDate: sd, startTime: st, endDate: ed, endTime: et };
}

export default function NuevoEventoModal({
  open,
  onClose,
  onCreated,
  initial,
  calendars, // [{ id, name, color }] solo los editables
  apiBase,
  getJwt,
  account,
}) {
  const titleRef = useRef(null);

  const [form, setForm] = useState(null);
  const [attendeeInput, setAttendeeInput] = useState("");
  const [categories, setCategories] = useState([]);
  const [salas, setSalas] = useState(null); // null = el servidor no maneja salas
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Reinicia el formulario cada vez que se abre
  useEffect(() => {
    if (!open) return;
    const d = buildInitial(initial);
    setForm({
      // si hay un calendario con el nombre de quien atiende, se propone ese
      calendarId: calendars.find((c) => mismaPersona(c.name, initial?.atiende))?.id || calendars[0]?.id || "primary",
      subject: initial?.subject || "",
      attendees: [],
      ...d,
      location: "",
      teams: false,
      body: initial?.body || "",
      showAs: "busy",
      reminder: "15",
      cats: [],
      isPrivate: false,
      salaId: null, // hay que decidirlo: una sala o «Sin sala»
    });
    setAttendeeInput("");
    setError("");
    setSaving(false);
    setTimeout(() => titleRef.current?.focus(), 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Categorías de Outlook (opcional)
  useEffect(() => {
    if (!open) return;
    let cancel = false;
    (async () => {
      try {
        const r = await fetch(`${apiBase}/calendar/categories`, {
          headers: { Authorization: `Bearer ${getJwt()}` },
          credentials: "include",
        });
        if (!r.ok) return;
        const data = await r.json();
        if (!cancel && Array.isArray(data)) setCategories(data);
      } catch {
        /* sin categorías: el formulario sigue funcionando */
      }
    })();
    return () => {
      cancel = true;
    };
  }, [open, apiBase, getJwt]);

  // Salas libres en el horario elegido
  const inicioSala = form && !form.allDay ? `${form.startDate}T${form.startTime}` : "";
  const finSala = form && !form.allDay ? `${form.endDate}T${form.endTime}` : "";
  useEffect(() => {
    if (!open || !inicioSala || finSala <= inicioSala) { setSalas(null); return undefined; }
    let cancel = false;
    fetch(`${apiBase}/salas/disponibles?inicio=${inicioSala}&fin=${finSala}`, { headers: { Authorization: `Bearer ${getJwt()}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancel) return;
        const lista = Array.isArray(data) ? data : null;
        setSalas(lista);
        // si la sala elegida dejó de estar libre, se vuelve a pedir
        setForm((f) => (f?.salaId && lista && !lista.some((s) => s._id === f.salaId && s.libre) ? { ...f, salaId: null } : f));
      })
      .catch(() => { if (!cancel) setSalas(null); });
    return () => { cancel = true; };
  }, [open, inicioSala, finSala, apiBase, getJwt]);

  if (!form) return null;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  function commitAttendees(raw) {
    const parts = String(raw)
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return true;
    const bad = parts.filter((p) => !EMAIL_RE.test(p));
    const good = parts.filter((p) => EMAIL_RE.test(p));
    setForm((f) => ({
      ...f,
      attendees: Array.from(new Set([...f.attendees, ...good.map((g) => g.toLowerCase())])),
    }));
    setAttendeeInput(bad.join(" "));
    if (bad.length) {
      setError(`Correo no válido: ${bad.join(", ")}`);
      return false;
    }
    setError("");
    return true;
  }

  function onStartChange(patch) {
    // Mantiene la duración al mover el inicio
    const next = { ...form, ...patch };
    if (!next.allDay) {
      const oldStart = new Date(`${form.startDate}T${form.startTime}:00`);
      const oldEnd = new Date(`${form.endDate}T${form.endTime}:00`);
      const dur = Math.max(5, Math.round((oldEnd - oldStart) / 60000)) || 30;
      const [ed, et] = addMinutes(next.startDate, next.startTime, dur);
      next.endDate = ed;
      next.endTime = et;
    } else if (next.endDate < next.startDate) {
      next.endDate = next.startDate;
    }
    setForm(next);
  }

  async function save(e) {
    e?.preventDefault();
    if (saving) return;

    // Si quedó un correo escrito sin confirmar, se agrega antes de guardar
    if (attendeeInput.trim() && !commitAttendees(attendeeInput)) return;

    const subject = form.subject.trim();
    if (!subject) {
      setError("Agrega un título.");
      titleRef.current?.focus();
      return;
    }

    let start;
    let end;
    if (form.allDay) {
      start = `${form.startDate}T00:00:00`;
      end = `${addDays(form.endDate, 1)}T00:00:00`;
    } else {
      start = `${form.startDate}T${form.startTime}:00`;
      end = `${form.endDate}T${form.endTime}:00`;
    }
    if (new Date(end) <= new Date(start)) {
      setError("La hora de fin debe ser posterior al inicio.");
      return;
    }

    if (salas && !form.allDay && form.salaId === null) {
      setError("Elija la sala o «Sin sala».");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const resp = await fetch(`${apiBase}/calendar/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getJwt()}`,
        },
        credentials: "include",
        body: JSON.stringify({
          calendarId: form.calendarId,
          subject,
          start,
          end,
          isAllDay: form.allDay,
          attendees: form.attendees,
          location: form.location,
          body: form.body,
          showAs: form.showAs,
          reminderMinutes: form.reminder === "none" ? null : Number(form.reminder),
          categories: form.cats,
          isPrivate: form.isPrivate,
          isOnlineMeeting: form.teams,
          accountHint: account || "",
          salaId: salas && !form.allDay ? form.salaId || "" : "",
          atiendeId: initial?.atiendeId ?? null,
        }),
      });
      if (!resp.ok) {
        let msg = "";
        try {
          const j = await resp.json();
          msg =
            j?.detalle?.error?.message ||
            j?.detalle?.error_description ||
            j?.mensaje ||
            "";
        } catch {
          /* sin detalle */
        }
        throw new Error(msg || `Error ${resp.status}`);
      }
      onCreated?.({ fecha: form.startDate });
      onClose();
    } catch (err) {
      console.error(err);
      setError(`No se pudo crear la cita. ${String(err.message || "").slice(0, 250)}`);
      setSaving(false);
    }
  }

  return (
    <Ventana
      abierta={open} onCerrar={() => !saving && onClose()} ancho="md" Icono={EventOutlinedIcon}
      titulo="Nuevo evento" subtitulo="Se guarda en el calendario de Outlook."
      acciones={<Boton tipo="primario" onClick={save} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</Boton>}
    >
      <form className="evento-forma" onSubmit={save}>
        <div className="evento-columna">
          <CampoTexto label="Título" placeholder="Agregar título" value={form.subject} onChange={(v) => set({ subject: v })} inputRef={titleRef} inputProps={{ "aria-label": "Título", maxLength: 255 }} />

          <Selector
            label="Calendario" sx={{ width: "100%" }} value={form.calendarId} onChange={(v) => set({ calendarId: v })}
            opciones={calendars.map((c) => ({ valor: c.id, texto: c.name }))}
          />

          <div className="evento-horario">
            <Calendario label="Inicio" value={form.startDate} onChange={(v) => v && onStartChange({ startDate: v })} sx={{ width: "100%" }} />
            <CampoTexto label="Hora" type="time" value={form.startTime} disabled={form.allDay} onChange={(v) => v && onStartChange({ startTime: v })} inputProps={{ "aria-label": "Hora de inicio", step: 900 }} />
            <Calendario label="Fin" min={form.startDate} value={form.endDate} onChange={(v) => v && set({ endDate: v })} sx={{ width: "100%" }} />
            <CampoTexto label="Hora" type="time" value={form.endTime} disabled={form.allDay} onChange={(v) => v && set({ endTime: v })} inputProps={{ "aria-label": "Hora de fin", step: 900 }} />
          </div>

          {salas && (
            <div>
              <Selector
                label="Sala *" sx={{ width: "100%" }} placeholder="Elija una sala libre"
                value={form.salaId} onChange={(v) => set({ salaId: v })}
                opciones={[{ valor: "", texto: "Sin sala" }, ...salas.filter((s) => s.libre).map((s) => ({ valor: s._id, texto: s.nombre }))]}
              />
              {salas.some((s) => !s.libre) && (
                <small className="evento-ocupadas">{salas.filter((s) => !s.libre).map((s) => `${s.nombre}: ${s.ocupadaPor}`).join(" · ")}</small>
              )}
            </div>
          )}

          <div className="evento-opciones">
            <FormControlLabel control={<Checkbox size="small" checked={form.allDay} onChange={(e) => set({ allDay: e.target.checked })} />} label="Todo el día" />
            <FormControlLabel control={<Switch size="small" checked={form.teams} onChange={(e) => set({ teams: e.target.checked })} />} label="Reunión de Teams" />
          </div>

          <div className="evento-dos">
            <Selector label="Mostrar como" sx={{ width: "100%" }} value={form.showAs} onChange={(v) => set({ showAs: v })} opciones={SHOW_AS.map((o) => ({ valor: o.v, texto: o.t }))} />
            <Selector label="Recordatorio" sx={{ width: "100%" }} value={form.reminder} onChange={(v) => set({ reminder: v })} opciones={REMINDERS.map((o) => ({ valor: o.v, texto: o.t }))} />
          </div>

          <FormControlLabel className="evento-privado" control={<Checkbox size="small" checked={form.isPrivate} onChange={(e) => set({ isPrivate: e.target.checked })} />} label="Privado (los demás solo verán que estás ocupado)" />
        </div>

        <div className="evento-columna">
          <div>
            <CampoTexto
              label="Asistentes" placeholder="Correo y Enter" value={attendeeInput} onChange={setAttendeeInput}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "," || e.key === ";" || e.key === " ") {
                  if (attendeeInput.trim()) {
                    e.preventDefault();
                    commitAttendees(attendeeInput);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                  }
                } else if (e.key === "Backspace" && !attendeeInput && form.attendees.length) {
                  set({ attendees: form.attendees.slice(0, -1) });
                }
              }}
              onBlur={() => attendeeInput.trim() && commitAttendees(attendeeInput)}
              inputProps={{ "aria-label": "Asistentes", inputMode: "email", "data-sin-mayusculas": true }}
            />
            {form.attendees.length > 0 && (
              <div className="evento-etiquetas">
                {form.attendees.map((x) => <Chip key={x} size="small" label={x} onDelete={() => set({ attendees: form.attendees.filter((y) => y !== x) })} />)}
              </div>
            )}
          </div>

          <CampoTexto label="Ubicación" placeholder="Buscar una ubicación" value={form.location} onChange={(v) => set({ location: v })} inputProps={{ "aria-label": "Ubicación", maxLength: 255 }} />

          <CampoTexto label="Descripción" placeholder="Detalles de la cita (asunto, documentos, notas)" renglones={categories.length ? 5 : 8} value={form.body} onChange={(v) => set({ body: v })} />

          {categories.length > 0 && (
            <div>
              <span className="ui-campo-nombre">Categorías</span>
              <div className="evento-etiquetas">
                {categories.map((c) => {
                  const on = form.cats.includes(c.name);
                  return (
                    <button
                      type="button" key={c.name} className={`cal-cat${on ? " cal-cat--on" : ""}`} style={{ "--cat": c.color || "var(--t13)" }} aria-pressed={on}
                      onClick={() => set({ cats: on ? form.cats.filter((x) => x !== c.name) : [...form.cats, c.name] })}
                    >
                      <i />
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {error ? <div className="evento-error"><Nota tono="error">{error}</Nota></div> : null}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Ventana>
  );
}
