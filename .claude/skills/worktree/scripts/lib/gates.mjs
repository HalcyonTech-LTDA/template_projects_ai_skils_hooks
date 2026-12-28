// Descobre o que rodar antes de devolver o trabalho para a branch alvo.
// Um repositorio de documentacao nao tem portao nenhum e isso nao e erro.
import fs from 'node:fs';
import path from 'node:path';
import { packageDirs } from './paths.mjs';

function readScripts(dir) {
  const pkg = path.join(dir, 'package.json');
  if (!fs.existsSync(pkg)) return null;
  try {
    return JSON.parse(fs.readFileSync(pkg, 'utf8')).scripts ?? {};
  } catch {
    return {};
  }
}

function typecheckGate(dir, scripts) {
  if (scripts.typecheck) return { cmd: 'npm run typecheck', label: 'typecheck', skippable: false };
  if (fs.existsSync(path.join(dir, 'tsconfig.json'))) return { cmd: 'npx tsc --noEmit', label: 'typecheck', skippable: false };
  return null;
}

function testGate(scripts) {
  return scripts.test ? { cmd: 'npm test', label: 'testes', skippable: true } : null;
}

function packageGates(dir, pacote) {
  const cwd = path.join(dir, pacote);
  const scripts = readScripts(cwd);
  const prefixo = pacote === '.' ? '' : `${pacote}: `;
  return [typecheckGate(cwd, scripts), testGate(scripts)]
    .filter(Boolean)
    .map((gate) => ({ ...gate, cwd, label: prefixo + gate.label }));
}

export function detectGates(dir) {
  const pacotes = packageDirs(dir);
  if (pacotes.length === 0) return { gates: [], skipped: 'repositorio sem package.json' };
  const semDeps = pacotes.filter((p) => !fs.existsSync(path.join(dir, p, 'node_modules')));
  if (semDeps.length > 0) {
    return { gates: [], skipped: `node_modules ausente neste worktree (${semDeps.join(', ')})` };
  }
  return { gates: pacotes.flatMap((p) => packageGates(dir, p)), skipped: null };
}
