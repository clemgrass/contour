---
estado: aceptada
fecha: 2026-11-27
---
# 0011. Presupuestos de rendimiento

## Contexto
El foco número uno es que ande muy rápido, también en un celular de gama baja. El modelo pesa unas mil veces más que la página.

## Opciones
- **Dos presupuestos separados (página, y motor con modelo).** Pro: cada uno significa algo. Contra: dos cosas que medir.
- **Un solo presupuesto total.** Contra: el modelo lo domina y el de la página deja de servir.
- **Datos de campo (RUM).** Contra: instrumentar a quien usa la app choca con ADR 0007.

## Decisión
- Dispositivos de referencia: celular clase Samsung Galaxy A06 (4 GB de RAM, Android, Chrome, 4G) y notebook de 8 GB con gráficos integrados.
- **Presupuesto 1, la página:** JS y CSS iniciales ≤ 100 KB comprimidos, fuentes ≤ 60 KB, LCP ≤ 2,5 s, CLS ≤ 0,1, INP ≤ 200 ms. Se mide con Lighthouse móvil y su emulación por defecto.
- INP ≤ 200 ms también mientras se procesa un lote.
- **Presupuesto 2, motor y modelo:** se cargan solo al primer uso, con `import()` dinámico, progreso real y caché. Sus metas las fija la investigación del modelo, medidas en el dispositivo de referencia.
- Sin datos de campo.

## Consecuencias
- La emulación no mide RAM ni GPU reales: la prueba en un celular real no se salta (prueba manual).

## Cómo se verifica
- Lighthouse CI en cada PR, con assertions `resource-summary` y de métricas. Si se pasa, el PR falla.
- Un test de interfaz con traza mide INP durante un lote.

## Fuentes (2026-11-27)
- https://web.dev/articles/vitals
- https://github.com/GoogleChrome/lighthouse-ci/releases
- https://m.gsmarena.com/newscomm-71620p2.php (A06, el más vendido de Latinoamérica en 2025)
