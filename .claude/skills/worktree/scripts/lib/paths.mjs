// Resolucao de caminhos e do vinculo node_modules. Isolado porque o vinculo
// e a unica parte que depende do sistema operacional.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listWorktrees } from './git.mjs';

export const WT_PREFIX = 'wt/';
export const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,48}$/;

// Windows nao diferencia maiuscula no caminho (e a letra do drive varia).
function mesmoCaminho(a, b) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

// Repositorio a que esta copia da skill pertence, quando ela esta no lugar
// canonico. Serve so para detectar invocacao cruzada entre repos.
function repoOwningThisSkill() {
  const lib = path.dirname(fileURLToPath(import.meta.url));
  const esperado = path.join('.claude', 'skills', 'worktree', 'scripts', 'lib');
  const raiz = path.resolve(lib, '..', '..', '..', '..', '..');
  return mesmoCaminho(path.join(raiz, esperado), lib) ? raiz : null;
}

// A primeira entrada de `git worktree list` e sempre a arvore principal.
export function mainRoot(cwd = process.cwd()) {
  const root = listWorktrees(cwd)[0].path;
  const dono = repoOwningThisSkill();
  if (dono && !mesmoCaminho(dono, root)) {
    process.stderr.write(
      `! atencao: esta skill vive em ${dono}, mas o diretorio atual pertence a ${root}.
` +
        `  O comando vai agir sobre ${root}. Se nao era isso, use "cd" antes.
`,
    );
  }
  return root;
}

export function worktreesDir(root) {
  return path.join(root, '.claude', 'worktrees');
}

export function worktreePath(root, name) {
  return path.join(worktreesDir(root), name);
}

export function branchFor(name) {
  return `${WT_PREFIX}${name}`;
}

// Worktrees gerenciados por estes scripts: os que vivem sob .claude/worktrees/.
export function managedWorktrees(cwd = process.cwd()) {
  const all = listWorktrees(cwd);
  const dir = worktreesDir(all[0].path);
  return all.slice(1).filter((w) => w.path.startsWith(dir + path.sep));
}

// Pacotes Node do repositorio: a raiz, se tiver package.json, senao as pastas de
// primeiro nivel que tenham um (repo com o app em app/, por exemplo). Relativos a `dir`.
export function packageDirs(dir) {
  if (fs.existsSync(path.join(dir, 'package.json'))) return ['.'];
  return subdirs(dir).filter((nome) => fs.existsSync(path.join(dir, nome, 'package.json')));
}

function subdirs(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules')
    .map((d) => d.name);
}

function isLink(caminho) {
  try {
    return fs.lstatSync(caminho).isSymbolicLink();
  } catch {
    return false;
  }
}

// Todos os vinculos do worktree. Olha a raiz e TODA pasta de primeiro nivel, com ou
// sem package.json: a branch pode ter apagado o package.json e deixado o vinculo.
function nodeModulesLinks(dir) {
  if (!fs.existsSync(dir)) return [];
  return ['.', ...subdirs(dir)].map((p) => path.join(dir, p, 'node_modules')).filter(isLink);
}

// Junction no Windows (nao exige admin nem Developer Mode); symlink de dir no resto.
// Repositorio sem node_modules (uma vault de documentacao, por exemplo) nao e erro:
// o worktree simplesmente nasce sem vinculo.
export function linkNodeModules(root, dir) {
  const pacotes = packageDirs(dir).filter((p) => fs.existsSync(path.join(root, p, 'node_modules')));
  if (pacotes.length === 0) return { linked: false, reason: 'a arvore principal nao tem node_modules' };
  for (const pacote of pacotes) {
    const link = path.join(dir, pacote, 'node_modules');
    if (!fs.existsSync(link)) fs.symlinkSync(path.join(root, pacote, 'node_modules'), link, 'junction');
  }
  return { linked: true, pacotes };
}

function removeLink(link) {
  try {
    fs.unlinkSync(link);
  } catch {
    fs.rmdirSync(link);
  }
}

// Remove SO os vinculos, nunca o alvo. Chamado antes de `git worktree remove`,
// que apagaria o diretorio e poderia descer pela junction.
export function unlinkNodeModules(dir) {
  const links = nodeModulesLinks(dir);
  links.forEach(removeLink);
  return links.length > 0;
}

export function isLinkedNodeModules(dir) {
  return nodeModulesLinks(dir).length > 0;
}
