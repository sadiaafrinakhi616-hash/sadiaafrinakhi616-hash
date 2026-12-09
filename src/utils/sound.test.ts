import test from 'node:test';
import assert from 'node:assert/strict';
import { getTradeSoundPattern, playTradeSound } from './sound';

test('getTradeSoundPattern returns ascending notes for UP and descending notes for DOWN', () => {
  const upNotes = getTradeSoundPattern('UP');
  assert.equal(upNotes.length, 2);
  assert.ok(upNotes[1].frequency > upNotes[0].frequency);

  const downNotes = getTradeSoundPattern('DOWN');
  assert.equal(downNotes.length, 2);
  assert.ok(downNotes[1].frequency < downNotes[0].frequency);
});

test('playTradeSound safely returns false in non-browser environment', () => {
  assert.equal(playTradeSound('UP'), false);
  assert.equal(playTradeSound('DOWN'), false);
});
