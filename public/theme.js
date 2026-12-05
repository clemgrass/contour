// Aplica el tema guardado antes del primer pintado (spec de la app, "Idioma y
// tema"). Es un script clásico y bloqueante en el <head>: la CSP lo permite
// porque viene del mismo origen. Sin tema guardado no hace nada y el CSS sigue
// al sistema.
// Los colores de THEME_COLORS (src/ui/web-manifest.ts): un test los compara.
const COLORS = { light: '#ffffff', dark: '#000000' };
try {
  const theme = localStorage.getItem('contour:theme');
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
    // La barra del navegador con el tema elegido (auditoría visual, V18).
    // Los `meta` vienen después de este script: se cambian cuando ya están.
    document.addEventListener('DOMContentLoaded', () => {
      for (const meta of document.querySelectorAll(
        'meta[name="theme-color"]',
      )) {
        meta.setAttribute('content', COLORS[theme]);
      }
    });
  }
} catch {
  // Sin almacenamiento (ventana privada o bloqueado): se sigue al sistema.
}
