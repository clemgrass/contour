import { execFileSync } from 'node:child_process';
import type { Plugin } from 'vite';

// Escribe dist/version.json con el commit del build. El smoke lo consulta para
// saber cuándo producción ya sirve el commit nuevo (ADR 0001).

const COMMIT = /^[0-9a-f]{40}$/;

// Workers Builds expone el commit en WORKERS_CI_COMMIT_SHA; en local y en la
// CI se lee de git. Nunca se escribe un commit vacío o inventado.
export function resolveCommit(
  env: Record<string, string | undefined>,
  git: () => string,
): string {
  const fromEnv = env.WORKERS_CI_COMMIT_SHA;
  const [source, commit] =
    fromEnv !== undefined && fromEnv !== ''
      ? ['WORKERS_CI_COMMIT_SHA', fromEnv]
      : ['git rev-parse HEAD', git().trim()];
  if (!COMMIT.test(commit)) {
    throw new Error(
      `${source} dio "${commit}": se esperaba un commit de 40 caracteres hexadecimales en minúscula`,
    );
  }
  return commit;
}

// El commit de este build: lo usan version.json y el diagnóstico (#78).
export function buildCommit(): string {
  return resolveCommit(process.env, () =>
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }),
  );
}

export function versionFile(): Plugin {
  return {
    name: 'contour:version-file',
    apply: 'build',
    generateBundle() {
      const commit = buildCommit();
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: `${JSON.stringify({ commit })}\n`,
      });
    },
  };
}
