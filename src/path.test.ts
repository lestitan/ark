import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stopAt, onArm } from './path.ts';

const centers = [0, 1000, 2500, 4000];

test('parks exactly on a stop when its section is centred', () => {
  centers.forEach((c, i) => assert.equal(stopAt(centers, c), i));
});

test('stays parked for a while around each stop', () => {
  assert.equal(stopAt(centers, 150), 0);
  assert.equal(stopAt(centers, 850), 1);
  assert.equal(stopAt(centers, 1200), 1);
});

test('never moves backwards while scrolling down, and stays in range', () => {
  let prev = 0;
  for (let y = -200; y < 4600; y += 7) {
    const s = stopAt(centers, y);
    assert.ok(s >= prev && s <= 3, `y=${y} s=${s}`);
    prev = s;
  }
  assert.equal(prev, 3);
});

test('a page that has not been measured yet stays at the origin', () => {
  assert.equal(stopAt([], 500), 0);
  assert.equal(stopAt([0], 500), 0);
});

test('planets keep the radius they were given', () => {
  const [x, y, z] = onArm(72, 4);
  assert.ok(Math.abs(Math.hypot(x, z) - 72) < 1e-9);
  assert.equal(y, 4);
});
