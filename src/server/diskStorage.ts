import fs from 'node:fs';
import path from 'node:path';

export function atomicWriteJsonFile(targetPath: string, payload: unknown): void {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const serialized = JSON.stringify(payload, null, 2);
  const tmpPath = `${targetPath}.tmp.${process.pid}`;
  const backupPath = `${targetPath}.bak`;

  fs.writeFileSync(tmpPath, serialized, 'utf8');
  if (fs.existsSync(targetPath)) {
    try {
      fs.copyFileSync(targetPath, backupPath);
    } catch {
      // Ignore best-effort backup copy failure
    }
  }
  fs.renameSync(tmpPath, targetPath);
}

export function readJsonWithBackup<T>(targetPath: string): T | null {
  const candidates = [targetPath, `${targetPath}.bak`];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf8');
      if (!raw.trim()) continue;
      return JSON.parse(raw) as T;
    } catch {
      // Try next fallback candidate
    }
  }
  return null;
}

export function preserveCorruptFileIfPresent(targetPath: string): string | null {
  const candidates = [targetPath, `${targetPath}.bak`];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const stat = fs.statSync(filePath);
      if (!stat.isFile() || stat.size === 0) continue;
      const archivePath = `${targetPath}.corrupt.${Date.now()}`;
      fs.copyFileSync(filePath, archivePath);
      return archivePath;
    } catch {
      // Ignore best-effort preservation failure
    }
  }
  return null;
}

