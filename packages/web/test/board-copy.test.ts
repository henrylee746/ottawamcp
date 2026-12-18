import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextDeparturesAppHtml } from '@ottawamcp/server';
import { BOARD_COPY, boardEdits, localizeBoard } from '../src/board-copy.ts';
import { COPY } from '../src/copy.ts';
import { toBoardResult } from '../src/departures-board.ts';
import type { ToolReply } from '../src/tools/caller.ts';

test('French gives every key English gives, and none is left blank', () => {
  assert.deepEqual(Object.keys(BOARD_COPY.fr).sort(), Object.keys(BOARD_COPY.en).sort());
  for (const [key, value] of Object.entries(BOARD_COPY.fr)) {
    if (typeof value === 'string') assert.notEqual(value.trim(), '', key);
  }
  assert.deepEqual(Object.keys(COPY.fr.mapControls).sort(), Object.keys(COPY.en.mapControls).sort());
  assert.ok(COPY.fr.boardToolUnavailable.length > 0);
});

test('every French edit finds its English source in the board page as often as expected', () => {
  for (const { find, count } of boardEdits('fr')) {
    assert.equal(nextDeparturesAppHtml.split(find).length - 1, count, find);
  }
});

test('the French board says its words in French', () => {
  const html = localizeBoard(nextDeparturesAppHtml, 'fr');
  for (const text of ['<html lang="fr-CA">', '>Actualiser</button>', '>Où sont les bus</h2>', 'Aucun départ à venir.', 'Annulé', 'À l’horaire', 'En temps réel, à l’heure', 'min de retard', 'min d’avance', 'Maintenant', "'fr-CA'", "' h ' + time.slice(14, 16)", 'Alerte : ', 'heure d’Ottawa']) {
    assert.ok(html.includes(text), text);
  }
  for (const text of ['>Refresh<', 'Where the buses are', 'No upcoming departures', 'Cancelled', 'Loading departures', 'Not on the road', 'Ottawa time', "'en-CA'", "'Live, "]) {
    assert.ok(!html.includes(text), text);
  }
});

test('the French board page is valid script', () => {
  const script = localizeBoard(nextDeparturesAppHtml, 'fr').match(/<script>([\s\S]*)<\/script>/)?.[1] ?? '';
  assert.doesNotThrow(() => new Function(script));
});

test('English is the page as the server wrote it', () => {
  assert.equal(localizeBoard(nextDeparturesAppHtml, 'en'), nextDeparturesAppHtml);
});

test('French countdowns, status and times follow the French copy', () => {
  const fr = BOARD_COPY.fr;
  assert.equal(fr.minutes('5'), '5 min');
  assert.equal(fr.hoursMinutes('1', '05'), '1 h 05 min');
  assert.equal(fr.clock('8', '05'), '8 h 05');
  assert.equal(fr.liveLate('3'), 'En temps réel, 3 min de retard');
  assert.equal(fr.manyBuses('4'), '4 bus');
  assert.equal(fr.dateLocale, 'fr-CA');
});

test('a French board shows the French message for a failed tool, and English keeps the server text', () => {
  const reply: ToolReply = { ok: false, error: { code: 'UNKNOWN_STOP', message: 'No OC Transpo stop has code 9999.' }, ms: 4 };
  assert.deepEqual(toBoardResult(reply, COPY.fr.errors), { isError: true, content: [{ type: 'text', text: COPY.fr.errors.UNKNOWN_STOP }] });
  assert.deepEqual(toBoardResult(reply), { isError: true, content: [{ type: 'text', text: 'No OC Transpo stop has code 9999.' }] });
});
