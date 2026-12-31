import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { estimateFare, FareEstimateSchema } from '../src/fares.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceReply, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { tinyCity } from './tiny-city.ts';

const OTTAWA = 'America/Toronto';
const NOW = Temporal.Instant.from('2027-03-09T07:30-05:00');
const EMPTY_TRAFFIC = createTrafficFeeds(async () => ({ events: [] }));

describe('estimateFare', () => {
  test('returns null for empty rides', () => {
    assert.equal(estimateFare([], OTTAWA), null);
  });

  test('single OC Transpo ride uses PRESTO / O-Payment and cash fares', () => {
    const fare = FareEstimateSchema.parse(
      estimateFare([{ agency: 'oc-transpo', depart: '2027-03-09T08:00:00-05:00' }], OTTAWA),
    );
    assert.equal(fare.currency, 'CAD');
    assert.equal(fare.amount, 4.1);
    assert.equal(fare.cash_amount, 4.15);
    assert.equal(fare.agency, 'oc-transpo');
    assert.equal(fare.transfers_included, true);
    assert.match(fare.note, /^Adult single-ride estimate from published fares/);
    assert.doesNotMatch(fare.note, /more than one transfer window/);
  });

  test('single STO ride uses 2027 Multi e-wallet and cash fares', () => {
    const fare = FareEstimateSchema.parse(
      estimateFare([{ agency: 'sto', depart: '2027-03-09T08:00:00-05:00' }], OTTAWA),
    );
    assert.equal(fare.currency, 'CAD');
    assert.equal(fare.amount, 4.1);
    assert.equal(fare.cash_amount, 4.75);
    assert.equal(fare.agency, 'sto');
    assert.equal(fare.transfers_included, true);
  });

  test('OC Transpo transfer at +85 min during weekday midday stays one fare', () => {
    const fare = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-09T08:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-09T09:25:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.amount, 4.1);
    assert.equal(fare?.cash_amount, 4.15);
    assert.equal(fare?.transfers_included, true);
  });

  test('OC Transpo transfer at +95 min during weekday midday triggers a second fare', () => {
    const fare = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-09T08:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-09T09:35:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.amount, 8.2);
    assert.equal(fare?.cash_amount, 8.3);
    assert.equal(fare?.agency, 'oc-transpo');
    assert.equal(fare?.transfers_included, false);
    assert.match(fare?.note ?? '', /more than one transfer window/);
  });

  test('OC Transpo transfer at +100 min during weekday afternoon uses 105-min window', () => {
    const fare = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-09T16:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-09T17:40:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.amount, 4.1);
    assert.equal(fare?.transfers_included, true);
  });

  test('OC Transpo late-night boarding at 23:00 stays valid until 04:30 next day', () => {
    const fare = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-09T23:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-10T03:30:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.amount, 4.1);
    assert.equal(fare?.transfers_included, true);
  });

  test('OC Transpo early-morning boarding before 02:45 stays valid until 04:30 same day', () => {
    const within = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-10T01:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-10T04:30:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(within?.transfers_included, true);
    assert.equal(within?.amount, 4.1);

    const after = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-10T01:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-10T04:31:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(after?.transfers_included, false);
    assert.equal(after?.amount, 8.2);
  });

  test('OC Transpo weekend daytime uses conservative 90-min window', () => {
    // 2027-03-13 is Saturday
    const fare = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-13T16:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-13T17:35:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.transfers_included, false);
    assert.equal(fare?.amount, 8.2);
  });

  test('STO to OC Transpo transfer at +110 min stays a single STO fare', () => {
    const fare = estimateFare(
      [
        { agency: 'sto', depart: '2027-03-09T08:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-09T09:50:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.amount, 4.1);
    assert.equal(fare?.cash_amount, 4.75);
    assert.equal(fare?.agency, 'sto');
    assert.equal(fare?.transfers_included, true);
  });

  test('STO card fare changes at midnight Ottawa time on 2027-01-01', () => {
    const card = (depart: string) => estimateFare([{ agency: 'sto', depart }], OTTAWA)?.amount;
    assert.equal(card('2026-12-31T23:59:00-05:00'), 4);
    assert.equal(card('2027-01-01T00:00:00-05:00'), 4.1);
    assert.equal(card('2027-01-01T04:59:00Z'), 4);
    assert.equal(card('2027-01-01T05:00:00Z'), 4.1);
  });

  test('a 2026 STO fare still covers a transfer boarded in 2027', () => {
    const fare = estimateFare(
      [
        { agency: 'sto', depart: '2026-12-31T23:30:00-05:00' },
        { agency: 'sto', depart: '2027-01-01T00:30:00-05:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.amount, 4);
    assert.equal(fare?.transfers_included, true);
  });

  test('French note text when language is fr', () => {
    const single = estimateFare([{ agency: 'oc-transpo', depart: '2027-03-09T08:00:00-05:00' }], OTTAWA, 'fr');
    assert.match(single?.note ?? '', /Estimation adulte pour un passage selon les tarifs publiés/);
    assert.doesNotMatch(single?.note ?? '', /dépasse une fenêtre/);

    const multi = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-09T08:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-09T10:00:00-05:00' },
      ],
      OTTAWA,
      'fr',
    );
    assert.match(multi?.note ?? '', /Le trajet dépasse une fenêtre de correspondance\./);
  });

  test('handles DST spring-forward overnight transfer window cleanly', () => {
    // 2027-03-14 is spring-forward day in America/Toronto (02:00 EST -> 03:00 EDT)
    const fare = estimateFare(
      [
        { agency: 'oc-transpo', depart: '2027-03-13T23:00:00-05:00' },
        { agency: 'oc-transpo', depart: '2027-03-14T04:15:00-04:00' },
      ],
      OTTAWA,
    );
    assert.equal(fare?.transfers_included, true);
    assert.equal(fare?.amount, 4.1);
  });
});

describe('commute_advice fare integration', () => {
  test('returns fare on transit options, keeps it in brief, and renders it in text', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [3000, 0] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'] }],
    });
    const deps = { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: EMPTY_TRAFFIC, now: NOW };
    const full = commuteAdviceOutput.parse(
      (await commuteAdvice(deps, commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('B') }))).result,
    );
    assert.equal(full.options[0]?.fare?.amount, 4.1);
    assert.equal(full.options[0]?.fare?.cash_amount, 4.15);
    assert.match(commuteAdviceText(full), /\$4\.10 CAD \(cash \$4\.15\)/);

    const brief = commuteAdviceReply.parse(
      (await commuteAdvice(deps, commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('B'), brief: true }))).result,
    );
    assert.equal(brief.options[0]?.fare?.amount, 4.1);
    assert.match(commuteAdviceText(brief), /\$4\.10 CAD \(cash \$4\.15\)/);
  });

  test('returns null fare on walk-only option and omits it in brief', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [300, 0] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'] }],
    });
    const deps = { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: EMPTY_TRAFFIC, now: NOW };
    const full = commuteAdviceOutput.parse(
      (await commuteAdvice(deps, commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('B') }))).result,
    );
    const walkOption = full.options.find((option) => option.legs.every((leg) => leg.kind === 'walk'));
    assert.ok(walkOption);
    assert.equal(walkOption.fare, null);

    const brief = commuteAdviceReply.parse(
      (await commuteAdvice(deps, commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('B'), brief: true }))).result,
    );
    const briefWalk = brief.options.find((option) => option.legs.every((leg) => leg.kind === 'walk'));
    assert.ok(briefWalk);
    assert.ok(!('fare' in briefWalk));
    assert.doesNotMatch(commuteAdviceText(brief), /CAD/);
  });
});
