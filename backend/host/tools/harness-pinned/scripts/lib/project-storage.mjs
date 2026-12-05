import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Local project inspection must never inherit another checkout's Git context. */
export function projectGitEnvironment(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !/^GIT_/i.test(key)));
}

/** One project/worktree root for every AIB-owned runtime writer. */
export function resolveProjectRoot({ cwd = process.cwd(), root, env = process.env } = {}) {
  if (env.AIB_PROJECT_ROOT) return path.resolve(cwd, env.AIB_PROJECT_ROOT);
  const candidate = path.resolve(cwd, root || cwd);
  // Includes GIT_CONFIG_COUNT/PARAMETERS, which can set core.worktree even when
  // GIT_DIR/GIT_WORK_TREE are absent. Git resolves worktrees via their .git file.
  const result = spawnSync('git', ['-C', candidate, 'rev-parse', '--show-toplevel'], {
    cwd: candidate, env: projectGitEnvironment(env), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 3000, windowsHide: true, shell: false,
  });
  // Remove Git's line terminator only; spaces are valid filename characters.
  const top = result.status === 0 ? result.stdout?.replace(/\r?\n$/, '') : '';
  return top ? path.resolve(candidate, top) : candidate;
}

/** Resolve an AIB runtime path without escaping through traversal or symlinks. */
export function runtimePath(root, ...segments) {
  const base = path.join(path.resolve(root), '.aib-runtime');
  for (const segment of segments) {
    if (typeof segment !== 'string' || segment.includes('\0') || path.isAbsolute(segment)
      || path.win32.isAbsolute(segment) || segment.split(/[/\\]/).includes('..')) {
      throw Object.assign(new Error('Invalid AIB runtime path'), { code: 'INVALID_RUNTIME_PATH' });
    }
  }
  const target = path.resolve(base, ...segments);
  if (target !== base && !target.startsWith(base + path.sep)) {
    throw Object.assign(new Error('AIB runtime path escapes the project'), { code: 'INVALID_RUNTIME_PATH' });
  }
  let current = base;
  for (const part of ['', ...path.relative(base, target).split(path.sep).filter(Boolean)]) {
    if (part) current = path.join(current, part);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) {
        throw Object.assign(new Error('AIB runtime paths cannot contain symlinks'), { code: 'UNSAFE_RUNTIME_PATH' });
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return target;
}

// The visual companion calls this installed module before changing its cwd.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    let root;
    const segments = [];
    for (let index = 0; index < args.length; index++) {
      if (args[index] === '--root' && args[index + 1]) root = args[++index];
      else if (args[index] === '--runtime' && args[index + 1]) segments.push(args[++index]);
      else throw new Error('Usage: project-storage.mjs [--root <directory>] --runtime <subpath>');
    }
    process.stdout.write(runtimePath(resolveProjectRoot({ root }), ...segments) + '\n');
  } catch (error) {
    process.stderr.write(`${error.code || 'AIB_STORAGE_ERROR'}: ${error.message}\n`);
    process.exitCode = 1;
  }
}
