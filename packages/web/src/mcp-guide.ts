import type { Language } from './language.ts';

export type McpEndpoint = {
  readonly url: string;
  readonly isLocalhost: boolean;
};

export type ClientId = 'claude' | 'chatgpt' | 'gemini' | 'claude-code' | 'other-http';

export type CodeSnippet = {
  readonly label: string;
  readonly code: string;
};

export type InstallAction = {
  readonly label: string;
  readonly href: string;
  readonly client: ClientId;
  readonly external: boolean;
};

export type ClientSetup = {
  readonly id: ClientId;
  readonly label: string;
  readonly summary: string;
  readonly installAction?: InstallAction;
  readonly connectPrompt: CodeSnippet;
  readonly stepsHeading: string;
  readonly steps: readonly string[];
  readonly snippets: readonly CodeSnippet[];
  readonly collapseDetails: boolean;
};

export type ExamplePrompt = {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly tools: readonly string[];
};

export type ToolDoc = {
  readonly name: string;
  readonly summary: string;
};

export type McpGuideContent = {
  readonly title: string;
  readonly description: string;
  readonly intro: string;
  readonly navLabel: string;
  readonly backToPlanner: string;
  readonly evalLink: string;
  readonly playgroundLink: string;
  readonly otherLanguage: string;
  readonly copy: string;
  readonly copied: string;
  readonly copyFailed: string;
  readonly copiedStatus: string;
  readonly endpointHeading: string;
  readonly endpointLabel: string;
  readonly endpointIntro: string;
  readonly endpointLocalNote?: string;
  readonly clientsHeading: string;
  readonly clientsTablistLabel: string;
  readonly clients: readonly ClientSetup[];
  readonly oneClickNote: string;
  readonly promptsHeading: string;
  readonly promptsIntro: string;
  readonly promptToolsLabel: string;
  readonly prompts: readonly ExamplePrompt[];
  readonly toolsHeading: string;
  readonly tools: readonly ToolDoc[];
  readonly limitsHeading: string;
  readonly limits: readonly string[];
};

const DEFAULT_HOST = 'localhost:3000';
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function firstToken(value: string | null): string {
  return (value?.split(',')[0] ?? '').trim().replace(/\/+$/, '');
}

function parseProtocol(raw: string): 'http' | 'https' {
  const lower = raw.toLowerCase();
  return lower === 'https' || lower === 'http' ? lower : 'http';
}

const HOSTNAME_PATTERN = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*(?::\d{1,5})?$/;
const IPV6_HOST_PATTERN = /^\[[0-9A-Fa-f:]+\](?::\d{1,5})?$/;

