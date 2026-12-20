import type { Language } from './language.ts';
import type { DayType, ReliabilityAgency, Tier } from './reliability-view.ts';

export type ReliabilityCopy = {
  title: string;
  description: string;
  navLabel: string;
  intro: string;
  bannerEmpty: string;
  bannerActive: (date: string, days: number) => string;
  bannerCaveat: string;
  agencyEmpty: (agency: ReliabilityAgency) => string;
  historyUnreadable: string;
  noRoutes: string;
  agencyLabel: string;
  agencies: Record<ReliabilityAgency, string>;
  routeLabel: string;
  routeOption: (route: string, name: string) => string;
  stopLabel: string;
  stopHint: string;
  stoWholeRouteNote: string;
  allStops: string;
  noRouteMatch: (route: string) => string;
  stopNotServed: (stop: string, route: string) => string;
  stopUnknown: (stop: string) => string;
  gridHeading: (agency: ReliabilityAgency, route: string, name: string, stop: string | null) => string;
  loading: string;
  overall: (percent: string) => string;
  overallNotEnough: string;
  viewLabel: string;
  heatmap: string;
  table: string;
  dayTypes: Record<DayType, string>;
  hour: string;
  notEnoughData: string;
  onTimeValue: (percent: string) => string;
  cellLabel: (day: string, hours: string, value: string) => string;
  heatmapCaption: string;
  legendLabel: string;
  tiers: Record<Tier, string>;
  detailNotEnough: string;
  progress: (have: number, need: number) => string;
  onTime: string;
  late: string;
  early: string;
  median: string;
  p90: string;
  cancelled: string;
  trips: string;
  daysCovered: string;
  observations: string;
  tableCaption: string;
  tableDay: string;
  tableOnTime: string;
  tableLate: string;
  tableMedian: string;
  tableP90: string;
  tableCancelled: string;
  tableTrips: string;
  tableDays: string;
};

export const RELIABILITY_COPY: Record<Language, ReliabilityCopy> = {
  en: {
    title: 'How often OC Transpo and STO buses run late',
    description: 'How often each OC Transpo and STO bus route ran on time, by day and hour, from live predictions this site has recorded.',
    navLabel: 'Page navigation',
    intro: 'Pick an agency, a route, and an OC Transpo stop if you like, to see how often its buses ran on time at each hour of the week. On time means from 1 minute early to 5 minutes late.',
    bannerEmpty:
      'Recording has only just started on this server, so there are no figures to show yet. Each hour needs enough trips over several days before it gets a figure. Come back in a few days.',
    bannerActive: (date, days) => (days < 1 ? `Recording began on ${date}, less than a day ago.` : `Recording began on ${date}, ${days === 1 ? '1 day' : `${days} days`} ago.`),
    bannerCaveat: "Figures are each agency's last live prediction before each bus passed the stop, not measured arrivals. The O-Train is not covered.",
    agencyEmpty: (agency) =>
      agency === 'sto' ? 'No STO delays have been recorded on this server yet.' : 'No OC Transpo delays have been recorded on this server yet.',
    historyUnreadable: 'The recorded history could not be read right now. Try again later.',
    noRoutes: 'The timetable has no OC Transpo or STO bus routes.',
    agencyLabel: 'Agency',
    agencies: { 'oc-transpo': 'OC Transpo', sto: 'STO' },
    routeLabel: 'Route',
    routeOption: (route, name) => (name === '' ? route : `${route}: ${name}`),
    stopLabel: 'Stop (optional)',
    stopHint: 'Type a stop name or its 4-digit code. Only stops on this route are listed.',
    stoWholeRouteNote: 'STO reliability is shown for the whole route.',
    allStops: 'All stops on route',
    noRouteMatch: (route) => `No stop on route ${route} matches that search.`,
    stopNotServed: (stop, route) => `Route ${route} does not stop at ${stop}. Showing all stops on the route.`,
    stopUnknown: (stop) => `No OC Transpo stop has code ${stop}. Showing all stops on the route.`,
    gridHeading: (agency, route, name, stop) =>
      agency === 'sto'
        ? `STO Route ${route}${name === '' ? '' : ` ${name}`}, all stops`
        : `Route ${route}${name === '' ? '' : ` ${name}`}${stop === null ? ', all stops' : `, at ${stop}`}`,
    loading: 'Loading',
    overall: (percent) => `All days and hours together: ${percent} on time.`,
    overallNotEnough: 'All days and hours together: not enough data yet.',
    viewLabel: 'View',
    heatmap: 'Heatmap',
    table: 'Table',
    dayTypes: { weekday: 'Weekday', saturday: 'Saturday', sunday: 'Sunday' },
    hour: 'Hour',
    notEnoughData: 'Not enough data',
    onTimeValue: (percent) => `${percent} on time`,
    cellLabel: (day, hours, value) => `${day}, ${hours}: ${value}`,
    heatmapCaption: 'Share of buses on time, by day and hour. Select an hour for its details.',
    legendLabel: 'Key',
    tiers: {
      high: '85% or more on time',
      mid: '70% to 84%',
      low: '50% to 69%',
      poor: 'Under 50%',
      none: 'Not enough data',
    },
    detailNotEnough: 'An hour gets a figure once it has enough observations, trips and days. So far it has:',
    progress: (have, need) => `${have} / ${need}`,
    onTime: 'On time (1 min early to 5 min late)',
    late: 'More than 5 min late',
    early: 'More than 1 min early',
    median: 'Median delay',
    p90: '9 in 10 buses no later than',
    cancelled: 'Cancelled trips',
    trips: 'Trips',
    daysCovered: 'Days recorded',
    observations: 'Observations',
    tableCaption: 'Every day and hour, as a table.',
    tableDay: 'Day',
    tableOnTime: 'On time',
    tableLate: '> 5 min late',
    tableMedian: 'Median',
    tableP90: '90th pct',
    tableCancelled: 'Cancelled',
    tableTrips: 'Trips',
    tableDays: 'Days',
  },
  fr: {
    title: "Les autobus d'OC Transpo et de la STO sont-ils à l'heure?",
    description: "La ponctualité de chaque circuit d'autobus d'OC Transpo et de la STO, par jour et par heure, d'après les prévisions en temps réel enregistrées par ce site.",
    navLabel: 'Navigation de la page',
    intro: "Choisissez un organisme, un circuit et un arrêt d'OC Transpo si vous voulez, pour voir à quelle fréquence ses autobus ont été à l'heure à chaque heure de la semaine. À l'heure veut dire de 1 minute d'avance à 5 minutes de retard.",
    bannerEmpty:
      "L'enregistrement vient de commencer sur ce serveur, il n'y a donc encore aucun chiffre à afficher. Chaque heure a besoin d'assez de trajets sur plusieurs jours avant d'avoir un chiffre. Revenez dans quelques jours.",
    bannerActive: (date, days) =>
      days < 1 ? `L'enregistrement a commencé le ${date}, il y a moins d'un jour.` : `L'enregistrement a commencé le ${date}, il y a ${days === 1 ? '1 jour' : `${days} jours`}.`,
    bannerCaveat:
      "Les chiffres sont la dernière prévision en temps réel de chaque organisme avant le passage de l'autobus à l'arrêt, pas des arrivées mesurées. L'O-Train n'est pas couvert.",
    agencyEmpty: (agency) =>
      agency === 'sto' ? "Aucun retard de la STO n'a encore été enregistré sur ce serveur." : "Aucun retard d'OC Transpo n'a encore été enregistré sur ce serveur.",
    historyUnreadable: "L'historique enregistré n'a pas pu être lu pour le moment. Réessayez plus tard.",
    noRoutes: "L'horaire n'a aucun circuit d'autobus d'OC Transpo ni de la STO.",
    agencyLabel: 'Organisme',
    agencies: { 'oc-transpo': 'OC Transpo', sto: 'STO' },
    routeLabel: 'Circuit',
    routeOption: (route, name) => (name === '' ? route : `${route} : ${name}`),
    stopLabel: 'Arrêt (facultatif)',
    stopHint: "Entrez le nom d'un arrêt ou son code à 4 chiffres. Seuls les arrêts de ce circuit sont proposés.",
    stoWholeRouteNote: "La fiabilité de la STO est affichée pour l'ensemble du circuit.",
    allStops: 'Tous les arrêts du circuit',
    noRouteMatch: (route) => `Aucun arrêt du circuit ${route} ne correspond à cette recherche.`,
    stopNotServed: (stop, route) => `Le circuit ${route} ne s'arrête pas au ${stop}. Voici tous les arrêts du circuit.`,
    stopUnknown: (stop) => `Aucun arrêt d'OC Transpo n'a le code ${stop}. Voici tous les arrêts du circuit.`,
    gridHeading: (agency, route, name, stop) =>
      agency === 'sto'
        ? `Circuit ${route} de la STO${name === '' ? '' : ` ${name}`}, tous les arrêts`
        : `Circuit ${route}${name === '' ? '' : ` ${name}`}${stop === null ? ', tous les arrêts' : `, à l'arrêt ${stop}`}`,
    loading: 'Chargement',
    overall: (percent) => `Tous les jours et toutes les heures : ${percent} à l'heure.`,
    overallNotEnough: 'Tous les jours et toutes les heures : pas encore assez de données.',
    viewLabel: 'Affichage',
    heatmap: 'Carte thermique',
    table: 'Tableau',
    dayTypes: { weekday: 'Semaine', saturday: 'Samedi', sunday: 'Dimanche' },
    hour: 'Heure',
    notEnoughData: 'Pas assez de données',
    onTimeValue: (percent) => `${percent} à l'heure`,
    cellLabel: (day, hours, value) => `${day}, ${hours} : ${value}`,
    heatmapCaption: "Part des autobus à l'heure, par jour et par heure. Choisissez une heure pour voir le détail.",
    legendLabel: 'Légende',
    tiers: {
      high: "85 % ou plus à l'heure",
      mid: '70 % à 84 %',
      low: '50 % à 69 %',
      poor: 'Moins de 50 %',
      none: 'Pas assez de données',
    },
    detailNotEnough: "Une heure a un chiffre quand elle a assez d'observations, de trajets et de jours. Pour l'instant, elle a :",
    progress: (have, need) => `${have} / ${need}`,
    onTime: "À l'heure (1 min d'avance à 5 min de retard)",
    late: 'Plus de 5 min de retard',
    early: "Plus de 1 min d'avance",
    median: 'Retard médian',
    p90: 'Pas plus tard que ceci pour 9 autobus sur 10',
    cancelled: 'Trajets annulés',
    trips: 'Trajets',
    daysCovered: 'Jours enregistrés',
    observations: 'Observations',
    tableCaption: 'Chaque jour et chaque heure, sous forme de tableau.',
    tableDay: 'Jour',
    tableOnTime: "À l'heure",
    tableLate: '> 5 min de retard',
    tableMedian: 'Médiane',
    tableP90: '90e centile',
    tableCancelled: 'Annulés',
    tableTrips: 'Trajets',
    tableDays: 'Jours',
  },
};
