import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPrScreenshots, uiFilesFrom } from './check-pr-screenshots.mjs';

test('selects only UI files under packages/web', () => {
  const files = [
    'packages/server/src/tools/commute-advice.ts',
    'packages/web/app/api/health/route.ts',
    'packages/web/app/mcp/route.ts',
    'packages/web/src/changelog-notes.ts',
    'packages/web/test/trip-url.test.ts',
    'packages/web/src/components/walk-field.tsx',
    'packages/web/app/[lang]/styles.css',
    'packages/web/src/copy.ts',
    'packages/web/src/reliability-copy.ts',
    'packages/web/app/icon.svg',
  ];
  assert.deepEqual(uiFilesFrom(files), [
    'packages/web/src/components/walk-field.tsx',
    'packages/web/app/[lang]/styles.css',
    'packages/web/src/copy.ts',
    'packages/web/src/reliability-copy.ts',
    'packages/web/app/icon.svg',
  ]);
});

test('passes when no UI files changed', () => {
  const result = checkPrScreenshots({ files: ['packages/server/src/planner/plan.ts', 'README.md'], body: '' });
  assert.equal(result.ok, true);
});

const LAYOUT = ['packages/web/src/components/walk-field.tsx'];
const WORDS = ['packages/web/src/copy.ts'];
const image = (alt, file = 'a.png') => `![${alt}](https://example.com/${file})`;
const check = (files, ...images) => checkPrScreenshots({ files, body: `## Screenshots\n${images.join('\n')}` });

test('needs a desktop and a mobile screenshot', () => {
  assert.equal(check(LAYOUT, image('Desktop'), image('Mobile')).ok, true);
  assert.equal(check(LAYOUT, image('Planner on desktop'), image('Planner on a phone')).ok, true);
  assert.match(check(LAYOUT, image('Desktop, light'), image('Desktop, dark')).reason, /no mobile screenshot/);
  assert.match(check(LAYOUT, image('Phone'), image('Mobile FR')).reason, /no desktop screenshot/);
  assert.match(check(LAYOUT).reason, /walk-field\.tsx.*no desktop, mobile screenshot/);
});

test('reads the size and language from the file name too', () => {
  assert.equal(check(LAYOUT, image('Before', 'before-desktop.png'), '<img src="https://example.com/after_mobile.png?raw=1">').ok, true);
  assert.equal(check(WORDS, image('', 'desktop.png'), image('', 'desktop-fr.png'), image('', 'phone.png'), image('', 'phone-fr.png')).ok, true);
});

test('reads HTML images whatever the attribute order and quotes', () => {
  const desktop = '<img width="800" alt="Desktop" src="https://github.com/user-attachments/assets/1" />';
  const mobile = "<img src='https://github.com/user-attachments/assets/2' alt='Mobile'>";
  assert.equal(check(LAYOUT, desktop, mobile).ok, true);
});

test('one image does not count for both sizes', () => {
  assert.equal(check(LAYOUT, image('Desktop and mobile')).ok, false);
});

test('needs both languages at both sizes when the words change', () => {
  const all = [image('Desktop'), image('Desktop, French'), image('Phone'), image('Phone FR')];
  assert.equal(check(WORDS, ...all).ok, true);
  assert.match(check(WORDS, all[0], all[2]).reason, /no desktop French, mobile French screenshot/);
  assert.match(check(WORDS, all[1], all[2], all[3]).reason, /no desktop English screenshot/);
});

test('ignores images inside HTML comments and images with no address', () => {
  assert.equal(check(LAYOUT, `<!-- ${image('Desktop')} -->`, '<!-- <img alt="Mobile" src="https://example.com/a.png"> -->').ok, false);
  assert.equal(check(LAYOUT, '![Desktop]()', '![Mobile]()').ok, false);
});
