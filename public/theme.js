// Aplica el tema guardado antes del primer pintado (spec de la app, "Idioma y
// tema"). Es un script clásico y bloqueante en el <head>: la CSP lo permite
// porque viene del mismo origen. Sin tema guardado no hace nada y el CSS sigue
// al sistema.
try {
  const theme = localStorage.getItem('contour:theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }
} catch {
  // Sin almacenamiento (ventana privada o bloqueado): se sigue al sistema.
}
