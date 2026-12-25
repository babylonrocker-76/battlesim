import test from 'node:test';
import assert from 'node:assert/strict';
import { placeBubble } from '../public/js/tour.js';

const over = (p, w, h, R) => p.left < R.left + R.width && p.left + w > R.left && p.top < R.top + R.height && p.top + h > R.top;

test('tutorial: il fumetto resta nello schermo e non copre ciò che indica', () => {
  for (const [W, H] of [[1440, 860], [390, 844]]) for (const R of [
    { left: 20, top: 20, width: 60, height: 40 }, { left: W - 80, top: H - 60, width: 60, height: 40 }, { left: W / 2 - 40, top: 300, width: 80, height: 60 },
  ]) {
    const p = placeBubble(R, 340, 240, W, H);
    assert.ok(p.left >= 0 && p.top >= 0 && p.left + 340 <= W && p.top + 240 <= H);
    assert.ok(!over(p, 340, 240, R));
  }
});

test('tutorial: senza bersaglio il fumetto sta al centro', () => {
  assert.deepEqual(placeBubble(null, 300, 200, 1000, 800), { left: 350, top: 300 });
});