function parseHost(raw: string, proto: 'http' | 'https'): { host: string; hostname: string } | null {
  if (!raw) return null;
  const candidate = raw === '::1' ? '[::1]' : raw;
  if (!HOSTNAME_PATTERN.test(candidate) && !IPV6_HOST_PATTERN.test(candidate)) return null;
  try {
    const parsed = new URL(`${proto}://${candidate}`);
    if (
      parsed.hostname === '' ||
      parsed.pathname !== '/' ||
      parsed.search !== '' ||
      parsed.hash !== '' ||
      parsed.username !== '' ||
      parsed.password !== ''
    ) {
      return null;
    }
    return { host: candidate, hostname: parsed.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

export function resolveMcpEndpoint(headers: { get(name: string): string | null }): McpEndpoint {
  const proto = parseProtocol(firstToken(headers.get('x-forwarded-proto')));
  const resolved =
    parseHost(firstToken(headers.get('x-forwarded-host')), proto) ??
    parseHost(firstToken(headers.get('host')), proto) ??
    { host: DEFAULT_HOST, hostname: 'localhost' };

  return {
    url: `${proto}://${resolved.host}/mcp`,
    isLocalhost: LOCAL_HOSTNAMES.has(resolved.hostname),
  };
}

const STDIO_CONFIG = '{\n  "mcpServers": {\n    "ottawa": {\n      "command": "npx",\n      "args": ["-y", "@ottawamcp/server"]\n    }\n  }\n}';
const STDIO_CLAUDE_CODE = 'claude mcp add ottawa -- npx -y @ottawamcp/server';

function httpConfig(url: string): string {
  return `{\n  "mcpServers": {\n    "ottawa": {\n      "url": ${JSON.stringify(url)}\n    }\n  }\n}`;
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function claudeInstallUrl(url: string): string {
  return `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=ottawa&connectorUrl=${encodeURIComponent(url)}`;
}

function cursorInstallUrl(url: string): string {
  const config = toBase64(JSON.stringify({ url }));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=ottawa&config=${encodeURIComponent(config)}`;
}

function buildClients(language: Language, endpoint: McpEndpoint): readonly ClientSetup[] {
  const { url, isLocalhost } = endpoint;
  if (language === 'fr') {
    return [
      {
        id: 'claude',
        label: 'Claude',
        summary: 'Connectez Claude sur le Web, sur ordinateur ou sur mobile avec un connecteur personnalisé.',
        ...(!isLocalhost
          ? {
              installAction: {
                label: 'Ajouter à Claude.ai',
                href: claudeInstallUrl(url),
                client: 'claude' as const,
                external: true,
              },
            }
          : {}),
        connectPrompt: {
          label: 'Adresse du serveur',
          code: url,
        },
        stepsHeading: 'Besoin d’aide ? Étapes manuelles',
        steps: [
          'Ouvrez Claude et allez dans Paramètres -> Connecteurs.',
          'Choisissez Ajouter un connecteur personnalisé et nommez-le ottawa.',
          `Collez ${url} comme adresse du serveur MCP distant, sans authentification, et enregistrez.`,
        ],
        snippets: [],
        collapseDetails: !isLocalhost,
      },
      {
        id: 'chatgpt',
        label: 'ChatGPT',
        summary:
          'OpenAI ne propose pas encore de lien d’installation en un clic. Ajoutez ottawa dans ChatGPT sur le Web avec un espace Business, Enterprise ou Edu (non offert sur les forfaits personnels).',
        connectPrompt: {
          label: 'Adresse du serveur',
          code: url,
        },
        stepsHeading: 'Étapes de configuration',
        steps: [
          'Ouvrez ChatGPT sur le Web dans votre espace Business, Enterprise ou Edu, puis Plugins.',
          `Cliquez sur +, choisissez Ajouter un serveur MCP personnalisé, nommez-le ottawa, collez ${url} et choisissez aucune authentification.`,
          'Créez-le comme plugin et installez-le.',
          'Dans une nouvelle conversation, tapez @ et choisissez le plugin ottawa avant de poser votre question.',
        ],
        snippets: [],
        collapseDetails: false,
      },
      {
        id: 'gemini',
        label: 'Gemini',
        summary:
          'Google ne propose pas encore de lien d’installation en un clic. Ajoutez ottawa dans Gemini sur le Web (réservé pour l’instant aux 18 ans et plus aux États-Unis, compte Google personnel, historique activé et Gemini en anglais).',
        connectPrompt: {
          label: 'Adresse du serveur',
          code: url,
        },
        stepsHeading: 'Étapes de configuration',
        steps: [
          'Ouvrez gemini.google.com dans un navigateur et allez dans Settings -> Connected Apps.',
          `Choisissez Add a custom app, collez ${url} et choisissez aucune authentification : ce serveur n’en demande pas.`,
          'L’application se connecte seulement sur le Web, pas dans l’application mobile.',
        ],
        snippets: [],
        collapseDetails: false,
      },
      {
        id: 'claude-code',
        label: 'Claude Code',
        summary: 'Collez cette invite dans Claude Code pour qu’il configure le serveur tout seul, ou lancez directement la commande dans votre terminal.',
        connectPrompt: {
          label: 'Invite à coller dans Claude Code',
          code: `Ajoute le serveur MCP distant ottawa à l’adresse ${url} (HTTP Streamable, sans authentification) en exécutant :\nclaude mcp add --transport http ottawa ${url}\nPuis exécute claude mcp list pour vérifier qu’il est connecté.`,
        },
        stepsHeading: 'Détails',
        steps: [
          'Collez la commande ci-dessous dans votre terminal si vous préférez configurer manuellement.',
          'Exécutez claude mcp list pour confirmer que ottawa est connecté.',
        ],
        snippets: [{ label: 'Terminal', code: `claude mcp add --transport http ottawa ${url}` }],
        collapseDetails: false,
      },
      {
        id: 'other-http',
        label: 'Autres applis',
        summary:
          'Installez en un clic dans Cursor, collez l’invite ci-dessous dans votre agent de code, ou ajoutez la configuration JSON ou stdio manuellement.',
        installAction: {
          label: 'Ajouter à Cursor',
          href: cursorInstallUrl(url),
          client: 'other-http',
          external: false,
        },
        connectPrompt: {
          label: 'Invite pour votre agent de code',
          code: `Configure le serveur MCP ottawa dans ce client. Il utilise HTTP Streamable à l’adresse ${url} sans authentification (entrée JSON sous mcpServers.ottawa : { "url": "${url}" }). Recharge les serveurs MCP si nécessaire et vérifie que les outils de transport d’Ottawa sont disponibles.`,
        },
        stepsHeading: 'Configuration JSON manuelle et mode local (stdio)',
        steps: [
          'Ouvrez la configuration MCP de votre client (pour Cursor, ~/.cursor/mcp.json ou .cursor/mcp.json dans votre projet).',
          'Ajoutez l’entrée ottawa sous mcpServers et enregistrez.',
          'Pour l’exécuter en local (stdio), il faut Node 24 ou plus récent, sans clone. Ajoutez l’entrée ci-dessous dans Claude Desktop (claude_desktop_config.json) ou enregistrez-la dans Claude Code.',
          'Le premier lancement local télécharge les horaires d’OC Transpo et de la STO et prend environ une minute. La recherche d’adresse reste inactive.',
        ],
        snippets: [
          { label: 'Configuration HTTP (JSON)', code: httpConfig(url) },
          { label: 'claude_desktop_config.json (stdio)', code: STDIO_CONFIG },
          { label: 'Claude Code (stdio)', code: STDIO_CLAUDE_CODE },
        ],
        collapseDetails: true,
      },
    ];
  }

  return [
    {
      id: 'claude',
      label: 'Claude',
      summary: 'Connect from Claude on the web, desktop, or mobile using a custom connector.',
      ...(!isLocalhost
        ? {
            installAction: {
              label: 'Add to Claude.ai',
              href: claudeInstallUrl(url),
              client: 'claude' as const,
              external: true,
            },
          }
        : {}),
      connectPrompt: {
        label: 'Server URL',
        code: url,
      },
      stepsHeading: 'Need help? Manual steps',
      steps: [
        'Open Claude and go to Settings -> Connectors.',
        'Choose Add custom connector and name it ottawa.',
        `Paste ${url} as the remote MCP server URL, with no authentication, and save.`,
      ],
      snippets: [],
      collapseDetails: !isLocalhost,
    },
    {
      id: 'chatgpt',
      label: 'ChatGPT',
      summary:
        'OpenAI does not offer a one-click install link yet. Add ottawa in ChatGPT on the web inside a Business, Enterprise, or Edu workspace (personal plans cannot add custom MCP servers).',
      connectPrompt: {
        label: 'Server URL',
        code: url,
      },
      stepsHeading: 'Setup steps',
      steps: [
        'Open ChatGPT on the web in your Business, Enterprise, or Edu workspace and go to Plugins.',
        `Click +, choose Add custom MCP server, name it ottawa, paste ${url}, and set authentication to none.`,
        'Create it as a plugin and install it.',
        'In a new chat, type @ and pick the ottawa plugin before you ask your question.',
      ],
      snippets: [],
      collapseDetails: false,
    },
    {
      id: 'gemini',
      label: 'Gemini',
      summary:
        'Google does not offer a one-click install link yet. Add ottawa in Gemini on the web (currently limited to 18+ in the US, personal Google account, History turned on, and Gemini set to English).',
      connectPrompt: {
        label: 'Server URL',
        code: url,
      },
      stepsHeading: 'Setup steps',
      steps: [
        'Open gemini.google.com in a browser and go to Settings -> Connected Apps.',
        `Choose Add a custom app, paste ${url}, and choose no authentication. This server needs none.`,
        'Connect it on the web. The mobile app cannot add a custom app.',
      ],
      snippets: [],
      collapseDetails: false,
    },
    {
      id: 'claude-code',
      label: 'Claude Code',
      summary: 'Paste this prompt into Claude Code so it configures the server for you, or run the command directly in your terminal.',
      connectPrompt: {
        label: 'Prompt to paste into Claude Code',
        code: `Add the ottawa remote MCP server at ${url} (Streamable HTTP, no authentication) by running:\nclaude mcp add --transport http ottawa ${url}\nThen run claude mcp list to confirm it is connected.`,
      },
      stepsHeading: 'Details',
      steps: [
        'Run the command below in your terminal if you prefer to set it up manually.',
        'Run claude mcp list to confirm ottawa is connected.',
      ],
      snippets: [{ label: 'Terminal', code: `claude mcp add --transport http ottawa ${url}` }],
      collapseDetails: false,
    },
    {
      id: 'other-http',
      label: 'Other apps',
      summary:
        'Install in one click in Cursor, paste the prompt below into your coding agent, or add the JSON or local stdio config manually.',
      installAction: {
        label: 'Add to Cursor',
        href: cursorInstallUrl(url),
        client: 'other-http',
        external: false,
      },
      connectPrompt: {
        label: 'Prompt for your coding agent',
        code: `Configure the ottawa MCP server in this client. It uses Streamable HTTP at ${url} with no authentication (JSON entry under mcpServers.ottawa: { "url": "${url}" }). Reload MCP servers if needed and confirm the Ottawa transit tools are available.`,
      },
      stepsHeading: 'Manual JSON & local stdio',
      steps: [
        'Open your client MCP config (for Cursor, ~/.cursor/mcp.json or .cursor/mcp.json in your project).',
        'Add the ottawa server entry under mcpServers and save.',
        'To run it locally over stdio, you need Node 24 or newer. No clone. Add the entry below to Claude Desktop (claude_desktop_config.json), or register it in Claude Code.',
        'The first local run downloads the OC Transpo and STO timetables and takes about a minute. Address search stays off.',
      ],
      snippets: [
        { label: 'HTTP configuration (JSON)', code: httpConfig(url) },
        { label: 'claude_desktop_config.json (stdio)', code: STDIO_CONFIG },
        { label: 'Claude Code (stdio)', code: STDIO_CLAUDE_CODE },
      ],
      collapseDetails: true,
    },
  ];
}

const PROMPTS: Readonly<Record<Language, readonly ExamplePrompt[]>> = {
  en: [
    {
      id: 'commute-construction',
      title: 'Commute, road work, and fare',
      prompt:
        'How do I get from 110 Laurier Ave W to Carleton University by 9:00 AM tomorrow, what is the estimated adult fare, and is any road construction on the bus route?',
      tools: ['find_place', 'commute_advice', 'road_events'],
    },
    {
      id: 'commute-filters',
      title: 'Filter modes or skip school routes',
      prompt:
        'Plan a trip from Barrhaven to Rideau Centre leaving at 8:00 AM, leaving out school, special-event, and STO routes. Is there an O-Train-only option?',
      tools: ['commute_advice'],
    },
    {
      id: 'bike-to-transit',
      title: 'Bike to a stop or station',
      prompt:
        'How do I get from Westboro to Carleton University if I bike to the nearest O-Train station or bus stop?',
      tools: ['find_place', 'commute_advice'],
    },
    {
      id: 'next-departures',
      title: 'Live departures at a stop',
      prompt: 'What are the next live bus departures from Tunney’s Pasture station right now?',
      tools: ['find_stop', 'next_departures'],
    },
    {
      id: 'day-timetables',
      title: 'Whole-day stop or route timetable',
      prompt: 'When does Route 7 run this Saturday, including short turns, and what is every scheduled departure at Rideau (3009) that day?',
      tools: ['route_schedule', 'stop_schedule'],
    },
    {
      id: 'elevator-status',
      title: 'O-Train status and elevator outages',
      prompt: 'Is O-Train Line 1 running normally right now, and are there any elevator outages at Blair Station?',
      tools: ['service_status', 'next_departures'],
    },
    {
      id: 'reliability',
      title: 'How often a route runs late',
      prompt: 'How reliable is Route 75 on weekday mornings around 8:00 AM? How often is it more than 5 minutes late?',
      tools: ['reliability'],
    },
    {
      id: 'live-buses',
      title: 'Track buses on a route',
      prompt: 'Where are Route 7 buses right now, and which stop is each one closest to?',
      tools: ['live_buses'],
    },
    {
      id: 'park-and-ride',
      title: 'Park & Ride into downtown',
      prompt:
        'Which Park & Ride lots are near Barrhaven, do they require a permit, and how long is the transit trip to Rideau Centre?',
      tools: ['park_and_ride', 'commute_advice'],
    },
  ],
  fr: [
    {
      id: 'commute-construction',
      title: 'Trajet, travaux et tarif',
      prompt:
        'Comment aller du 110, avenue Laurier Ouest à l’Université Carleton pour arriver avant 9 h demain, quel est le tarif adulte estimé, et y a-t-il des travaux routiers sur le parcours d’autobus ?',
      tools: ['find_place', 'commute_advice', 'road_events'],
    },
    {
      id: 'commute-filters',
      title: 'Filtrer les modes ou exclure des circuits',
      prompt:
        'Planifie un trajet de Barrhaven au Centre Rideau à 8 h en excluant les circuits scolaires, d’événements spéciaux et de la STO. Y a-t-il une option O-Train seulement ?',
      tools: ['commute_advice'],
    },
    {
      id: 'bike-to-transit',
      title: 'Vélo jusqu’à un arrêt ou une station',
      prompt:
        'Comment aller de Westboro à l’Université Carleton si je fais du vélo jusqu’à la station de l’O-Train ou l’arrêt le plus proche ?',
      tools: ['find_place', 'commute_advice'],
    },
    {
      id: 'next-departures',
      title: 'Prochains départs en temps réel',
      prompt: 'Quels sont les prochains départs d’autobus en temps réel à la station Tunney’s Pasture maintenant ?',
      tools: ['find_stop', 'next_departures'],
    },
    {
      id: 'day-timetables',
      title: 'Horaire complet d’une ligne ou d’un arrêt',
      prompt: 'À quelles heures circule la ligne 7 samedi, y compris les trajets partiels, et quels sont tous les départs prévus à Rideau (3009) ce jour-là ?',
      tools: ['route_schedule', 'stop_schedule'],
    },
    {
      id: 'elevator-status',
      title: 'État de l’O-Train et ascenseurs',
      prompt: 'La ligne 1 de l’O-Train fonctionne-t-elle normalement en ce moment, et y a-t-il des pannes d’ascenseur à la station Blair ?',
      tools: ['service_status', 'next_departures'],
    },
    {
      id: 'reliability',
      title: 'Fréquence des retards',
      prompt: 'Quelle est la fiabilité de la ligne 75 en semaine vers 8 h ? À quelle fréquence a-t-elle plus de 5 minutes de retard ?',
      tools: ['reliability'],
    },
    {
      id: 'live-buses',
      title: 'Suivre les autobus d’un circuit',
      prompt: 'Où se trouvent les autobus du circuit 7 en ce moment, et près de quel arrêt chacun passe-t-il ?',
      tools: ['live_buses'],
    },
    {
      id: 'park-and-ride',
      title: 'Parc-O-Bus vers le centre-ville',
      prompt:
        'Quels Parcs-O-Bus se trouvent près de Barrhaven, exigent-ils un permis et combien de temps dure le trajet vers le Centre Rideau ?',
      tools: ['park_and_ride', 'commute_advice'],
    },
  ],
};

const TOOLS: Readonly<Record<Language, readonly ToolDoc[]>> = {
  en: [
    {
      name: 'find_place',
      summary:
        'Ottawa-Gatineau street addresses, landmarks, and neighbourhoods, returning coordinates for commute_advice, road_events, and park_and_ride.',
    },
    {
      name: 'find_stop',
      summary: 'Stops by 4-digit stop code or name, ignoring case, accents, and word order, with location and serving routes.',
    },
    {
      name: 'find_route',
      summary: 'Routes by number or by words from the name or a destination, with agency, name (usually the two ends) and the destinations its trips display.',
    },
    {
      name: 'next_departures',
      summary:
        'Upcoming departures at a stop across all platforms, with route, headsign, live and scheduled time, minutes away, platform, extra buses, cancellations, and OC Transpo alerts (including elevator and station-only notices).',
    },
    {
      name: 'stop_schedule',
      summary:
        'Every scheduled OC Transpo departure at a stop on one service day, grouped by route and destination. After-midnight trips belong to that day and come last. Times are the timetable’s, not live.',
    },
    {
      name: 'route_schedule',
      summary:
        'Every trip of one OC Transpo or STO route on one service day, grouped by direction (including short turns), with first-stop departure times and map geometry metadata for drawing the route.',
    },
    {
      name: 'commute_advice',
      summary:
        'Transit trips between two stop codes or points (up to 3 transfers), leaving at or arriving by a time, with live bus times, 2026 adult single-ride fare estimates (card and cash), road events, and OC Transpo route, stop, station, and elevator alerts. Supports walk limit, bike-to-transit (or bike-only), travel modes, service exclusions (STO, school, special events), Park & Ride, and driving to an NCC Park and Cycle lot to bike the rest.',
    },
    {
      name: 'live_buses',
      summary: 'Current bus positions with nearest stop, direction, and report time, filtered by trip_id, route, or city-wide.',
    },
    {
      name: 'service_status',
      summary:
        'Active OC Transpo alerts (detours, closures, O-Train disruptions, station-only notices, and elevator/escalator outages tagged kind: "elevator") grouped by route or for one route such as "1", in English or French.',
    },
    {
      name: 'reliability',
      summary: 'How often a bus route has run late, from delays this server recorded: share on time, share over 5 minutes late, median and 90th percentile, by stop, hour and day type.',
    },
    {
      name: 'road_events',
      summary: 'Active construction, special events, and incidents nearest a stop or point, or city-wide by priority, in English or French.',
    },
    {
      name: 'park_and_ride',
      summary: 'Park & Ride lots with total spaces, accessible spaces, and permit rules, nearest a stop or point, in English or French.',
    },
  ],
  fr: [
    {
      name: 'find_place',
      summary:
        'Adresses, lieux d’intérêt et quartiers d’Ottawa-Gatineau, avec coordonnées pour commute_advice, road_events et park_and_ride.',
    },
    {
      name: 'find_stop',
      summary: 'Arrêts par code à 4 chiffres ou par nom (sans égard à la casse, aux accents ni à l’ordre des mots), avec emplacement et circuits.',
    },
    {
      name: 'find_route',
      summary: 'Circuits par numéro ou par mots du nom ou d’une destination, avec organisme, nom (le plus souvent les deux extrémités) et destinations affichées par les parcours.',
    },
    {
      name: 'next_departures',
      summary:
        'Prochains départs à un arrêt sur tous ses quais, avec circuit, destination, heure prévue et en temps réel, minutes restantes, quai, autobus supplémentaires, annulations et avis d’OC Transpo (y compris ascenseurs et avis de station).',
    },
    {
      name: 'stop_schedule',
      summary:
        'Tous les départs prévus d’OC Transpo à un arrêt un jour de service, regroupés par circuit et destination. Les départs après minuit restent sur ce jour de service et viennent en dernier. Heures de l’horaire, pas en temps réel.',
    },
    {
      name: 'route_schedule',
      summary:
        'Tous les trajets d’une ligne d’OC Transpo ou de la STO un jour de service, regroupés par direction (y compris les trajets partiels), avec les heures de départ du premier arrêt et les métadonnées cartographiques de la ligne.',
    },
    {
      name: 'commute_advice',
      summary:
        'Trajets entre deux arrêts ou points (jusqu’à 3 correspondances), départ à ou arrivée avant une heure, avec prévisions d’autobus, estimation du tarif adulte 2026 (carte et comptant), perturbations routières et avis d’OC Transpo (circuits, arrêts, stations et ascenseurs). Gère la distance de marche, le vélo vers le transport en commun (ou vélo seul), le mode, les exclusions (STO, scolaire, événements spéciaux), le Parc-O-Bus et le trajet en voiture jusqu’à un parc-o-vélo de la CCN, puis à vélo.',
    },
    {
      name: 'live_buses',
      summary: 'Positions actuelles des autobus avec arrêt le plus proche, direction et heure du relevé, par trip_id, par circuit ou dans toute la ville.',
    },
    {
      name: 'service_status',
      summary:
        'Avis d’OC Transpo en vigueur (détours, fermetures, perturbations de l’O-Train, avis de station et pannes d’ascenseur marquées kind: "elevator"), regroupés par circuit ou pour un seul circuit comme « 1 », en français ou en anglais.',
    },
    {
      name: 'reliability',
      summary: 'Fréquence des retards d’un circuit d’autobus, d’après les retards enregistrés par ce serveur : part à l’heure, part de plus de 5 minutes de retard, médiane et 90e centile, par arrêt, heure et type de jour.',
    },
    {
      name: 'road_events',
      summary: 'Travaux, événements spéciaux et incidents en cours, près d’un arrêt ou d’un point, ou à l’échelle de la ville, en français ou en anglais.',
    },
    {
      name: 'park_and_ride',
      summary: 'Parcs-O-Bus avec places totales, places accessibles et règles de permis, près d’un arrêt ou d’un point, en français ou en anglais.',
    },
  ],
};

const LIMITS: Readonly<Record<Language, readonly string[]>> = {
  en: [
    'Uses public OC Transpo and STO GTFS and GTFS-realtime feeds, OC Transpo’s Live Updates RSS feed, City of Ottawa traffic feeds, and National Capital Commission (NCC) parking data. When no API key is configured or an agency does not answer, times fall back to the timetable and say so. This project is not affiliated with OC Transpo, the STO, the NCC, or the City of Ottawa.',
    'OC Transpo’s public live feed covers buses only: O-Train times are always scheduled. Park & Ride data shows total capacity only, with no live count of free spaces.',
    'commute_advice matches road events within 40 m of a bus path during the scheduled ride, and attaches OC Transpo detour, stop, station, and elevator notices. Trip times and paths do not adjust for detours.',
    'Fare estimates use published 2026 adult single-ride rates (OC Transpo PRESTO/O-Payment $4.10, cash $4.15; STO Multi e-wallet $4.00, cash $4.75) with official transfer windows. Discounts, passes, and paper transfer quirks are not applied.',
    'With bike: true, commute_advice bikes to and from stops at about 15 km/h (up to 3 km around each end, or bike-only up to 8 km) and adds 60 seconds to lock or unlock. Transfers stay on foot, and car one-way restrictions are not enforced on bikes yet.',
    'With drive_then_bike: true, commute_advice drives to an NCC Park and Cycle lot on the way and bikes from there. The drive is a straight-line distance, not routed or timed: the option starts at the lot. The NCC does not publish free spaces, so check the posted signs.',
    'find_place searches a local OpenStreetMap index of the urban area of Ottawa and Gatineau. It does not find postal codes, misspellings or rural addresses outside that area. Stop search and map coordinates still work.',
  ],
  fr: [
    'Utilise les données publiques GTFS et GTFS-realtime d’OC Transpo et de la STO, le flux RSS Live Updates d’OC Transpo, les flux de circulation de la Ville d’Ottawa et les données de stationnement de la Commission de la capitale nationale (CCN). Sans clé d’API ou si un organisme ne répond pas, les heures reviennent à l’horaire et l’indiquent. Ce projet n’est pas affilié à OC Transpo, à la STO, à la CCN ni à la Ville d’Ottawa.',
    'Le flux en temps réel public d’OC Transpo couvre seulement les autobus : l’O-Train reste toujours à l’horaire. Les Parcs-O-Bus indiquent la capacité totale, sans nombre de places libres en direct.',
    'commute_advice associe les perturbations routières situées à moins de 40 m du parcours d’autobus pendant le trajet, et affiche les avis d’OC Transpo (détours, arrêts, stations et ascenseurs). Les heures et les tracés ne tiennent pas compte des détours.',
    'Les estimations tarifaires utilisent les tarifs adultes 2026 pour un passage (OC Transpo PRESTO/O-Paiement 4,10 $, comptant 4,15 $ ; STO porte-monnaie Multi 4,00 $, comptant 4,75 $) selon les fenêtres de correspondance officielles. Les rabais, laissez-passer et règles de billets papier ne sont pas appliqués.',
    'Avec bike: true, commute_advice roule à vélo vers et depuis les arrêts à environ 15 km/h (jusqu’à 3 km de chaque extrémité, ou vélo seul jusqu’à 8 km) et ajoute 60 secondes pour verrouiller ou déverrouiller. Les correspondances restent à pied, et les sens uniques pour autos ne sont pas encore appliqués aux vélos.',
    'Avec drive_then_bike: true, commute_advice va en voiture jusqu’à un parc-o-vélo de la CCN sur le chemin, puis continue à vélo. Le trajet en voiture est une distance à vol d’oiseau, ni tracé ni chronométré : l’option part du stationnement. La CCN ne publie pas les places libres; vérifiez la signalisation sur place.',
    'find_place cherche dans un index OpenStreetMap local de la zone urbaine d’Ottawa et de Gatineau. Il ne trouve pas les codes postaux, les fautes d’orthographe ni les adresses rurales hors de cette zone. La recherche d’arrêts et les coordonnées fonctionnent toujours.',
  ],
};

export function buildMcpGuide(language: Language, endpoint: McpEndpoint): McpGuideContent {
  if (language === 'fr') {
    return {
      title: 'Utiliser ottawamcp avec l’IA',
      description: 'Connectez Claude, ChatGPT, Gemini, Claude Code, Cursor ou d’autres clients MCP aux données de transport et de circulation d’Ottawa.',
      intro:
        'Connectez votre assistant d’IA au serveur MCP ottawamcp pour poser des questions sur les autobus d’OC Transpo, l’O-Train, les départs en temps réel, les travaux routiers et les Parcs-O-Bus.',
      navLabel: 'Navigation du guide',
      backToPlanner: 'Retour au planificateur',
      evalLink: 'Est-ce que ça marche?',
      playgroundLink: 'Essayer les outils',
      otherLanguage: 'English',
      copy: 'Copier',
      copied: 'Copié',
      copyFailed: 'Sélectionnez le texte',
      copiedStatus: 'Copié dans le presse-papiers',
      endpointHeading: 'Adresse du serveur',
      endpointLabel: 'Adresse du point de terminaison MCP',
      endpointIntro: endpoint.isLocalhost
        ? `Votre serveur local répond à l’adresse ${endpoint.url} en HTTP Streamable, ou vous pouvez lancer le binaire stdio directement.`
        : `Connectez-vous directement à ${endpoint.url} en HTTP Streamable. Rien à installer ni à configurer en local.`,
      ...(endpoint.isLocalhost
        ? {
            endpointLocalNote: `Les applications Web distantes comme claude.ai, ChatGPT et Gemini exigent une adresse HTTPS publique et ne peuvent pas joindre ${endpoint.url}. Les outils locaux sur cet ordinateur peuvent utiliser ${endpoint.url} ou le transport stdio.`,
          }
        : {}),
      clientsHeading: 'Connecter votre outil d’IA',
      clientsTablistLabel: 'Clients d’IA',
      clients: buildClients('fr', endpoint),
      oneClickNote: 'Installation en un clic :',
      promptsHeading: 'Exemples de questions',
      promptsIntro: 'Essayez de poser des questions comme celles-ci à votre assistant :',
      promptToolsLabel: 'Outils utilisés',
      prompts: PROMPTS.fr,
      toolsHeading: 'Outils disponibles',
      tools: TOOLS.fr,
      limitsHeading: 'Bon à savoir',
      limits: LIMITS.fr,
    };
  }

  return {
    title: 'Use ottawamcp with AI tools',
    description: 'Connect Claude, ChatGPT, Gemini, Claude Code, Cursor, or other MCP clients to Ottawa transit and road data.',
    intro:
      'Connect your AI assistant to the ottawamcp MCP server to ask about OC Transpo buses, O-Train schedules, live departures, road construction, and Park & Ride lots.',
    navLabel: 'Guide navigation',
    backToPlanner: 'Back to trip planner',
    evalLink: 'How well does it work?',
    playgroundLink: 'Try the tools',
    otherLanguage: 'Français',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Select text to copy',
    copiedStatus: 'Copied to clipboard',
    endpointHeading: 'Server address',
    endpointLabel: 'MCP endpoint URL',
    endpointIntro: endpoint.isLocalhost
      ? `Your local server listens at ${endpoint.url} over Streamable HTTP, or you can run the stdio binary directly.`
      : `Connect directly to ${endpoint.url} over Streamable HTTP. Nothing to install or configure locally.`,
    ...(endpoint.isLocalhost
      ? {
          endpointLocalNote: `Remote web AI apps like claude.ai, ChatGPT and Gemini require a public HTTPS URL and cannot reach ${endpoint.url}. Local tools on this machine can connect to ${endpoint.url}, or run ottawamcp over stdio.`,
        }
      : {}),
    clientsHeading: 'Connect your AI tool',
    clientsTablistLabel: 'AI clients',
    clients: buildClients('en', endpoint),
    oneClickNote: 'Install in one click:',
    promptsHeading: 'What to ask',
    promptsIntro: 'Try asking your AI assistant questions like these:',
    promptToolsLabel: 'Tools used',
    prompts: PROMPTS.en,
    toolsHeading: 'Available tools',
    tools: TOOLS.en,
    limitsHeading: 'Good to know',
    limits: LIMITS.en,
  };
}
