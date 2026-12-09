import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteJsonFile, readJsonWithBackup } from './diskStorage';

test('atomicWriteJsonFile persists cleanly and recovers from corrupted primary via .bak fallback', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ot-disk-test-'));
  const targetFile = path.join(tempDir, 'platform-data.json');

  try {
    atomicWriteJsonFile(targetFile, {
      version: 1,
      paymentMethods: [{ id: 'trc20', address: 'TFirstAddress123456' }],
    });
    atomicWriteJsonFile(targetFile, {
      version: 2,
      paymentMethods: [{ id: 'trc20', address: 'TUpdatedAddress999999' }],
    });

    const primary = readJsonWithBackup<{ version: number; paymentMethods: Array<{ address: string }> }>(
      targetFile
    );
    assert.equal(primary?.version, 2);
    assert.equal(primary?.paymentMethods[0]?.address, 'TUpdatedAddress999999');

    // Simulate interrupted primary write -> recovers clean backup
    fs.writeFileSync(targetFile, '{corrupted-json', 'utf8');
    const recovered = readJsonWithBackup<{ version: number; paymentMethods: Array<{ address: string }> }>(
      targetFile
    );
    assert.equal(recovered?.version, 1);
    assert.equal(recovered?.paymentMethods[0]?.address, 'TFirstAddress123456');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
