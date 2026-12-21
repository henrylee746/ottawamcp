import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COPY } from '../src/copy.ts';
import { EVAL_COPY } from '../src/eval-copy.ts';
import { describeStatus } from '../src/feed-status.ts';

type FeedStatus = Parameters<typeof describeStatus>[0];

test('French copy uses singular for 0 and 1, plural for 2+', () => {
  assert.equal(COPY.fr.resultsFound(0), '0 résultat trouvé');
  assert.equal(COPY.fr.resultsFound(1), '1 résultat trouvé');
  assert.equal(COPY.fr.resultsFound(2), '2 résultats trouvés');

  assert.equal(COPY.fr.stopsFound(0), '0 arrêt trouvé');
  assert.equal(COPY.fr.stopsFound(1), '1 arrêt trouvé');
  assert.equal(COPY.fr.stopsFound(2), '2 arrêts trouvés');

  assert.equal(COPY.fr.tripsFound(0), '0 trajet trouvé');
  assert.equal(COPY.fr.tripsFound(1), '1 trajet trouvé');
  assert.equal(COPY.fr.tripsFound(2), '2 trajets trouvés');

  assert.equal(COPY.fr.transfers(0), '0 correspondance');
  assert.equal(COPY.fr.transfers(1), '1 correspondance');
  assert.equal(COPY.fr.transfers(2), '2 correspondances');

  assert.equal(COPY.fr.eventsOnRoute(0), '0 perturbation routière sur le parcours');
  assert.equal(COPY.fr.eventsOnRoute(1), '1 perturbation routière sur le parcours');
  assert.equal(COPY.fr.eventsOnRoute(2), '2 perturbations routières sur le parcours');

  assert.equal(COPY.fr.detoursOnRoute(0), '0 avis de détour');
  assert.equal(COPY.fr.alertsOnRoute(0), '0 avis de service');

  assert.equal(COPY.fr.stopDayCount(0), '0 départ');
  assert.equal(COPY.fr.stopDayCount(1), '1 départ');
  assert.equal(COPY.fr.stopDayCount(2), '2 départs');

  assert.equal(COPY.fr.routeMapStops(0), '0 arrêt');
  assert.equal(COPY.fr.routeMapStops(1), '1 arrêt');
  assert.equal(COPY.fr.routeMapStops(2), '2 arrêts');

  assert.equal(COPY.fr.routeTripCount(0), '0 trajet');
  assert.equal(COPY.fr.routeTripCount(1), '1 trajet');
  assert.equal(COPY.fr.routeTripCount(2), '2 trajets');
});

test('English copy keeps plural for 0', () => {
  assert.equal(COPY.en.resultsFound(0), '0 results found');
  assert.equal(COPY.en.stopsFound(0), '0 stops found');
  assert.equal(COPY.en.tripsFound(0), '0 trips found');
  assert.equal(COPY.en.stopDayCount(0), '0 departures');
});

test('French eval copy and feed status use singular for 0 days/questions', () => {
  assert.equal(EVAL_COPY.fr.questionCount(0), '0 question');
  assert.equal(EVAL_COPY.fr.questionCount(1), '1 question');
  assert.equal(EVAL_COPY.fr.questionCount(2), '2 questions');
  assert.equal(EVAL_COPY.en.questionCount(0), '0 questions');

  const ok = { status: 'ok' } as const;
  const status: FeedStatus = {
    checkedAt: '2026-12-21T12:00:00Z',
    timetable: { status: 'ends-soon', feedStart: '2026-11-01', feedEnd: '2026-12-21', daysLeft: 0, checkedAt: null, importedOn: null },
    liveTrips: { status: 'ok', asOf: '2026-12-21T11:59:50Z', ageSeconds: 10 },
    liveBuses: { status: 'ok', asOf: '2026-12-21T11:59:50Z', ageSeconds: 10 },
    alerts: { status: 'ok', asOf: '2026-12-21T11:59:00Z', ageSeconds: 60 },
    roadEvents: ok,
    parkAndRide: ok,
    usage: { since: '2026-12-21T10:00:00Z', tools: {} },
    reliability: { tripsTracked: 0, observationsLastHour: 0, finishedWithObservationShare: null },
    disk: { status: 'ok', freeBytes: 500_000_000, totalBytes: 1_000_000_000 },
  };
  const summary = describeStatus(status, 'fr', Date.parse('2026-12-21T12:00:00Z'));
  const row = summary.rows.find((item) => item.key === 'timetable');
  assert.match(row?.text ?? '', /\(0 jour\)/);
});
