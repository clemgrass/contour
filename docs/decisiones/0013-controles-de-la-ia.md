---
estado: aceptada
fecha: 2026-11-27
---
# 0013. Controles de la IA

## Contexto
Una regla que solo está escrita se olvida, y un control que estorba se esquiva. Conviene elegir pocos y que sirvan. El agente es Claude Code.

## Opciones
- **Permisos deny y ask en `.claude/settings.json`.** Pro: se cumplen en todos los modos, incluido auto mode. Contra: no frenan un script que abra un archivo por su cuenta.
- **Sandbox de Bash.** Pro: cierra ese hueco. Contra: el usuario lo descartó.
- **Hook `Stop` que corre `pnpm check`.** Pro: chequeo automático antes de cerrar. Contra: alarga turnos; el usuario lo descartó.
- **husky o lefthook** para hooks de git. Contra: una dependencia más.

## Decisión
- **Deny, secretos:** leer o editar `.env*`, `.dev.vars*`, `*.pem`, `*.key`, `~/.config/.wrangler/**` y `~/.ssh/**`.
- **Deny, lo irreversible:** `git push --force`, `--no-verify`, `wrangler deploy/rollback/delete/secret`, `gh pr merge`, `gh repo delete`.
- **Deny, instalar:** `pnpm add/install/update/remove`.
- **Deny, sus propios controles:** editar `.claude/settings*.json` y `.githooks/**`. Los crea la tarea de setup; después solo el usuario.
- **Ask:** `git push`, `gh pr create`, y editar `.github/**`, `pnpm-workspace.yaml`, `eslint.config.*`, `.dependency-cruiser.*`, `lighthouserc*`, `_headers` y `wrangler.jsonc`.
- **Hook de git `pre-push`** en `.githooks/`, activado por el script `prepare`, corre `pnpm verify`.
- **CI:** valida el título del PR (Conventional Commits) con una expresión regular.
- **Instrucciones en AGENTS.md:** correr `pnpm check` antes de cerrar una tarea; revisar el PR contra las ADR y los requisitos antes de mostrarlo.
- Límites escritos de forma clara e imperativa en CLAUDE.md, porque `autoMode` solo se configura en `~/.claude/settings.json` y el clasificador lee CLAUDE.md.

## Consecuencias
- **Riesgo aceptado:** sin sandbox, un script que abra un archivo negado no queda bloqueado.
- **Riesgo aceptado:** sin hook `Stop`, el chequeo rápido antes de cerrar depende de la instrucción.

## Cómo se verifica
- `.claude/settings.json` versionado contiene estas reglas.
- Un `git push` sin `pnpm verify` en verde falla en el hook.

## Fuentes (2026-11-27)
- https://code.claude.com/docs/en/permissions
- https://code.claude.com/docs/en/sandboxing
- https://code.claude.com/docs/en/settings-reference
- https://code.claude.com/docs/en/hooks
