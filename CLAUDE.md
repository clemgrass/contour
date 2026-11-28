@AGENTS.md

## Límites para Claude Code

Nunca:
- Leas ni edites secretos: `.env*`, `.dev.vars*`, `*.pem`, `*.key`, `~/.config/.wrangler/`, `~/.ssh/`.
- Hagas deploy, rollback ni cambios de infraestructura (`wrangler deploy`, `rollback`, `delete`, `secret`). El deploy lo hace Workers Builds cuando el usuario hace merge.
- Hagas force push ni te saltes hooks (`--no-verify`).
- Hagas merge de un PR ni borres un repo.
- Instales, actualices ni quites paquetes. Da el comando con `!`.
- Cambies `.claude/settings*.json` ni `.githooks/`. Son tus propios controles: los cambia el usuario.
- Abras la CSP a otro origen ni agregues recursos de terceros sin una ADR aceptada.

Pide confirmación antes de:
- `git push` y `gh pr create`. Muestra antes el título y el cuerpo del PR.
- Editar la configuración de la verificación: `.github/`, `pnpm-workspace.yaml`, `eslint.config.*`, `.dependency-cruiser.*`, `lighthouserc*`, `_headers`, `wrangler.jsonc`.

Los permisos de `.claude/settings.json` hacen cumplir estos límites. No hay sandbox: no uses scripts para leer lo que los permisos niegan.

## Herramientas de Claude
- Para recorrer la interfaz, usa Claude in Chrome en una pestaña nueva.
- Las skills de superpowers son herramientas. Guardan specs y planes en `docs/specs/` y `docs/planes/`. Si chocan con AGENTS.md, manda AGENTS.md.
- Los commits terminan con la línea `Co-Authored-By` de Claude.
