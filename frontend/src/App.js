// src/App.js
import React, { useState } from 'react';
import { AuthProvider, useAuth } from './auth/AuthContext';
import MainPage from './pages/MainPage';
import Login from './components/Login'; // tu Login.jsx en components
import SplashScreen from './components/SplashScreen';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import Dialogos from './components/ui/dialogos';
import Flotantes from './components/ui/flotantes';
import Globos from './components/ui/Globos';
import Transicion from './components/ui/Transicion';
import PaginacionTabla from './components/ui/PaginacionTabla';
import { ventanas } from './components/ui/tema';
import { esES as esTablas } from '@mui/x-data-grid/locales';
import { esES as esBase } from '@mui/material/locale';
import './components/ui/animaciones.css';
import './components/ui/scroll.css';
import './components/ui/mayusculas';
import './css/tema-colores.css';
import './css/tema-cafe.css';
import './css/campos.css';
import './css/login-cafe.css';
import useTema from './components/ui/useTema';

// textos de tablas en español y el mismo pie de página en todas
// DataGrid no traduce el "of" de la paginación
const esPaginas = { components: { MuiDataGrid: { defaultProps: { slots: { pagination: PaginacionTabla }, localeText: { paginationDisplayedRows: ({ from, to, count }) => `${from}–${to} de ${count}` } } }, MuiTablePagination: { defaultProps: { labelDisplayedRows: ({ from, to, count }) => `${from}–${to} de ${count}` } } } };
// azul: los colores de siempre; café: los del logo de la notaría
const palette = {
  primary: { main: '#49352b', dark: '#382a23' }, secondary: { main: '#b49a68' }, info: { main: '#746a5f' },
  text: { primary: '#382a23', secondary: '#746a5f' }, divider: '#dcd0bc', background: { default: '#f3ede1', paper: '#faf7f0' },
};
const temas = {
  azul: createTheme({ components: ventanas }, esTablas, esBase, esPaginas),
  cafe: createTheme({ palette, components: ventanas }, esTablas, esBase, esPaginas),
};

// Componente “puerta”: elige qué renderizar
function Gate() {
  const { isAuthenticated } = useAuth(); // viene del AuthContext
  return isAuthenticated ? <MainPage /> : <Login />;
}

export default function App() {
  const tema = useTema();
  // Bienvenida corta solo al cargar la app (no en cada navegación interna,
  // Gate/MainPage siguen montados normalmente después).
  const [showSplash, setShowSplash] = useState(true);

  return (
    <ThemeProvider theme={temas[tema]}>
    <AuthProvider>
      {showSplash && <SplashScreen duration={2400} onFinish={() => setShowSplash(false)} />}
      <Gate />
      <Dialogos />
      <Flotantes />
      <Globos />
      <Transicion />
    </AuthProvider>
    </ThemeProvider>
  );
}
