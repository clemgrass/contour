// Ir a un ancla de la misma página sin sumar un paso al historial (#75).
// El historial del lote guarda la foto abierta (App.svelte, `popstate`):
// un paso nuevo, sin estado, se leería como "atrás" y cerraría o cambiaría
// la foto. Sin JS, el enlace sigue funcionando como cualquier ancla.
export function jumpTo(event: MouseEvent, id: string): void {
  // Ctrl, Cmd o Mayús + clic, o el botón del medio: los maneja el navegador.
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }
  const target = document.getElementById(id);
  if (!target) return;
  event.preventDefault();
  history.replaceState(history.state, '', `#${id}`);
  target.scrollIntoView();
  // Como un ancla: el siguiente Tab sigue desde la sección.
  target.focus({ preventScroll: true });
}
