// Foto opcional: de la identificación (frente y reverso) o, con `delCliente`, de la persona.
// Con la cámara del equipo (Surface: trasera o frontal) o subiendo un archivo de imagen.
import React, { useCallback, useEffect, useRef, useState } from "react";
import PhotoCameraOutlinedIcon from "@mui/icons-material/PhotoCameraOutlined";

const MAX_BYTES = 10 * 1024 * 1024;

const boton = {
  width: "auto", padding: "10px 16px", borderRadius: 8, border: "1px solid var(--t8)",
  background: "var(--t3)", color: "var(--t8)", fontWeight: 600, cursor: "pointer",
};

export default function FotoIdentificacion({ fotos = [], onChange, delCliente }) {
  const MAX_FOTOS = delCliente ? 1 : 2;
  const [abierta, setAbierta] = useState(false);
  const [camaras, setCamaras] = useState([]);
  const [camaraId, setCamaraId] = useState("");
  const [lista, setLista] = useState(false); // ya hay imagen en el video
  const [error, setError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const nativaRef = useRef(null);
  const turnoRef = useRef(0); // descarta cámaras que terminan de abrir después de cerrar

  const apagar = useCallback(() => {
    turnoRef.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLista(false);
  }, []);

  useEffect(() => apagar, [apagar]);

  // Enciende la cámara elegida (por defecto la trasera) mientras la ventana está abierta
  useEffect(() => {
    if (!abierta) return undefined;
    apagar();
    const turno = turnoRef.current;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...(camaraId ? { deviceId: { exact: camaraId } } : { facingMode: "environment" }),
            width: { ideal: 1920 }, height: { ideal: 1080 },
          },
        });
        if (turno !== turnoRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        // los nombres de las cámaras solo se conocen después de dar permiso
        const equipos = await navigator.mediaDevices.enumerateDevices();
        setCamaras(equipos.filter((d) => d.kind === "videoinput"));
        setError("");
      } catch (e) {
        if (turno !== turnoRef.current) return;
        setError(e?.name === "NotAllowedError"
          ? "No se dio permiso para usar la cámara. Actívalo en el candado de la barra de direcciones."
          : "No se pudo abrir la cámara. Revisa que no la esté usando otra aplicación.");
      }
    })();
    return apagar;
  }, [abierta, camaraId, apagar]);

  // las fotos de la cámara de una tablet pesan de más: se reducen antes de agregarlas
  const reducir = async (file) => {
    try {
      const img = await createImageBitmap(file);
      const escala = Math.min(1, 2200 / Math.max(img.width, img.height));
      if (escala === 1 && file.size <= MAX_BYTES) return file;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      return blob ? new File([blob], `identificacion-${Date.now()}.jpg`, { type: "image/jpeg" }) : file;
    } catch {
      return file;
    }
  };

  const agregar = async (original) => {
    if (!original || fotos.length >= MAX_FOTOS) return;
    const file = await reducir(original);
    if (file.size > MAX_BYTES) { setError("Cada foto debe pesar máximo 10 MB."); return; }
    setError("");
    onChange([...fotos, { file, url: URL.createObjectURL(file) }]);
  };

  const quitar = (i) => {
    URL.revokeObjectURL(fotos[i].url);
    onChange(fotos.filter((_, j) => j !== i));
  };

  const abrirCamara = () => {
    // La cámara dentro de la pantalla solo existe en HTTPS o localhost. En las
    // tablets (http) se abre la cámara del propio equipo.
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError("");
      nativaRef.current?.click();
      return;
    }
    setError("");
    setAbierta(true);
  };

  const cerrar = () => { apagar(); setAbierta(false); };

  const capturar = () => {
    const v = videoRef.current;
    if (!v?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d").drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      agregar(new File([blob], `identificacion-${Date.now()}.jpg`, { type: "image/jpeg" }));
      cerrar();
    }, "image/jpeg", 0.92);
  };

  const cambiarCamara = () => {
    const actual = streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId;
    const i = camaras.findIndex((c) => c.deviceId === actual);
    setLista(false);
    setCamaraId(camaras[(i + 1) % camaras.length].deviceId);
  };

  return (
    <div style={{ marginTop: 16, padding: 16, border: "1px dashed var(--t14)", borderRadius: 10 }}>
      <strong>{delCliente ? "Foto del cliente" : "Foto de identificación"} (opcional)</strong>
      <div style={{ fontSize: 13, color: "var(--t10)", margin: "4px 0 12px" }}>
        {delCliente ? "Una foto de la persona que se está registrando." : "Hasta 2 imágenes, por ejemplo frente y reverso."}
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {fotos.map((f, i) => (
          <div key={f.url} style={{ textAlign: "center" }}>
            <img src={f.url} alt={delCliente ? "Foto del cliente" : `Identificación ${i + 1}`} style={{ width: 220, height: 140, objectFit: "contain", background: "var(--t48)", borderRadius: 8, display: "block" }} />
            <button type="button" style={{ ...boton, borderColor: "#dc2626", color: "#dc2626", marginTop: 6, padding: "6px 12px" }} onClick={() => quitar(i)}>
              Quitar
            </button>
          </div>
        ))}
      </div>

      {fotos.length < MAX_FOTOS && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: fotos.length ? 12 : 0 }}>
          <button type="button" style={{ ...boton, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={abrirCamara}><PhotoCameraOutlinedIcon fontSize="small" /> Tomar foto</button>
          <input
            ref={nativaRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }}
            onChange={(e) => { agregar(e.target.files?.[0]); e.target.value = ""; }}
          />
          <label style={{ ...boton, display: "inline-block", margin: 0 }}>
            Subir imagen
            <input
              type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }}
              onChange={(e) => { agregar(e.target.files?.[0]); e.target.value = ""; }}
            />
          </label>
        </div>
      )}

      {error && <div style={{ color: "#b91c1c", fontSize: 13, marginTop: 10 }}>{error}</div>}

      {abierta && (
        <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.92)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 16 }}>
          <video ref={videoRef} autoPlay playsInline muted onLoadedData={() => setLista(true)} style={{ maxWidth: "100%", maxHeight: "75vh", borderRadius: 10 }} />
          {error && <div style={{ color: "#fecaca", textAlign: "center" }}>{error}</div>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
            <button type="button" style={{ ...boton, background: "var(--t8)", color: "var(--t3)", fontSize: 18 }} onClick={capturar} disabled={!lista}>
              Capturar
            </button>
            {camaras.length > 1 && <button type="button" style={boton} onClick={cambiarCamara}>Cambiar cámara</button>}
            <button type="button" style={boton} onClick={cerrar}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
