// components/ui/usePreferencia.js — como useState, pero recuerda el valor elegido
// en este navegador, por usuario (tamaño de página, pestaña abierta, etc.).
import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';

export default function usePreferencia(nombre, inicial, validas) {
  const { user } = useAuth();
  const clave = `pref:${user?.id ?? user?._id ?? 'anonimo'}:${nombre}`;
  const [valor, setValor] = useState(() => {
    try {
      const guardado = JSON.parse(localStorage.getItem(clave));
      return validas && !validas.includes(guardado) ? inicial : guardado ?? inicial;
    } catch {
      return inicial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin almacenamiento: no se recuerda */ }
  }, [clave, valor]);
  return [valor, setValor];
}
