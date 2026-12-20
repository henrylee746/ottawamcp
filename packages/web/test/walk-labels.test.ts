import assert from 'node:assert/strict';
import { test } from 'node:test';
import { walkLabelFor } from '../src/walk-labels.ts';

const opt = (walk_metres: number, park = false) => ({ walk_metres, park_and_ride: park ? {} : null });

test('omits walk labels for a single option or tied walk distances', () => {
  const single = opt(300);
  assert.equal(walkLabelFor(single, [single]), null);

  const tied = [opt(250), opt(250)];
  assert.deepEqual(
    tied.map((item) => walkLabelFor(item, tied)),
    [null, null],
  );
});

test('marks least and most walking among comparable options and leaves Park & Ride out', () => {
  const options = [opt(0), opt(350), opt(920), opt(100, true)];
  assert.deepEqual(
    options.map((item) => walkLabelFor(item, options)),
    ['less_walking', null, 'more_walking', null],
  );
});

test('does not compare a single regular option against a Park & Ride option', () => {
  const options = [opt(400), opt(50, true)];
  assert.deepEqual(
    options.map((item) => walkLabelFor(item, options)),
    [null, null],
  );
});
