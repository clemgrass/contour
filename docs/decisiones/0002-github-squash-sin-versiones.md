---
estado: aceptada
fecha: 2026-11-27
---
# 0002. GitHub, squash merge y despliegue continuo sin versiones

## Contexto
Proyecto personal, público y de portafolio, con una sola persona que revisa. La IA toca el proceso en cada tarea.

## Opciones
- **GitHub, repo público.** Pro: es donde se mira un portafolio; Actions y rulesets gratis en repos públicos; integración directa con Workers Builds. Contra: depende de una plataforma de terceros.
- **GitLab.** Pro: equivalente en lo técnico. Contra: menos visible para un portafolio.
- **Merge commit o rebase** en vez de squash. Contra: el historial de `main` mezcla commits intermedios.
- **Semver con tags y release-please.** Contra: ceremonia sin un usuario que dependa de la versión.

## Decisión
- GitHub, repo público. Tareas en GitHub Issues con qué, por qué y "listo cuando…".
- Un issue, una rama (`tipo/descripcion-corta`), un PR que se revisa de una vez.
- PR con título en Conventional Commits. El usuario hace el merge con squash.
- `main` protegida con un ruleset: PR obligatorio, check `verify` en verde, sin force push ni borrado. Cero aprobaciones obligatorias, porque el autor no puede aprobar su propio PR.
- Sin versiones: cada merge a `main` se despliega.
- Los commits llevan la línea `Co-Authored-By` de Claude.

## Consecuencias
- El historial de `main` es la lista de PR, legible como changelog.
- La CI debe correr en todos los PR. Si no, un check obligatorio que nunca llega bloquea el merge.

## Cómo se verifica
- El ruleset de `main` existe y bloquea un push directo.
- La CI valida el título del PR con una expresión regular.

## Fuentes (2026-11-27)
- https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets
- https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks
