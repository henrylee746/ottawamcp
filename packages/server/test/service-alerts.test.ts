import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { alertsFor, createServiceAlertFeed, type FetchText, readServiceAlerts } from '../src/live/service-alerts.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { nextDepartures, nextDeparturesInput, nextDeparturesOutput, nextDeparturesText } from '../src/tools/next-departures.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { FIXTURES, fixtureSchedule } from './helpers.ts';
import { tinyCity } from './tiny-city.ts';

/** OC Transpo's English and French feeds as they were on 2026-12-17. */
const SAVED = { en: readFileSync(join(FIXTURES, 'service-alerts-en.xml'), 'utf8'), fr: readFileSync(join(FIXTURES, 'service-alerts-fr.xml'), 'utf8') };

/** A feed in the same shape, for kinds of notice the saved one does not have. */
function feedOf(...items: { id: number; title: string; routes?: string; html: string }[]): string {
  const xml = items.map(
    ({ id, title, routes = '', html }) => `
		<item>
			<title><![CDATA[${title}]]></title>
			<pubDate>Mon, 08 Mar 2027 06:15:00 EST</pubDate>
			<category><![CDATA[Detours]]></category>
			<category><![CDATA[${routes && `affectedRoutes-${routes}`}]]></category>
			<link>https://www.octranspo.com/e/${id}</link>
			<description><![CDATA[March 08 2027 - <link href="/images/files/dist/custom-style.css" rel="stylesheet" /><!-- don't copy above line -->
${html}]]></description>
			<guid>https://www.octranspo.com/e/${id}</guid>
		</item>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n\t<channel>\n\t\t<title>OC Transpo - Live Updates</title>${xml.join('')}\n\t</channel>\n</rss>`;
}

const LINE_1 = {
  id: 900001,
  title: 'Line 1: R1 buses replace trains between Tunney’s Pasture and Blair',
  html: '<p>Until 2:00 pm, R1 buses replace O-Train Line 1 trains between Tunney&rsquo;s Pasture and Blair stations.</p><h4>Affected stops</h4><p>All Line 1 stations.</p>',
};
const SNOW = {
  id: 900002,
  title: 'Snow detour: Route 95',
  routes: '95',
  html: '<p>Because of snow, route 95 is detoured off the hill on Rideau.</p>',
};
const STOP_ONLY = {
  id: 900003,
  title: 'Stop impacts: #3009 -- Rideau A closed',
  html: '<p>Rideau A is closed. Use the stop across the street.</p><h4>Affected stops</h4><p>#3009 -- Rideau A</p>',
};
const ELSEWHERE = { id: 900004, title: 'Detour: Route 61', routes: '61', html: '<p>Route 61 is detoured.</p>' };

const fetching = (byLanguage: { en: string; fr?: string }): FetchText => async (url) => (url.includes('updates-fr') ? (byLanguage.fr ?? byLanguage.en) : byLanguage.en);
const NOW = Temporal.Instant.from('2027-03-09T12:55:00Z'); // Tue 07:55 in Ottawa

describe('OC Transpo alerts feed', () => {
  test('reads each notice of the saved feed with its routes, stops and opening text', () => {
    const alerts = readServiceAlerts(SAVED.en);
    assert.equal(alerts.length, 19);
    assert.deepEqual(alerts[0], {
      id: '270415',
      header: 'Detour: Routes 61, 62, 63 during overnight closure of WB 417 off-ramp to Bayshore',
      description:
        'From 11:00 pm on Thursday, December 17 until 3:00 am on Friday, December 18, the westbound Highway 417 off-ramp to Bayshore Drive will be ' +
        'closed for the relocation of traffic barriers. Westbound routes 61, 62, and 63 will be detoured along Greenbank Road, Baseline Road, and ' +
        'Richmond Road (between Pinecrest and Bayshore Stations), before continuing on their regular routes. Please allow extra time…',
      routes: ['61', '62', '63'],
      stops: [],
      published: Date.parse('2026-12-15T10:35:00-05:00') / 1000,
      url: 'https://www.octranspo.com/e/270415',
    });
    const relocation = alerts.find(({ id }) => id === '270360')!;
    assert.deepEqual(relocation.routes, ['11', '153']);
    assert.ok(relocation.stops.includes('4927'));
    const washrooms = alerts.find(({ id }) => id === '270167')!;
    assert.equal(washrooms.description, 'The men\'s washrooms are closed at Blair Station. We apologize for the inconvenience caused.');
    assert.equal(alerts.find(({ id }) => id === '270139')!.routes[0], '39', 'N39 is route 39 in the timetable');
  });

  test('riders of route 99, and of every other route a Limebank opening names, see that notice', () => {
    const alerts = readServiceAlerts(SAVED.en);
    const limebank = (route: string) =>
      alertsFor(alerts, [route], [])
        .filter(({ id }) => id === '266714' || id === '267793')
        .map(({ id }) => id);
    for (const route of ['99', '70', '73', '74', '110', '198', '283', '299']) {
      assert.deepEqual(limebank(route), ['267793', '266714'], route);
    }
    for (const notARoute of ['10', '00', '12', '15', '18', '2025', '2026']) {
      assert.deepEqual(limebank(notARoute), [], notARoute);
    }
    const on = (route: string) => alertsFor(alerts, [route], []).map(({ id }) => id);
    assert.equal(on('4927').includes('270360'), false, 'stop #4927');
    assert.equal(on('7468').includes('270238'), false, 'stop #7468');
    assert.equal(on('3027').includes('267205'), false, 'stop #3027');
    assert.equal(on('6').includes('267205'), false, '6 am');
    assert.equal(on('7').includes('267205'), false, '24/7');
  });

  test('in French, keeps the routes and stops of the English feed, which lists more stops', async () => {
    const feed = createServiceAlertFeed(fetching(SAVED));
    const reading = await feed.alerts('fr');
    assert.equal(reading.status, 'checked');
    const relocation = reading.status === 'checked' ? reading.feed.alerts.find(({ id }) => id === '270360')! : null;
    assert.match(relocation!.header, /^Déviation et déplacement d'arrêts/);
    assert.match(relocation!.description, /^À partir du mercredi 9 décembre/);
    assert.ok(relocation!.stops.includes('4927'));
    assert.equal(relocation!.url, 'https://www.octranspo.com/f/270360');
  });

  test('O-Train and R1 notices name route 1, snow detours name their routes', () => {
    const [line1, snow] = readServiceAlerts(feedOf(LINE_1, SNOW));
    assert.deepEqual(line1!.routes, ['1']);
    assert.equal(line1!.description, 'Until 2:00 pm, R1 buses replace O-Train Line 1 trains between Tunney’s Pasture and Blair stations.');
    assert.deepEqual(snow!.routes, ['95']);
  });

  test('a feed that fails or is not RSS leaves alerts unchecked, and is read at most once a minute', async () => {
    let calls = 0;
    let clock = 0;
    const down = createServiceAlertFeed(async () => {
      calls++;
      throw new Error('HTTP 503');
    }, () => clock);
    for (const broken of [down, createServiceAlertFeed(async () => '<html>Maintenance</html>')]) {
      assert.deepEqual(await broken.alerts('en'), { status: 'unavailable', reason: 'OC Transpo’s alerts feed did not answer.' });
    }
    await down.alerts('en');
    assert.equal(calls, 1);
    clock += 61_000;
    await down.alerts('en');
    assert.equal(calls, 2);
  });

  test('skips a malformed item, guards invalid numeric entities, truncates spaceless text, and strips non-http links', () => {
    const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Live</title>
      <item><title></title><link>bad</link><pubDate>nope</pubDate></item>
      <item><title><![CDATA[Bad entity &#99999999; &#x110000;]]></title><pubDate>Mon, 08 Mar 2027 06:15:00 EST</pubDate>
        <link>javascript:alert(1)//900099</link><description><![CDATA[${'a'.repeat(500)}]]></description></item>
      <item><title><![CDATA[Valid notice]]></title><pubDate>Mon, 08 Mar 2027 06:15:00 EST</pubDate>
        <link>https://www.octranspo.com/e/900100</link><description><![CDATA[Normal text.]]></description></item>
    </channel></rss>`;
    const alerts = readServiceAlerts(xml);
    assert.equal(alerts.length, 2);
    assert.equal(alerts[0]!.url, '');
    assert.ok(alerts[0]!.description.length <= 401);
    assert.equal(alerts[1]!.id, '900100');
  });
});

describe('alerts in answers', () => {
  let schedule: Schedule;
  before(async () => {
    schedule = await fixtureSchedule();
  });
  const NO_LIVE = { status: 'unavailable', reason: 'off' } as const;

  async function board(input: Record<string, unknown>, feed = createServiceAlertFeed(fetching({ en: feedOf(LINE_1, SNOW, STOP_ONLY, ELSEWHERE) }))) {
    const parsed = nextDeparturesInput.parse({ stop_code: '3009', limit: 2, ...input });
    return nextDeparturesOutput.parse(
      nextDepartures({ schedule, live: NO_LIVE, buses: NO_LIVE, alerts: await feed.alerts(parsed.language), now: NOW }, parsed),
    );
  }

  test('next_departures lists notices for the stop and for the routes on the board', async () => {
    const result = await board({});
    assert.deepEqual(
      result.departures.map(({ route }) => route),
      ['95', '1'],
    );
    assert.deepEqual(
      result.service_alerts.map(({ header }) => header),
      [LINE_1.title, SNOW.title, STOP_ONLY.title],
    );
    assert.equal(result.alert_check.status, 'checked');
    assert.deepEqual(result.service_alerts[0], {
      id: '900001',
      header: LINE_1.title,
      description: 'Until 2:00 pm, R1 buses replace O-Train Line 1 trains between Tunney’s Pasture and Blair stations.',
      routes: ['1'],
      stops: [],
      published: '2027-03-08T06:15:00-05:00',
      url: 'https://www.octranspo.com/e/900001',
    });
    assert.match(
      nextDeparturesText(result),
      /OC Transpo alert: Line 1: R1 buses replace trains between Tunney’s Pasture and Blair\. Until 2:00 pm, R1 buses replace/,
    );
  });

  test('next_departures for one route leaves out notices about the others', async () => {
    const result = await board({ route: '95' });
    assert.deepEqual(
      result.service_alerts.map(({ id }) => id),
      ['900002', '900003'],
    );
  });

  test('next_departures says when alerts could not be checked', async () => {
    const result = await board({}, createServiceAlertFeed(async () => Promise.reject(new Error('timeout'))));
    assert.deepEqual(result.service_alerts, []);
    assert.equal(result.alert_check.status, 'unavailable');
    assert.match(nextDeparturesText(result), /OC Transpo alerts could not be checked: OC Transpo’s alerts feed did not answer\./);
  });

  test('commute_advice attaches notices to the rides whose route or stops they name', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [3000, 0], C: [6000, 0] },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 08:10'] },
        { route: '8', calls: ['B 08:15', 'C 08:25'] },
      ],
    });
    const alerts = createServiceAlertFeed(
      fetching({
        en: feedOf(
          { id: 1, title: 'Snow detour: Route 7', routes: '7', html: '<p>Route 7 is detoured because of snow.</p>' },
          { id: 2, title: 'Stop impacts: #1003 -- C closed', html: '<p>Stop C is closed.</p>' },
          ELSEWHERE,
        ),
      }),
    );
    const { result } = await commuteAdvice(
      { schedule: city.schedule, live: createLiveFeed(undefined), alerts, traffic: createTrafficFeeds(async () => ({ events: [] })), now: NOW },
      commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('C') }),
    );
    const parsed = commuteAdviceOutput.parse(result);
    const rides = parsed.options[0]!.legs.filter((leg) => leg.kind === 'ride');
    assert.deepEqual(
      rides.map((ride) => [ride.route, ride.service_alerts.map(({ id }) => id)]),
      [
        ['7', ['1']],
        ['8', ['2']],
      ],
    );
    assert.equal(parsed.alert_check.status, 'checked');
    assert.match(commuteAdviceText(parsed), /Route 7 to .*\n {6}OC Transpo alert: Snow detour: Route 7\. Route 7 is detoured because of snow\./);
    assert.ok(parsed.notes.includes('OC Transpo alerts are shown on the rides they name. Trip times do not account for detours.'));
  });
});
