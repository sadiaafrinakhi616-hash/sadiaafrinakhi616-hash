import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAWING_TOOLS,
  computeParallelChannelLines,
  computePitchfanGeometry,
  computePitchforkGeometry,
  computeTrendAngleDeg,
  extendRayToBounds,
} from './chartDrawings';

test('DRAWING_TOOLS includes all 11 requested Quotex drawing tools in order', () => {
  const labels = DRAWING_TOOLS.map((t) => t.label);
  assert.deepEqual(labels, [
    'Horizontal line',
    'Parallel Channel',
    'Pitchfan',
    'Pitchfork',
    'Price Range',
    'Ray',
    'Rectangle',
    'Trend Angle',
    'Trend Line',
    'Triangle',
    'Vertical line',
  ]);
});

test('extendRayToBounds projects forward ray cleanly to canvas boundary', () => {
  const topClip = extendRayToBounds({ x: 100, y: 200 }, { x: 200, y: 150 }, 1000, 600);
  assert.equal(topClip.x, 500);
  assert.equal(topClip.y, 0);

  const rightClip = extendRayToBounds({ x: 100, y: 200 }, { x: 200, y: 190 }, 1000, 600);
  assert.equal(rightClip.x, 1000);
  assert.equal(rightClip.y, 110);
});

test('computeParallelChannelLines offsets parallel line to match third anchor', () => {
  const geom = computeParallelChannelLines(
    { x: 100, y: 300 },
    { x: 300, y: 300 },
    { x: 200, y: 220 }
  );
  assert.equal(geom.parallelLine.y1, 220);
  assert.equal(geom.parallelLine.y2, 220);
  assert.equal(geom.midLine.y1, 260);
  assert.equal(geom.polygonPoints.length, 4);
});

test('computePitchforkGeometry and computePitchfanGeometry generate median and outer lines', () => {
  const fork = computePitchforkGeometry(
    { x: 100, y: 300 },
    { x: 200, y: 200 },
    { x: 220, y: 340 },
    900,
    500
  );
  assert.equal(fork.median.x1, 100);
  assert.ok(fork.median.x2 > 220);
  assert.ok(fork.upperProng.x2 > 200);
  assert.ok(fork.lowerProng.x2 > 220);

  const fan = computePitchfanGeometry(
    { x: 100, y: 300 },
    { x: 200, y: 200 },
    { x: 220, y: 340 },
    900,
    500
  );
  assert.equal(fan.rays.length, 5);
});

test('computeTrendAngleDeg returns positive upward angles and negative downward angles', () => {
  assert.equal(computeTrendAngleDeg({ x: 100, y: 200 }, { x: 200, y: 100 }), 45);
  assert.equal(computeTrendAngleDeg({ x: 100, y: 200 }, { x: 200, y: 200 }), 0);
  assert.equal(computeTrendAngleDeg({ x: 100, y: 100 }, { x: 200, y: 200 }), -45);
});
