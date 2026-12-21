import assert from 'node:assert/strict';
import test from 'node:test';
import {
  blankMapStyle,
  MAP_STYLES,
  mapStyleUrl,
  nextTheme,
  parseTheme,
  resolveTheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
  themeInitScript,
} from '../src/theme.ts';

function runInitScript({
  stored,
  prefersDark,
  throwStorage = false,
}: {
  stored: string | null;
  prefersDark: boolean;
  throwStorage?: boolean;
}) {
  const dataset: Record<string, string> = {};
  const style: Record<string, string> = {};
  const metas = [{ content: '' }, { content: '' }];
  const fakeLocalStorage = {
    getItem(key: string) {
      assert.equal(key, THEME_STORAGE_KEY);
      if (throwStorage) throw new Error('blocked');
      return stored;
    },
  };
  const fakeWindow = {
    matchMedia: (query: string) => {
      assert.equal(query, '(prefers-color-scheme: dark)');
      return { matches: prefersDark };
    },
  };
  const fakeDocument = {
    documentElement: { dataset, style },
    querySelectorAll: (selector: string) => {
      assert.equal(selector, 'meta[name="theme-color"]');
      return metas.map((meta) => ({
        setAttribute(name: string, value: string) {
          assert.equal(name, 'content');
          meta.content = value;
        },
      }));
    },
  };
  const run = new Function('localStorage', 'window', 'document', themeInitScript());
  run(fakeLocalStorage, fakeWindow, fakeDocument);
  return { dataset, style, metas };
}

test('parseTheme accepts only light or dark', () => {
  assert.equal(parseTheme('light'), 'light');
  assert.equal(parseTheme('dark'), 'dark');
  assert.equal(parseTheme('system'), null);
  assert.equal(parseTheme(''), null);
  assert.equal(parseTheme(null), null);
  assert.equal(parseTheme(undefined), null);
});

test('resolveTheme prefers valid stored choice and otherwise follows prefersDark', () => {
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('invalid', true), 'dark');
  assert.equal(resolveTheme('invalid', false), 'light');
  assert.equal(resolveTheme(null, true), 'dark');
  assert.equal(resolveTheme(undefined, false), 'light');
});

test('nextTheme toggles between light and dark', () => {
  assert.equal(nextTheme('light'), 'dark');
  assert.equal(nextTheme('dark'), 'light');
});

test('mapStyleUrl and blankMapStyle return theme-specific map styles', () => {
  assert.equal(mapStyleUrl('light'), MAP_STYLES.light);
  assert.equal(mapStyleUrl('dark'), MAP_STYLES.dark);
  assert.deepEqual(blankMapStyle('light'), {
    version: 8,
    sources: {},
    layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#E4EAEF' } }],
  });
  assert.deepEqual(blankMapStyle('dark'), {
    version: 8,
    sources: {},
    layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#0F161E' } }],
  });
});

test('themeInitScript applies stored theme, system fallback, and survives blocked storage', () => {
  const storedLight = runInitScript({ stored: 'light', prefersDark: true });
  assert.equal(storedLight.dataset.theme, 'light');
  assert.equal(storedLight.style.colorScheme, 'light');
  assert.deepEqual(
    storedLight.metas.map((m) => m.content),
    [THEME_COLORS.light, THEME_COLORS.light],
  );

  const systemDark = runInitScript({ stored: 'bogus', prefersDark: true });
  assert.equal(systemDark.dataset.theme, 'dark');
  assert.equal(systemDark.style.colorScheme, 'dark');
  assert.deepEqual(
    systemDark.metas.map((m) => m.content),
    [THEME_COLORS.dark, THEME_COLORS.dark],
  );

  const blocked = runInitScript({ stored: 'light', prefersDark: true, throwStorage: true });
  assert.equal(blocked.dataset.theme, 'dark');
  assert.equal(blocked.style.colorScheme, 'dark');
  assert.deepEqual(
    blocked.metas.map((m) => m.content),
    [THEME_COLORS.dark, THEME_COLORS.dark],
  );
});
