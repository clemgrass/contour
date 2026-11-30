// Lo que la app todavía no ofrece en producción (spec de la app, "Producción
// antes del motor real"). Elegir fotos se activa en el build de pruebas
// (`--mode e2e`, #27) y en producción cuando llegue el motor real (#29).
export const PICKING_ENABLED = import.meta.env.MODE === 'e2e';
