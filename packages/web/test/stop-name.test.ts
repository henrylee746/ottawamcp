import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stopName } from '../src/stop-name.ts';

const cases: [feed: string, english: string, french?: string][] = [
  ["TUNNEY'S PASTURE", "Tunney's Pasture"],
  ['BANK / RIDEAU', 'Bank / Rideau'],
  ["PLACE D'ORLÉANS", "Place d'Orléans"],
  ["JEANNE-D'ARC N / LA CITÉ  ENTRANCE", "Jeanne-d'Arc N / La Cité Entrance"],
  ['OLD ST PATRICK / DE LA SALLE H.S.', 'Old St Patrick / De la Salle H.S.'],
  ['CAVANAGH / ÉLISABETH-BRUYÈRE', 'Cavanagh / Élisabeth-Bruyère'],
  ['ALLUMETTIÈRES / HÔTEL-DE-VILLE', 'Allumettières / Hôtel-de-Ville'],
  ["O'CONNOR / MCARTHUR", "O'Connor / McArthur"],
  ["THOMAS D'ARCY MCGEE SCHOOL", "Thomas D'Arcy McGee School"],
  ['BAYVIEW O-TRAIN WEST / OUEST', 'Bayview O-Train West / Ouest'],
  ['IRIS 2A', 'Iris 2A'],
  ['8TH LINE / NRC', '8th Line / NRC'],
  ['CARLING E/B', 'Carling E/B'],
  ['D.R.D.C.', 'D.R.D.C.'],
  ['ORLÉANS PARK & RIDE ~ PARC-O-BUS ORLÉANS', 'Orléans Park & Ride', 'Parc-O-Bus Orléans'],
  ["Dow's Lake ~ Lac Dow", "Dow's Lake", 'Lac Dow'],
  ['Lester B. Pearson', 'Lester B. Pearson'],
];

for (const [feed, english, french = english] of cases) {
  test(`${feed} reads ${english}`, () => {
    assert.equal(stopName(feed, 'en'), english);
    assert.equal(stopName(feed, 'fr'), french);
  });
}
