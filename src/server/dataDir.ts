import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const seededDataDirs = new Set<string>();
const SAFE_SEED_JSON_RE = /^[a-zA-Z0-9_-]+\.json$/;

export function isServerlessRuntime(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(
    env.NETLIFY ||
      env.AWS_LAMBDA_FUNCTION_NAME ||
      env.LAMBDA_TASK_ROOT ||
      env.VERCEL
  );
}

function getCandidateBundledRoots(cwd: string): string[] {
  const candidates = [
    cwd,
    process.env.LAMBDA_TASK_ROOT || '',
    '/var/task',
  ].filter(Boolean);

  return Array.from(new Set(candidates.map((dir) => path.resolve(dir))));
}

function seedWritableDataDirOnce(targetDir: string, cwd: string): void {
  if (seededDataDirs.has(targetDir)) return;
  seededDataDirs.add(targetDir);

  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    for (const root of getCandidateBundledRoots(cwd)) {
      const bundledDataDir = path.resolve(root, '.data');
      if (bundledDataDir === targetDir || !fs.existsSync(bundledDataDir)) {
        continue;
      }
      const entries = fs.readdirSync(bundledDataDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !SAFE_SEED_JSON_RE.test(entry.name)) {
          continue;
        }
        const srcPath = path.join(bundledDataDir, entry.name);
        const destPath = path.join(targetDir, entry.name);
        if (!fs.existsSync(destPath)) {
          fs.copyFileSync(srcPath, destPath);
        }
      }
      break;
    }
  } catch {
    // Non-fatal best-effort seed copy in serverless temp storage
  }
}

export function resolveServerDataDir(
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd()
): string {
  const explicit = env.OT_DATA_DIR?.trim();
  if (explicit) {
    return path.resolve(explicit);
  }
  if (isServerlessRuntime(env)) {
    const tmpDir = path.resolve(os.tmpdir(), 'ot-data');
    seedWritableDataDirOnce(tmpDir, cwd);
    return tmpDir;
  }
  return path.resolve(cwd, '.data');
}

export function resolveFirebaseConfigPath(cwd: string = process.cwd()): string {
  for (const root of getCandidateBundledRoots(cwd)) {
    const candidate = path.resolve(root, 'firebase-applet-config.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return path.resolve(cwd, 'firebase-applet-config.json');
}
