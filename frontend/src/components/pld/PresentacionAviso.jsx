// src/components/pld/PresentacionAviso.jsx
// XML, acuse e historial de un aviso, abiertos desde Expedientes digitales.
// Usa las mismas pantallas del expediente PLD.
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle, Button, LinearProgress, Tab, Tabs } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { useAuth } from '../../auth/AuthContext';
import { listarCatalogo, obtenerAviso } from './pldApi';
import { TIPOS_FEP_SOPORTADOS, catalogosNecesarios, puedePresentarPLD, evaluarCompletitud } from './pldHelpers';
import pldTheme from './pldTheme';
import GenerarXMLTab from './tabs/GenerarXMLTab';
import AcuseSATTab from './tabs/AcuseSATTab';
import HistorialTab from './tabs/HistorialTab';

export default function PresentacionAviso({ avisoId, titulo, pasoInicial = 'xml', onClose }) {
  const { user } = useAuth();
  const puedeGenerar = puedePresentarPLD([user?.role, user?.rol].filter(Boolean).map((r) => String(r).toUpperCase()));
  const [aviso, setAviso] = useState(null);
  const [catalogos, setCatalogos] = useState({});
  const [paso, setPaso] = useState(pasoInicial);
  const [error, setError] = useState('');
  const [falta, setFalta] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const a = await obtenerAviso(avisoId);
        const ids = TIPOS_FEP_SOPORTADOS.includes(a.tipoFEP) ? catalogosNecesarios(a.tipoFEP) : ['pais_iso'];
        const lista = await Promise.all(ids.map((id) => listarCatalogo(id).catch(() => ({ catalogoId: id, valores: [] }))));
        if (!vivo) return;
        setCatalogos(Object.fromEntries(ids.map((id, i) => [id, lista[i]])));
        setAviso(a);
      } catch (e) {
        if (vivo) setError(e?.response?.data?.mensaje || 'No se pudo abrir el aviso.');
      }
    })();
    return () => { vivo = false; };
  }, [avisoId]);

  const completitud = useMemo(() => (aviso
    ? evaluarCompletitud({ tipoFEP: aviso.tipoFEP, comparecientes: aviso.comparecientes || [], datosActividad: aviso.datosActividad || {}, catalogos })
    : null), [aviso, catalogos]);

  return (
    <ThemeProvider theme={pldTheme}>
      <Dialog open onClose={onClose} maxWidth="md" fullWidth>
        <DialogTitle>{titulo}</DialogTitle>
        <DialogContent>
          {error && <Alert severity="error">{error}</Alert>}
          {!aviso && !error && <LinearProgress />}
          {aviso && (
            <>
              <Tabs value={paso} onChange={(_, v) => setPaso(v)} sx={{ mb: 2 }}>
                <Tab value="xml" label="XML" />
                <Tab value="acuse" label="Acuse" />
                <Tab value="historial" label="Historial" />
              </Tabs>
              {falta && paso === 'xml' && (
                <Alert severity="warning" sx={{ mb: 1 }}>
                  <strong>Falta lo siguiente.</strong> Los datos del aviso se completan en Escrituras, en el expediente PLD de esa escritura.
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {completitud.items.map((i) => <li key={i.texto}>{i.texto}</li>)}
                  </ul>
                </Alert>
              )}
              <div key={paso} className="anim-subseccion">
              {paso === 'xml' && <GenerarXMLTab aviso={aviso} completitud={completitud} puedeGenerar={puedeGenerar} onIrA={() => setFalta(true)} onGuardado={setAviso} />}
              {paso === 'acuse' && <AcuseSATTab aviso={aviso} puedeGenerar={puedeGenerar} onGuardado={setAviso} />}
              {paso === 'historial' && <HistorialTab historialEstados={aviso.historialEstados} />}
              </div>
            </>
          )}
        </DialogContent>
        <DialogActions><Button onClick={onClose}>Cerrar</Button></DialogActions>
      </Dialog>
    </ThemeProvider>
  );
}
