import type { Commit } from './changelog.ts';

export type ChangelogNote = { en: string; fr: string };

/** Plain-language notes keyed by `#<pr>` or, when a commit has no pull request, by its full hash. */
export const CHANGELOG_NOTES: Record<string, ChangelogNote> = {
  '#264': {
    en: 'Pages load less code, the first trip after a restart is much quicker, and dragging the panel on a phone is smoother.',
    fr: 'Les pages chargent moins de code, le premier trajet après un redémarrage est beaucoup plus rapide et le panneau glisse mieux sur un téléphone.',
  },
  '#262': {
    en: 'Planning a trip is about twice as fast, with the same answers.',
    fr: 'La planification d’un trajet est environ deux fois plus rapide, avec les mêmes réponses.',
  },
  '#260': {
    en: 'The changelog page now uses a cleaner timeline layout with a sticky month list, filters for All, Web, and Server updates, and changes grouped under New, Improved, and Fixed. Click any update to see its commit message and pull request.',
    fr: 'La page du journal des modifications adopte maintenant une chronologie plus épurée avec une liste des mois fixe, des filtres pour les mises à jour Tous, Web et Serveur, et des changements regroupés sous Nouveau, Amélioré et Corrigé. Cliquez sur une mise à jour pour voir son message de commit et sa demande de fusion.',
  },
  '#259': {
    en: 'The website now has a minimalist black-and-white look with new fonts (Inter for text and Geist Mono for code) in both light and dark modes, while keeping the transit line and vehicle colours.',
    fr: 'Le site adopte maintenant un style minimaliste noir et blanc avec de nouvelles polices (Inter pour le texte et Geist Mono pour le code) en modes clair et sombre, tout en gardant les couleurs des lignes et des véhicules.',
  },
  '#258': {
    en: 'Asking for a short answer from the trip planning tool on the “Try the tools” page now works instead of showing an error.',
    fr: 'Demander une réponse courte à l’outil de planification de trajet, à la page « Essayer les outils », fonctionne maintenant au lieu d’afficher une erreur.',
  },
  '#256': {
    en: 'Smooth bus movement is now an experimental setting under Layers, off by default. Without it, buses stay at their last GPS report and show at every zoom.',
    fr: 'Le mouvement fluide des autobus est maintenant un réglage expérimental sous Couches, désactivé par défaut. Sans lui, les autobus restent à leur dernier signalement GPS et s’affichent à tous les niveaux de zoom.',
  },
  '#251': {
    en: 'On the trip planner, the data credits and the unofficial notice now sit in a Disclaimers section that you can open.',
    fr: 'Dans le planificateur, les mentions des données et l’avis de non-affiliation sont maintenant dans une section Avertissements que vous pouvez ouvrir.',
  },
  '#250': {
    en: 'AI assistants connected to the server can now plan a drive to an NCC Park and Cycle lot and a bike ride from it. The website uses the same planning. The drive is not timed.',
    fr: 'Les assistants IA branchés au serveur peuvent maintenant planifier un trajet en voiture jusqu’à un parc-o-vélo de la CCN, puis à vélo. Le site utilise la même planification. Le trajet en voiture n’est pas chronométré.',
  },
  '#254': {
    en: 'A new check keeps the list of installed software versions in step with the rest of the project. Nothing changes for riders.',
    fr: 'Une nouvelle vérification garde la liste des versions des logiciels installés à jour avec le reste du projet. Rien ne change pour les usagers.',
  },
  '#249': {
    en: 'Buses on the map no longer twitch as they turn, slide forward instead of jumping when their estimate moves ahead, and should appear sooner after you zoom in.',
    fr: 'Les autobus sur la carte ne tressautent plus dans les virages, glissent au lieu de sauter quand leur position estimée avance et devraient apparaître plus vite après un zoom.',
  },
  '#253': {
    en: 'One of the automatic tests no longer fails on a computer that happens to have a certain folder. Nothing changes on the site itself.',
    fr: 'Un des tests automatiques n’échoue plus sur un ordinateur qui contient par hasard un certain dossier. Rien ne change sur le site lui-même.',
  },
  '#246': {
    en: 'The written instructions for the agents that work on the site are shorter, and some of them are now automatic checks. Nothing changes on the site itself.',
    fr: 'Les instructions écrites pour les agents qui travaillent sur le site sont plus courtes, et certaines sont maintenant des vérifications automatiques. Rien ne change sur le site lui-même.',
  },
  '#252': {
    en: 'The page showing how often buses run late loads faster.',
    fr: 'La page sur la fréquence des retards d’autobus se charge plus vite.',
  },
  '#245': {
    en: 'The map now shows city buses once you zoom in, and moves them along their routes between position reports. Clicking a bus no longer makes it jump.',
    fr: 'La carte affiche maintenant les autobus de la ville une fois que vous zoomez, et les déplace le long de leur circuit entre deux signalements. Cliquer sur un autobus ne le fait plus sauter.',
  },
  '#244': {
    en: 'The instructions that agents use to check the site before a change ships were updated to match it. Nothing changes for riders.',
    fr: 'Les instructions que les agents suivent pour vérifier le site avant un changement ont été mises à jour. Rien ne change pour les usagers.',
  },
  '#242': {
    en: 'New option: drive to an NCC Park and Cycle lot, then bike to your destination. The planner picks a lot on your way and shows the bike ride. The drive is not timed.',
    fr: 'Nouvelle option : aller en voiture à un parc-o-vélo de la CCN, puis continuer à vélo jusqu’à destination. Le planificateur choisit un stationnement sur votre chemin et montre le trajet à vélo. Le temps en voiture n’est pas calculé.',
  },
  '#255': {
    en: 'Printing a trip on upright paper now prints the trip instead of a blank page.',
    fr: 'Imprimer un trajet en format portrait imprime maintenant le trajet au lieu d’une page blanche.',
  },
  '#243': {
    en: 'A lot you pick now shows on the map even with its layer off, raising the phone panel brings it back into view, layer choices survive a reload, and on a computer new trip results scroll into view.',
    fr: 'Un stationnement choisi s’affiche maintenant sur la carte même si sa couche est désactivée, remonter le panneau du téléphone le ramène à l’écran, les couches choisies survivent à un rechargement et, sur ordinateur, les nouveaux trajets défilent à l’écran.',
  },
  '#241': {
    en: 'On a phone, the map now keeps your trip and the lot you picked above the bottom panel. Lot details scroll into view, map layers stay as you left them, parking space counts follow the NCC winter page, and “Go here” keeps the lot’s name.',
    fr: 'Sur un téléphone, la carte garde maintenant votre trajet et le stationnement choisi au-dessus du panneau du bas. La fiche d’un stationnement défile à l’écran, les couches de la carte restent comme vous les avez laissées, le nombre de places suit la page d’hiver de la CCN, et « Aller ici » conserve le nom du stationnement.',
  },
  '#239': {
    en: 'Departures and Routes now open straight on a map, starting with Rideau station and route 7, without a search page first. Search for another stop or route at the top of the page: clicking the field selects its text, so you can type right away.',
    fr: 'Départs et Lignes s’ouvrent maintenant directement sur une carte, avec la station Rideau et la ligne 7, sans page de recherche au préalable. Cherchez un autre arrêt ou une autre ligne en haut de la page : un clic dans le champ sélectionne son texte, vous pouvez donc taper tout de suite.',
  },
  '#236': {
    en: 'On a planned trip, the map now moves your bus along its route between position reports, and says that its place is an estimate. City-wide buses and the O-Train are unchanged.',
    fr: 'Pour un trajet planifié, la carte déplace maintenant votre autobus le long de son circuit entre deux signalements et précise que sa position est estimée. Les autobus de toute la ville et l’O-Train ne changent pas.',
  },
  '#217': {
    en: 'The MCP server was released as version 0.9.0.',
    fr: 'Le serveur MCP a été publié en version 0.9.0.',
  },
  '#237': {
    en: 'A bus that waits on the road before its trip starts is no longer flagged as maybe stuck just because the trip has started. Stuck time now counts from the start time.',
    fr: 'Un bus qui attend sur la route avant le début de son voyage n’est plus signalé comme peut-être coincé dès que le voyage commence. La durée d’immobilité se compte maintenant à partir de l’heure de départ.',
  },
  '#235': {
    en: 'A test for the bus position watcher no longer depends on the speed of the machine running it. Nothing changes for riders.',
    fr: 'Un test de la surveillance de la position des bus ne dépend plus de la vitesse de la machine qui l’exécute. Rien ne change pour les usagers.',
  },
  '#234': {
    en: 'The trip planner map has a new layer for NCC Park and Cycle lots, where you can leave the car and bike the rest of the way. Summer-only lots are marked as likely closed in winter. Clicking where map symbols overlap now opens the one closest to your click.',
    fr: 'La carte du planificateur offre une nouvelle couche pour les parcs-o-vélo de la CCN, où vous pouvez laisser votre voiture et continuer à vélo. L’hiver, les stationnements d’été sont indiqués comme probablement fermés. Un clic là où des symboles se chevauchent ouvre maintenant le plus proche.',
  },
  '#232': {
    en: 'Departures, planned trips, the bus panel and the map now show “Waiting for bus to start”, “No bus reporting yet” or “May be stuck” when a countdown may be wrong. A stuck bus has an orange ring on the map.',
    fr: 'Les départs, les trajets planifiés, la fiche du bus et la carte affichent maintenant « En attente du départ du bus », « Aucun bus signalé pour l’instant » ou « Peut-être coincé » quand un compte à rebours risque d’être faux. Un bus coincé est entouré d’orange sur la carte.',
  },
  '#231': {
    en: 'The transit tools now say when a bus may be stuck in traffic, is still waiting to start its trip, or has not reported yet, so you do not rely on a countdown that has stopped updating.',
    fr: 'Les outils de transport signalent maintenant un bus peut-être coincé dans la circulation, un bus qui attend encore de commencer son voyage ou un bus qui n’a pas encore été signalé, pour que vous ne vous fiiez pas à un compte à rebours figé.',
  },
  '#230': {
    en: 'The Open in Transit link now uses Transit’s web trip planner URL so it works on both desktop browsers and mobile apps, the bus panel now shows OC Transpo or STO update wording only for the selected bus’s agency, and the status bar now reuses the shared visibility-aware timer.',
    fr: 'Le lien Ouvrir dans Transit utilise maintenant l’adresse du planificateur Web de Transit afin de fonctionner sur ordinateur comme dans l’application mobile, le panneau d’autobus affiche uniquement la cadence et le délai de l’agence de l’autobus sélectionné, et la barre d’état réutilise maintenant la minuterie partagée.',
  },
  '#229': {
    en: 'Switching between English and French on the trip planner now keeps your map layers, map position, open stop or event panel, and panel height on phones. The home page example now shows Carleton to Parliament, which offers both O-Train and bus options.',
    fr: 'Passer de l’anglais au français dans le planificateur conserve maintenant les couches de la carte, la position de la carte, le panneau d’arrêt ou de perturbation ouvert et la hauteur du panneau sur mobile. L’exemple de la page d’accueil montre maintenant Carleton à Parlement, qui offre des trajets en O-Train et en autobus.',
  },
  '#228': {
    en: 'The trip detail panel now keeps its day-ahead road-event check updated automatically, shares one timer across its ride legs, and notes in the bus panel that STO positions typically run about a minute behind real time.',
    fr: 'Le panneau de détail du trajet met maintenant automatiquement à jour sa vérification des perturbations routières au-delà de 24 heures, partage une seule minuterie entre les tronçons, et précise dans le panneau d’autobus que les positions de la STO ont généralement environ 1 min de retard.',
  },
  '#227': {
    en: 'The Leave from here / Go here map popup now closes automatically when you click into the trip panel or anywhere outside the map.',
    fr: 'La fenêtre Partir d’ici / Aller ici sur la carte se ferme maintenant automatiquement lorsque vous cliquez dans le panneau du trajet ou ailleurs hors de la carte.',
  },
  '#226': {
    en: 'French count labels now use singular forms for 0 (such as 0 résultat trouvé, 0 arrêt, and 0 jour restant), and 0 detour/service notices now interpolate 0 instead of 1.',
    fr: 'Les libellés français utilisent maintenant le singulier pour 0 (par exemple 0 résultat trouvé, 0 arrêt et 0 jour restant), et les compteurs d’avis de détour ou de service affichent 0 au lieu de 1.',
  },
  '#225': {
    en: 'Added stop 3011 (Tunney’s Pasture) to the GTFS test fixture so fixture verification runs resolve the example trip stop name properly.',
    fr: 'Ajout de l’arrêt 3011 (Tunney’s Pasture) aux données de test GTFS afin que les vérifications locales affichent le vrai nom de l’arrêt d’exemple.',
  },
  '#224': {
    en: 'The French trip planner heading now stays on one row beside the theme toggle and English link at the default desktop panel width, and the verification skill now includes a dark mode toggle check.',
    fr: 'Le titre français du planificateur reste maintenant sur une seule ligne à côté du bouton de thème et du lien English dans la largeur de panneau par défaut sur ordinateur, et la fiche de vérification inclut maintenant un contrôle du thème sombre.',
  },
  '#223': {
    en: 'Updated the README with matching dark mode screenshots using theme-aware image tags and a note about the light/dark mode toggle.',
    fr: 'Mise à jour du README avec des captures d’écran en thème sombre assorties via des balises d’image adaptatives et une mention du bouton de thème clair/sombre.',
  },
  '#222': {
    en: 'Added a dark mode and light mode toggle beside the language link on every page. It follows your device theme until you pick one, saves your choice, switches the map tiles and overlays, and updates the departures board live.',
    fr: 'Ajout d’un bouton de thème sombre et clair à côté du lien de langue sur chaque page. Il suit le thème de votre appareil tant que vous n’en choisissez pas un, mémorise votre choix, adapte les cartes et les repères et met à jour le tableau des départs en direct.',
  },
  '#218': {
    en: 'On mobile, the More map / Less map button is replaced by a draggable bottom sheet over a full-screen map with three snap points (Map, Split, Details). Zooming in or out on the map from Split automatically switches down to Map view.',
    fr: 'Sur mobile, le bouton Plus de carte / Moins de carte est remplacé par un panneau glissant en bas d’écran au-dessus de la carte pleine page avec trois positions (Carte, Partagée, Détails). Zoomer ou dézoomer sur la carte depuis la vue partagée passe automatiquement à la vue carte.',
  },
  '#216': {
    en: 'Planned transit trips now include an Open in Transit app link, and the 45-minute live prediction label now updates automatically while the page stays open.',
    fr: 'Les trajets en transport en commun planifiés incluent maintenant un lien Ouvrir dans l’appli Transit, et l’étiquette de prévision en direct dans les 45 minutes se met maintenant à jour automatiquement tant que la page reste ouverte.',
  },
  '#215': {
    en: 'The server now caches STO bus positions for 15 seconds instead of 30 seconds to match the STO feed cadence, staying at half of STO’s request cap while OC Transpo feeds and STO trip updates stay at 30 seconds.',
    fr: 'Le serveur met maintenant en cache la position des autobus de la STO pendant 15 secondes au lieu de 30 secondes afin de suivre la cadence de la STO, en restant à la moitié de sa limite de requêtes, tandis qu’OC Transpo et les prévisions de trajets de la STO restent à 30 secondes.',
  },
  '#214': {
    en: 'The map layer toggles (Road events, Park & Ride, OC Transpo buses, STO buses) are now inside a collapsible Layers drawer with an active count badge. It starts collapsed on mobile so it no longer covers the map, and stays expanded by default on desktop.',
    fr: 'Les couches de la carte (Perturbations, Parc-O-Bus, Autobus OC Transpo, Autobus STO) sont maintenant dans un panneau repliable Couches avec un badge indiquant le nombre de couches actives. Il est replié par défaut sur mobile pour dégager la carte, et ouvert par défaut sur ordinateur.',
  },
  '#213': {
    en: 'The bus panel and the Bus near buttons now show how long ago a bus position was reported, such as 1 min ago, and the wording now says OC Transpo sends new positions about once a minute and the STO about every 40 seconds.',
    fr: 'Le panneau de l\u2019autobus et les boutons Autobus pr\u00e8s de affichent maintenant depuis combien de temps la position a \u00e9t\u00e9 signal\u00e9e, par exemple il y a 1 min, et le texte indique qu\u2019OC Transpo envoie de nouvelles positions environ une fois par minute et la STO environ toutes les 40 secondes.',
  },
  '#212': {
    en: 'Detour alert titles now omit the redundant leading Detour: or Déviation: prefix beside the Detour / Détour badge, matching elevator notices.',
    fr: 'Les titres des avis de détour omettent maintenant le préfixe redondant Detour : ou Déviation : à côté du badge Détour, comme les avis d’ascenseur.',
  },
  '#211': {
    en: 'Scheduled O-Train rides now display a check-platform-screen caveat, and non-live bus rides more than 45 minutes out now note that live predictions appear within 45 minutes.',
    fr: 'Les trajets d’O-Train à l’horaire indiquent maintenant de vérifier l’écran du quai, et les trajets d’autobus à plus de 45 minutes précisent que les prévisions en direct apparaissent dans les 45 minutes.',
  },
  '#210': {
    en: 'Trip options now show a detour or service notice count alongside road events, and detour notices carry a Detour badge matching elevator notices.',
    fr: 'Les choix de trajet affichent maintenant le nombre d’avis de détour ou de service à côté des perturbations routières, et les avis de détour portent un badge Détour comme les avis d’ascenseur.',
  },
  '#209': {
    en: 'Stop pages and the stop inspector now include a Text 560560 link for 4-digit OC Transpo stops, and OC Transpo route pages now link directly to alert registration and current alerts.',
    fr: 'Les pages d’arrêt et l’inspecteur d’arrêt affichent maintenant un lien Texter au 560560 pour les arrêts d’OC Transpo à 4 chiffres, et les pages de lignes d’OC Transpo mènent directement à l’inscription aux alertes et aux alertes actuelles.',
  },
  '#208': {
    en: 'Clicking Show Tunney’s Pasture to Rideau on the home page now shows the full stop names immediately instead of flashing Stop 3011 and Stop 3009 while trips load.',
    fr: 'Cliquer sur Afficher Tunney’s Pasture à Rideau depuis l’accueil affiche maintenant tout de suite les noms complets des arrêts au lieu de Arrêt 3011 et Arrêt 3009 pendant le chargement.',
  },
  '#207': {
    en: 'The trip planner now resolves stop names on the server for links with stop codes, so first visits and page refreshes show the actual stop names immediately instead of Stop #### while trips load.',
    fr: 'Le planificateur résout maintenant le nom des arrêts côté serveur pour les liens contenant des codes d’arrêt, afin que la première visite et l’actualisation affichent tout de suite les vrais noms plutôt que Arrêt #### pendant le chargement.',
  },
  '#206': {
    en: 'The issue triage intake script now ignores User-Agent, Viewport, and Submitted metadata rows when scanning for 4-digit stop codes so browser build numbers are no longer misread as stops.',
    fr: 'Le script de pré-triage des tickets ignore maintenant les lignes User-Agent, Viewport et Submitted lors de la détection des codes d’arrêt à 4 chiffres afin d’éviter que les numéros de version du navigateur soient pris pour des arrêts.',
  },
  '#204': {
    en: 'Added a two-stage GitHub issue triage workflow that runs deterministic intake checks on newly opened bug and user-report issues and gates automated fix runs behind the maintainer-applied agent-fix label, plus non-secret HTTP status logging for bug-report GitHub API auth failures.',
    fr: 'Ajout d’un flux GitHub de triage des tickets en deux étapes qui effectue un pré-triage déterministe à l’ouverture des signalements de bogues et réserve l’exécution automatisée à l’étiquette agent-fix appliquée par un mainteneur, ainsi qu’une journalisation sans secret du code HTTP en cas d’erreur d’authentification GitHub.',
  },
  '#201': {
    en: 'The MCP server was released as version 0.8.1.',
    fr: 'Le serveur MCP a été publié en version 0.8.1.',
  },
  '#203': {
    en: 'Added a bilingual Report a bug page (/en/report and /fr/report) linked from every page footer so riders can report issues without a GitHub account when GITHUB_ISSUES_TOKEN is configured, with a pre-filled GitHub issue fallback, anti-spam rate limiting, honeypot protection, prompt-injection-safe issue formatting, and a matching GitHub issue template.',
    fr: 'Ajout d’une page bilingue Signaler un bogue (/en/report et /fr/report) accessible depuis le pied de chaque page afin que les usagers puissent signaler un problème sans compte GitHub lorsque GITHUB_ISSUES_TOKEN est configuré, avec un lien de secours GitHub prérempli, une limite anti-pourriel, un champ piège, un formatage sécurisé des tickets et un modèle GitHub assorti.',
  },
  '#202': {
    en: 'The trip planner now remembers resolved stop names when you swap endpoints or switch between English and French, so the fields no longer flash Stop #### while results reload.',
    fr: 'Le planificateur mémorise maintenant le nom des arrêts résolus lorsque vous inversez les points ou changez de langue, évitant l’affichage temporaire de Arrêt #### pendant le rechargement.',
  },
  '#200': {
    en: 'Switched the hosted site and MCP endpoint URL from ottawa-trip-planner.fly.dev to ottawatransportmcp.xyz (including the default remote reliability URL, MCP Registry listing, docs, and CI checks).',
    fr: 'Remplacement de l’adresse du site hébergé et du point d’accès MCP de ottawa-trip-planner.fly.dev vers ottawatransportmcp.xyz (y compris l’URL distante par défaut de fiabilité, la fiche du registre MCP, la documentation et les vérifications CI).',
  },
  '#199': {
    en: 'Added a collapsible How we measure reliability section at the bottom of the reliability page explaining how live predictions are recorded, what counts as on time, minimum data thresholds, and what is excluded.',
    fr: 'Ajout d’une section repliable Comment nous mesurons la fiabilité au bas de la page de fiabilité expliquant l’enregistrement des prévisions en temps réel, la définition d’à l’heure, les seuils minimaux de données et les exclusions.',
  },
  '#198': {
    en: 'The route timetable page now uses a full-height split layout on desktop (matching the departures page) with route details and direction drawers in a resizable left panel and an expanded map on the right. On mobile, the route map appears above the timetable drawers.',
    fr: 'La page d’horaire d’une ligne utilise maintenant une disposition pleine hauteur sur ordinateur (comme la page des départs) avec les détails et les directions dans un panneau gauche redimensionnable et une carte agrandie à droite. Sur mobile, la carte s’affiche au-dessus des horaires.',
  },
  '#176': {
    en: 'The MCP server was released as version 0.8.0.',
    fr: 'Le serveur MCP a été publié en version 0.8.0.',
  },
  '#197': {
    en: 'The Leave out filters in the trip planner are now inside a collapsible container (collapsed by default, auto-opened when a link includes excluded routes) with a count badge showing how many filters are active.',
    fr: 'Les filtres Exclure du planificateur sont maintenant regroupés dans un panneau repliable (fermé par défaut, ouvert automatiquement si le lien exclut déjà des circuits) avec un badge indiquant le nombre de filtres actifs.',
  },
  '#196': {
    en: 'Bike routes now obey OpenStreetMap one-way rules, while respecting contraflow bike lanes and two-way bicycle exceptions. Walking routes remain two-way.',
    fr: 'Les itinéraires à vélo respectent maintenant les sens uniques d’OpenStreetMap, tout en tenant compte des pistes à contresens et des exceptions pour vélos. Les trajets à pied restent à double sens.',
  },
  '#195': {
    en: 'The trip planner note now mentions walking and/or biking time estimates only when the options include those legs, and notes that they are estimated from average speed.',
    fr: 'La note du planificateur mentionne maintenant les estimations de marche et/ou de vélo seulement lorsque les options comprennent ces trajets, et précise qu’elles sont calculées à vitesse moyenne.',
  },
  '#194': {
    en: 'Updated the README trip planner screenshot to show the bike-to-transit toggle added in #191.',
    fr: 'Mise à jour de la capture d’écran du planificateur dans le README pour afficher l’option vélo vers le transport en commun ajoutée dans #191.',
  },
  '#193': {
    en: 'The trip planner now shows the estimated 2026 adult fare on transit options and a card/cash summary note below the itinerary, and marks elevator alerts with an Elevator badge.',
    fr: 'Le planificateur affiche maintenant le tarif adulte estimé 2026 sur les options de transport en commun ainsi qu’une note carte/comptant sous l’itinéraire, et signale les avis d’ascenseur avec une pastille Ascenseur.',
  },
  '#192': {
    en: 'The verification script now auto-discovers local timetable and street databases, checks whether the bike graph is present, and warns instead of silently falling back to fixtures or straight-line estimates.',
    fr: 'Le script de vérification détecte maintenant automatiquement les bases locales d’horaires et de rues, vérifie la présence du réseau cyclable et avertit au lieu de se replier silencieusement sur les données de test ou des estimations à vol d’oiseau.',
  },
  '#191': {
    en: 'The trip planner and commute_advice now let you bike to and from stops (within 3 km, adding 60 s to lock or unlock) or bike the whole trip (up to 8 km), while keeping transfers on foot. Bike legs draw as dashed teal lines on the map, time ruler, and itinerary.',
    fr: 'Le planificateur et commute_advice permettent maintenant d’aller aux arrêts à vélo (jusqu’à 3 km, avec 60 s pour verrouiller ou déverrouiller) ou de faire tout le trajet à vélo (jusqu’à 8 km), tout en gardant les correspondances à pied. Les trajets à vélo s’affichent en pointillés turquoise sur la carte, la frise et l’itinéraire.',
  },
  '#190': {
    en: 'Refreshed the /en/mcp and /fr/mcp guide (expanding example prompts from 4 to 9 and updating tool summaries and limits), docs, and README screenshots to match recent features including fares, elevator alerts, whole-day timetables, route maps, and bike-to-transit.',
    fr: 'Mise à jour du guide /en/mcp et /fr/mcp (9 exemples de questions au lieu de 4, résumés d’outils et limites à jour), de la documentation et des captures d’écran du README pour refléter les tarifs, les avis d’ascenseur, les horaires complets, les cartes de ligne et le vélo vers le transport en commun.',
  },
  '#189': {
    en: 'The street map builder now includes a separate bike-friendly street and path graph alongside the walking graph, while keeping existing street files readable.',
    fr: 'Le générateur de carte des rues inclut maintenant un réseau de rues et pistes cyclables distinct en plus du réseau piétonnier, tout en restant compatible avec les fichiers existants.',
  },
  '#188': {
    en: 'Fixed overlapping notes on page 2 when printing a multi-page trip plan.',
    fr: 'Correction du chevauchement des notes sur la deuxième page lors de l’impression d’un trajet sur plusieurs pages.',
  },
  '#187': {
    en: 'Planned transit trips now include an estimated 2026 adult single-ride fare in CAD (card and cash) using OC Transpo and STO transfer windows.',
    fr: 'Les trajets planifiés incluent maintenant une estimation du tarif adulte 2026 en CAD (carte et comptant) selon les fenêtres de correspondance d’OC Transpo et de la STO.',
  },
  '#186': {
    en: 'Elevator outages and station-only OC Transpo notices now match trips and departures by station name, and alerts mark whether they are an elevator notice.',
    fr: 'Les pannes d’ascenseur et les avis propres à une station d’OC Transpo s’affichent maintenant sur les trajets et les départs selon le nom de la station, et les avis indiquent s’il s’agit d’un ascenseur.',
  },
  '#185': {
    en: 'The route timetable page now draws an interactive map for each direction, coloured by mode, with stop pins that link to each stop’s departures.',
    fr: 'La page des horaires de ligne affiche maintenant une carte interactive pour chaque direction, aux couleurs du mode, avec des repères d’arrêt menant aux départs de chaque arrêt.',
  },
  '#184': {
    en: 'route_schedule now includes each direction’s map line and ordered stops in metadata, ready for route maps without adding coordinates to assistant text.',
    fr: 'route_schedule inclut maintenant le tracé et les arrêts ordonnés de chaque direction dans ses métadonnées, afin d’afficher des cartes de ligne sans alourdir les réponses des assistants.',
  },
  '#183': {
    en: 'The trip planner now remembers up to 6 recent stops and addresses in your browser (no cookies), shown under Recent when you focus either field, with a button to clear them.',
    fr: 'Le planificateur garde maintenant jusqu’à 6 arrêts et adresses récents dans votre navigateur (sans témoins), affichés sous Récents lorsque vous sélectionnez un champ, avec un bouton pour les effacer.',
  },
  '#182': {
    en: 'Added a Print this trip button to the trip planner. On paper the trip shows its start and destination, every option and the step-by-step details, without the map, the form or the page links.',
    fr: 'Ajout d’un bouton Imprimer ce trajet au planificateur. Sur papier, le trajet affiche son départ et son arrivée, toutes les options et le détail étape par étape, sans la carte, le formulaire ni les liens de la page.',
  },
  '#181': {
    en: 'The site can show a stop’s whole day, a route’s trips for a chosen day, and leave STO, school, or special-event routes out of a trip.',
    fr: 'Le site peut afficher la journée complète d’un arrêt, les trajets d’une ligne pour un jour choisi, et exclure la STO, les circuits scolaires ou les circuits d’événements spéciaux d’un trajet.',
  },
  '#180': {
    en: 'Trip planning can leave out STO buses, OC Transpo school routes, or special-event routes.',
    fr: 'La planification de trajet peut exclure les autobus de la STO, les circuits scolaires d’OC Transpo ou les circuits d’événements spéciaux.',
  },
  '#178': {
    en: 'Assistants can ask for every trip of a route on one day, grouped by direction, including short turns.',
    fr: 'Les assistants peuvent demander tous les trajets d’une ligne pour une journée, regroupés par direction, y compris les trajets partiels.',
  },
  '#177': {
    en: 'Assistants can ask for a stop’s whole timetable on one day, grouped by route and destination.',
    fr: 'Les assistants peuvent demander l’horaire complet d’un arrêt pour une journée, regroupé par circuit et destination.',
  },
  '#175': {
    en: 'Moved the Changelog link out of the Use with AI page into the trip planner footer, and updated the changelog back link to return to the trip planner.',
    fr: 'Déplacement du lien Journal des modifications hors de la page Utiliser avec l’IA vers le pied de page du planificateur de trajets, avec un lien de retour vers le planificateur.',
  },
  '#174': {
    en: 'Added a Travel by filter (All, O-Train, Bus) to both the trip planner and commute_advice, removed the Walk to a stop picker from the web form, and labeled returned options with Less walking or More walking when their walking distances differ.',
    fr: 'Ajout d’un filtre Mode de transport (Tous, O-Train, Autobus) au planificateur et à commute_advice, retrait du sélecteur Marche jusqu’à un arrêt du formulaire Web, et ajout des mentions Moins de marche ou Plus de marche sur les options lorsque les distances à pied diffèrent.',
  },
  '#173': {
    en: 'Added a pull request check, template section, and agent instructions requiring screenshots for UI changes under packages/web.',
    fr: 'Ajout d’une vérification de demande de fusion, d’une section de modèle et de consignes aux agents exigeant des captures d’écran pour les changements d’interface dans packages/web.',
  },
  '#172': {
    en: 'On phones, More map now makes the map taller without hiding the search form, and toggles to Less map.',
    fr: 'Sur téléphone, Plus de carte agrandit maintenant la carte sans masquer le formulaire de recherche, et devient Moins de carte.',
  },
  '#171': {
    en: 'Tightened rate limiting across the website: rate-limit buckets are now shared on globalThis across routes, daily CSV exports have their own 10-per-minute limit, all 429 responses send Cache-Control: no-store, reliability route lists are cached for 5 minutes, and stop search, the departures board, and the status bar now show a rate-limit notice when limited.',
    fr: 'Renforcement de la limite de requêtes sur le site : les compteurs sont maintenant partagés via globalThis entre les routes, les exports CSV quotidiens ont leur propre limite de 10 par minute, toutes les réponses 429 envoient Cache-Control: no-store, la liste des circuits de fiabilité est mise en cache pendant 5 minutes, et la recherche d’arrêt, le tableau des départs ainsi que la barre d’état affichent maintenant un avis lorsqu’une limite est atteinte.',
  },
  '#170': {
    en: 'When a live OC Transpo or STO feed fails, the status page now names a safe cause such as HTTP 400 or a timeout, instead of only saying the feed did not answer.',
    fr: 'Lorsqu’un flux en direct d’OC Transpo ou de la STO échoue, la page d’état indique maintenant une cause sûre comme HTTP 400 ou un délai dépassé, au lieu de seulement dire que le flux n’a pas répondu.',
  },
  '#169': {
    en: 'Moved How this was answered down alongside the disclaimer with a stacked list, collapsed Available tools and Good to know into closed drawers on the AI guide, added one-click Add to Claude.ai and Add to Cursor buttons plus copy-paste agent prompts, and made tables and code blocks wrap or stack into cards on phones to avoid horizontal scrolling.',
    fr: 'Déplacement de D’où viennent ces réponses près de l’avertissement avec une liste empilée, regroupement de Outils disponibles et Bon à savoir dans des tiroirs fermés sur le guide IA, ajout de boutons en un clic Ajouter à Claude.ai et Ajouter à Cursor ainsi que d’invites prêtes à coller pour les agents, et adaptation des tableaux et blocs de code en cartes empilées sur mobile pour éviter le défilement horizontal.',
  },
  '#168': {
    en: 'The eval tool was released as version 0.3.1.',
    fr: 'L’outil d’évaluation a été publié en version 0.3.1.',
  },
  '#167': {
    en: 'The eval no longer lets Claude’s browser tools into runs that are meant to have no tools, so the no-tools score cannot come from looking answers up on the web.',
    fr: 'L’évaluation ne laisse plus les outils de navigation de Claude entrer dans les exécutions censées n’avoir aucun outil, de sorte que le résultat sans outils ne peut pas venir de recherches sur le Web.',
  },
  '#166': {
    en: 'A timing-sensitive test of the timetable refresh scheduler now waits for the scheduler’s own events, so it no longer fails on a slow build machine.',
    fr: 'Un test sensible au temps du planificateur de mise à jour de l’horaire attend maintenant les événements du planificateur lui-même et n’échoue plus sur une machine de compilation lente.',
  },
  '#165': {
    en: 'The eval page now shows a rerun on the 20 December 2026 OC Transpo timetable: 35 of 36 questions right with the tools in both runs, against 5 and 4 without them.',
    fr: 'La page d’évaluation présente maintenant une nouvelle exécution sur l’horaire d’OC Transpo du 20 décembre 2026 : 35 questions sur 36 réussies avec les outils dans les deux exécutions, contre 5 et 4 sans eux.',
  },
  '#164': {
    en: 'Moved the language toggle opposite the trip planner title, separated Use with AI into the footer away from Departures and Reliability, added icons to Use my location and Swap, added an Ottawa and Gatineau service-area notice for far-away coordinates, and redesigned the empty departures page with a centered search card and suggested major stops.',
    fr: 'Déplacement du lien de langue face au titre du planificateur, séparation de Utiliser avec l’IA dans le pied de page loin de Départs et Fiabilité, ajout d’icônes à Ma position et Inverser, ajout d’un avis de zone desservie Ottawa et Gatineau pour les coordonnées éloignées et refonte de la page des départs vide avec une carte de recherche centrée et des arrêts principaux suggérés.',
  },
  '#163': {
    en: 'Reliability history now records STO bus delays and cancellations alongside OC Transpo, exposes whole-route STO stats in the reliability tool, API, and page with an agency switcher, adds STO late shares to trip planning, and includes the agency in daily CSV exports.',
    fr: 'L’historique de fiabilité enregistre maintenant les retards et annulations des autobus de la STO aux côtés d’OC Transpo, affiche les statistiques de la STO par circuit dans l’outil, l’API et la page de fiabilité avec un sélecteur d’organisme, ajoute la part de retard de la STO dans la planification de trajet et inclut l’organisme dans les exports CSV quotidiens.',
  },
  '#162': {
    en: 'The footer now says the site is not affiliated with OC Transpo, the City of Ottawa, or the STO.',
    fr: 'Le pied de page indique maintenant que le site n’est pas affilié à OC Transpo, à la Ville d’Ottawa ni à la STO.',
  },
  '#161': {
    en: 'The MCP server was released as version 0.7.0.',
    fr: 'Le serveur MCP a été publié en version 0.7.0.',
  },
  '#160': {
    en: 'Reliability read errors are no longer cached while valid answers stay cached for 5 minutes, API rate limiting and MCP host validation are tighter, and trip planner, departures board, playground, map, and time-field edge cases are fixed.',
    fr: 'Les erreurs de lecture de la fiabilité ne sont plus mises en cache alors que les réponses valides restent en cache 5 minutes, la limite de requêtes API et la validation de l’hôte MCP sont resserrées, et plusieurs cas limites du planificateur, du tableau des départs, de l’atelier, de la carte et des champs d’heure sont corrigés.',
  },
  '#159': {
    en: 'Fixed STO live trips after midnight, stopped OC Transpo alerts and extras from attaching to STO routes, excluded unscheduled dates from cancellation rates, skipped cancelled stops from delay recording, and hardened traffic, alerts, and timetable refresh handling.',
    fr: 'Correction des trajets en direct de la STO après minuit, arrêt des alertes et trajets supplémentaires d’OC Transpo sur les circuits STO, exclusion des dates sans service des taux d’annulation, retrait des arrêts annulés de l’enregistrement des retards et renforcement du traitement du trafic, des alertes et des mises à jour d’horaire.',
  },
  '#158': {
    en: 'The MCP server was released as version 0.6.2.',
    fr: 'Le serveur MCP a été publié en version 0.6.2.',
  },
  '#157': {
    en: 'Reliability grid and stop-search queries are much faster, and the web planner and guide pages share panel-resize and layout code.',
    fr: 'Les requêtes de grille de fiabilité et de recherche d’arrêts sont beaucoup plus rapides, et le planificateur web ainsi que les pages de guide partagent le code de redimensionnement et de mise en page.',
  },
  '#155': {
    en: 'Fly volume snapshot retention for /data was tuned to 7 days, keeping a full week of raw snapshots within the free snapshot tier.',
    fr: 'La rétention des instantanés du volume Fly pour /data a été réglée à 7 jours, gardant une semaine complète d’instantanés bruts dans la tranche gratuite.',
  },
  '#144': {
    en: 'The MCP server was released as version 0.6.1.',
    fr: 'Le serveur MCP a été publié en version 0.6.1.',
  },
  '#149': {
    en: 'The delay validation script now reports how many recorded observations matched a measured arrival, the unmatched share, route and hour breakdowns, and shape-interpolated arrival times.',
    fr: 'Le script de validation des retards indique maintenant combien d’observations enregistrées ont une arrivée mesurée, la part sans correspondance, les résultats par circuit et par heure, et les temps d’arrivée interpolés sur le tracé.',
  },
  '#148': {
    en: 'Holiday service dates such as December 25 and January 1 are now recorded under the day type the timetable actually runs instead of skewing weekday reliability cells.',
    fr: 'Les jours fériés comme le 25 décembre et le 1er janvier sont maintenant enregistrés selon le type de journée réellement desservi à l’horaire plutôt que de fausser les données de semaine.',
  },
  '#147': {
    en: 'The /api/reliability and /api/reliability/grid endpoints now cache answers in memory for 5 minutes with matching Cache-Control headers and slow-query logging.',
    fr: 'Les routes /api/reliability et /api/reliability/grid mettent maintenant les réponses en cache en mémoire pendant 5 minutes avec des en-têtes Cache-Control adaptés et la journalisation des requêtes lentes.',
  },
  '#146': {
    en: 'The README, server README, and reliability tool description now state that local installs query the hosted site unless OTTAWA_RELIABILITY_URL=off is set, and that only per-tool call and error counts are kept.',
    fr: 'Le README, le README du serveur et la description de l’outil reliability indiquent maintenant que les installations locales interrogent le site hébergé sauf avec OTTAWA_RELIABILITY_URL=off, et que seuls les comptes d’appels et d’erreurs par outil sont conservés.',
  },
  '#145': {
    en: 'Fly volume snapshots for /data are now kept for 30 days instead of 5, protecting stop-level delay history longer.',
    fr: 'Les instantanés du volume Fly pour /data sont maintenant conservés 30 jours au lieu de 5, afin de mieux protéger l’historique des retards par arrêt.',
  },
  '#154': {
    en: 'The map now has separate checkboxes for OC Transpo buses and STO buses, so you can show or hide each agency independently.',
    fr: 'La carte offre maintenant des cases séparées pour les autobus OC Transpo et les autobus STO afin d’afficher ou de masquer chaque réseau indépendamment.',
  },
  '#153': {
    en: 'The departures board street map now draws STO buses with the blue, teal, and green STO livery instead of the OC Transpo bus icon.',
    fr: 'La carte du tableau des départs affiche maintenant les autobus de la STO avec leur livrée bleue, turquoise et verte plutôt que l’icône d’OC Transpo.',
  },
  '#152': {
    en: 'STO live bus positions and predictions now work even when STO leaves out the start date or stop sequence, STO buses have their own blue, teal, and green livery on the map, and the data status bar shows OC Transpo and STO separately so a missing key or outage is not hidden.',
    fr: 'Les positions et prévisions en direct de la STO fonctionnent maintenant même quand la STO omet la date de début ou la séquence d’arrêt, les autobus de la STO ont leur propre livrée bleue, turquoise et verte sur la carte, et la barre d’état des données affiche OC Transpo et la STO séparément pour qu’une clé manquante ou une panne ne passe pas inaperçue.',
  },
  '#151': {
    en: 'The verification guide now documents the --no-browser launch option.',
    fr: 'Le guide de vérification documente maintenant l’option de lancement --no-browser.',
  },
  '#142': {
    en: 'The panel resize handles on the trip planner and departures board now expose their maximum and initial width to screen readers and stay clamped when the window narrows.',
    fr: 'Les poignées de redimensionnement du planificateur et du tableau des départs annoncent maintenant leur largeur initiale et maximale aux lecteurs d’écran et restent bornées quand la fenêtre rétrécit.',
  },
  '#141': {
    en: 'Paging next_departures with next_at now keeps departures that share the exact same second together instead of repeating them or stalling.',
    fr: 'La pagination de next_departures avec next_at garde maintenant ensemble les départs prévus exactement à la même seconde, sans doublon ni blocage.',
  },
  '#143': {
    en: 'The AI setup guide tabs now use the Claude, ChatGPT, and Gemini marks, and those icons sit on the same line as their labels.',
    fr: 'Les onglets du guide d’IA utilisent maintenant les marques Claude, ChatGPT et Gemini, et ces icônes sont alignées avec leurs libellés.',
  },
  '#140': {
    en: 'The AI setup guide now has ChatGPT and Gemini tabs and a copyable connect block, walk choices are shown in minutes, Leave at and Arrive by use a calendar, and the eval page no longer lists missed questions or extra caveats.',
    fr: 'Le guide d’IA a maintenant des onglets ChatGPT et Gemini et un bloc de connexion à copier, les choix de marche sont en minutes, Partir à et Arriver avant utilisent un calendrier, et la page d’évaluation n’affiche plus les questions manquées ni les réserves supplémentaires.',
  },
  '#136': {
    en: 'The verification feature map now matches all ten MCP tools and recent pages, and repository instructions were trimmed and point to the verification skill.',
    fr: 'La carte de vérification couvre maintenant les dix outils MCP et les nouvelles pages, et les instructions du dépôt ont été allégées pour renvoyer à la vérification.',
  },
  '#139': {
    en: 'The CI built-app check now skips launching headless Chrome for HTTP-only route and MCP verification, preventing cold-runner startup timeouts.',
    fr: 'La vérification de l’application compilée en intégration continue n’ouvre plus Chrome sans tête pour les tests HTTP et MCP, ce qui évite les délais dépassés au démarrage.',
  },
  '#138': {
    en: 'CI now launches the built app against the fixture timetable and checks key pages, API endpoints, /mcp over HTTP, and the per-visitor rate limit on every pull request.',
    fr: 'L’intégration continue lance maintenant l’application compilée avec l’horaire de test et vérifie les pages principales, les points de terminaison API, /mcp sur HTTP et la limite de requêtes sur chaque demande de tirage.',
  },
  '#137': {
    en: 'The trip search form now reappears if you hide it on a phone with More map and widen the window to desktop size, and builds now check for unused code and tool-doc drift.',
    fr: 'Le formulaire de recherche réapparaît maintenant si vous le masquez sur mobile avec Plus de carte puis agrandissez la fenêtre, et la compilation vérifie désormais le code inutilisé et la liste des outils.',
  },
  '#130': {
    en: 'The eval tool was released as version 0.3.0.',
    fr: 'L’outil d’évaluation a été publié en version 0.3.0.',
  },
  '#129': {
    en: 'The Ottawa eval now has 36 questions with six hand-checked OC Transpo answers, three runs each for Claude Sonnet 5.5 and gpt-5.6-luna, and the full side-by-side layout on /eval.',
    fr: 'L’évaluation d’Ottawa compte maintenant 36 questions dont six vérifiées sur le site d’OC Transpo, trois essais chacun pour Claude Sonnet 5.5 et gpt-5.6-luna, et l’affichage côte à côte complet sur /eval.',
  },
  '#121': {
    en: 'The eval tool was released as version 0.2.0.',
    fr: 'L’outil d’évaluation a été publié en version 0.2.0.',
  },
  '#113': {
    en: 'The MCP server was released as version 0.6.0.',
    fr: 'Le serveur MCP a été publié en version 0.6.0.',
  },
  '#127': {
    en: 'find_route can now filter by mode and match "O-Train", and next_departures supports up to 50 departures with a next_at cursor for paging.',
    fr: 'find_route peut maintenant filtrer par mode et trouver « O-Train », et next_departures accepte jusqu’à 50 départs avec un curseur next_at pour paginer.',
  },
  '#124': {
    en: 'The /eval page now shows results from multiple AI models side by side, adding three runs of gpt-5.6-luna alongside Claude Sonnet 5.5.',
    fr: 'La page /eval affiche maintenant les résultats de plusieurs modèles d’IA côte à côte, avec trois essais de gpt-5.6-luna en plus de Claude Sonnet 5.5.',
  },
  '#128': {
    en: 'Daily route-by-hour reliability summaries are now exported as CSV files and copied nightly to a GitHub release off the Fly volume.',
    fr: 'Les résumés quotidiens de fiabilité par circuit et par heure sont maintenant exportés en CSV et copiés chaque nuit dans une publication GitHub hors du volume Fly.',
  },
  '#126': {
    en: 'Every page now says that the site is unofficial and not affiliated with OC Transpo or the City of Ottawa, and the README lists the data credits.',
    fr: 'Chaque page indique maintenant que le site est non officiel et pas affilié à OC Transpo ni à la Ville d’Ottawa, et le README liste les sources des données.',
  },
  '#125': {
    en: 'The route picker on the reliability page now gives its arrow more room from the right border.',
    fr: 'Le sélecteur de circuit sur la page de fiabilité laisse maintenant plus d’espace entre sa flèche et le bord droit.',
  },
  '#122': {
    en: 'The site now has a Reliability page showing how often each OC Transpo bus route has run on time by day and hour, with a stop filter and a table view.',
    fr: 'Le site a maintenant une page Fiabilité montrant à quelle fréquence chaque circuit d’autobus d’OC Transpo a été à l’heure par jour et par heure, avec un filtre par arrêt et une vue en tableau.',
  },
  '#120': {
    en: 'The server now shares internal helpers to read a route’s hourly delay grid and OC Transpo bus route list in one pass.',
    fr: 'Le serveur partage maintenant des fonctions internes pour lire en une passe la grille horaire des retards d’un circuit et la liste des circuits d’autobus d’OC Transpo.',
  },
  '#119': {
    en: 'The eval tool can now run non-Claude models through codex exec alongside claude -p.',
    fr: 'L’outil d’évaluation peut maintenant lancer des modèles autres que Claude via codex exec en plus de claude -p.',
  },
  '#118': {
    en: 'An older reliability history file is now upgraded in place, so the trips already recorded are kept.',
    fr: 'Un ancien fichier d’historique de fiabilité est maintenant mis à niveau sur place, pour conserver les trajets déjà enregistrés.',
  },
  '#117': {
    en: 'The status endpoint now reports free and total disk space for the timetable volume, so storage can be watched without SSH.',
    fr: 'Le point de terminaison d’état indique maintenant l’espace disque libre et total du volume des horaires, afin de surveiller le stockage sans SSH.',
  },
  '#116': {
    en: 'Fly health checks now use a small /api/health endpoint instead of loading the full English home page.',
    fr: 'Les vérifications d’état sur Fly utilisent maintenant une petite route /api/health au lieu de charger toute la page d’accueil en anglais.',
  },
  '#115': {
    en: 'The repository now tells GitHub Copilot what to look at when it reviews a pull request, such as changes to the deploy and release workflows.',
    fr: 'Le dépôt indique maintenant à GitHub Copilot quoi examiner lors de la revue d’une demande de tirage, comme les changements aux flux de déploiement et de publication.',
  },
  '#114': {
    en: 'Trip options can now show how often the bus on each ride has been more than 5 minutes late, when enough history has been recorded.',
    fr: 'Les options de trajet peuvent maintenant indiquer à quelle fréquence l’autobus de chaque trajet a eu plus de 5 minutes de retard, lorsque assez d’historique a été enregistré.',
  },
  '#112': {
    en: 'A local install of the server can now read reliability figures from the hosted history, instead of always saying there is not enough data.',
    fr: 'Une installation locale du serveur peut maintenant lire les chiffres de fiabilité de l’historique hébergé, au lieu de toujours dire qu’il n’y a pas assez de données.',
  },
  '#111': {
    en: 'The status page now shows whether the delay recorder is watching trips and writing observations.',
    fr: 'La page d’état indique maintenant si l’enregistreur de retards suit des trajets et écrit des observations.',
  },
  '#110': {
    en: 'The reliability tool now reports how many scheduled trips were cancelled, so a route that drops buses does not look more punctual than it is.',
    fr: 'L’outil de fiabilité indique maintenant combien de trajets prévus ont été annulés, pour qu’un circuit qui retire des autobus ne paraisse pas plus ponctuel qu’il ne l’est.',
  },
  '#109': {
    en: 'The reliability tool now waits for enough trips and days, not only enough stop observations, before it reports how often a route is late.',
    fr: 'L’outil de fiabilité attend maintenant assez de trajets et de jours, et pas seulement assez d’observations d’arrêts, avant d’indiquer à quelle fréquence un circuit est en retard.',
  },
  '#101': {
    en: 'The changelog now lists plain sentences for public changes. Open a row to see the commit message and pull request.',
    fr: 'Le journal des modifications liste maintenant des phrases simples pour les changements publics. Ouvrez une ligne pour voir le message de commit et la demande de tirage.',
  },
  '#94': {
    en: 'The MCP server was released as version 0.5.0, with the reliability tool, French next_departures text, and an icon in the MCP Registry.',
    fr: 'Le serveur MCP a été publié en version 0.5.0, avec l’outil de fiabilité, le texte de next_departures en français et une icône dans le registre MCP.',
  },
  '#100': {
    en: 'A pull request without its own changelog note now fails its checks, instead of failing the main branch after it merges.',
    fr: 'Une demande de tirage sans sa propre note de journal échoue maintenant à ses vérifications, au lieu de faire échouer la branche principale après la fusion.',
  },
  '#98': {
    en: 'The changelog now has its missing note for the French next_departures reply text, so the checks pass again.',
    fr: 'Le journal des modifications a maintenant sa note manquante pour le texte de réponse de next_departures en français, donc les vérifications passent de nouveau.',
  },
  '#97': {
    en: 'The MCP Registry listing now has an icon, so directories like mcptry can show it.',
    fr: 'La fiche du registre MCP a maintenant une icône, donc les annuaires comme mcptry peuvent l’afficher.',
  },
  '#95': {
    en: 'When asked for French, next_departures now writes its reply text in French too, not only the board and the note.',
    fr: 'Quand on demande le français, next_departures écrit maintenant aussi le texte de sa réponse en français, et pas seulement le tableau et la note.',
  },
  '#96': {
    en: 'The changelog now lists plain sentences. Open one to see the commit message and pull request.',
    fr: 'Le journal des modifications liste maintenant des phrases simples. Ouvrez-en une pour voir le message de commit et la demande de tirage.',
  },
  '#99': {
    en: 'The changelog now has its missing note for the reliability tool, so the checks pass again and the site can deploy.',
    fr: 'Le journal des modifications a maintenant sa note manquante pour l’outil de fiabilité, donc les vérifications passent de nouveau et le site peut se déployer.',
  },
  '#91': {
    en: 'The server now records how late buses run, and a new reliability tool reports how often a route is on time at a stop. It says there is not enough data until enough has been recorded.',
    fr: 'Le serveur enregistre maintenant le retard des autobus, et un nouvel outil de fiabilité indique à quelle fréquence un circuit est à l’heure à un arrêt. Il dit qu’il n’y a pas assez de données tant qu’il n’en a pas assez enregistré.',
  },
  '#89': {
    en: 'After each deploy, the live site is now smoke-tested.',
    fr: 'Après chaque déploiement, le site en ligne passe maintenant un test de fumée.',
  },
  '#87': {
    en: 'The French departures board now comes from the server, so the website no longer patches those strings itself.',
    fr: 'Le tableau des départs en français vient maintenant du serveur, donc le site ne corrige plus ces textes lui-même.',
  },
  '#93': {
    en: 'The data-folder tests now work on Windows and on other systems, and they skip a rename that Windows cannot do while a file is open.',
    fr: 'Les tests du dossier de données fonctionnent maintenant sous Windows et sur les autres systèmes, et ils sautent un renommage que Windows refuse tant qu’un fichier est ouvert.',
  },
  '#85': {
    en: 'Claude and other AI tools can show the departures board in French, and next_departures notes and errors can be French too.',
    fr: 'Claude et les autres outils d’IA peuvent afficher le tableau des départs en français, et les notes et erreurs de next_departures peuvent aussi être en français.',
  },
  '#84': {
    en: 'The README now shows screenshots of the departures board and the trip planner.',
    fr: 'Le README montre maintenant des captures du tableau des départs et du planificateur de trajets.',
  },
  '#83': {
    en: 'The playground and the MCP guide now include service_status, so you can try live route alerts from the site.',
    fr: 'L’atelier et le guide MCP comprennent maintenant service_status, pour essayer les alertes de ligne en direct depuis le site.',
  },
  '#82': {
    en: 'The website can reuse the service_status request and reply shapes from the server package.',
    fr: 'Le site peut réutiliser les formes de requête et de réponse de service_status du paquet serveur.',
  },
  '#79': {
    en: 'The eval tool was released as version 0.1.4.',
    fr: 'L’outil d’évaluation a été publié en version 0.1.4.',
  },
  '#80': {
    en: 'The MCP server was released as version 0.4.0.',
    fr: 'Le serveur MCP a été publié en version 0.4.0.',
  },
  '#81': {
    en: 'The commute brief test now uses a fixed clock, so live alerts no longer make it fail.',
    fr: 'Le test du résumé de trajet utilise maintenant une horloge fixe, donc les alertes en direct ne le font plus échouer.',
  },
  '#77': {
    en: 'Trip planning now has property checks, plus spot checks against published schedules.',
    fr: 'La planification de trajets a maintenant des vérifications de propriétés, plus des contrôles ponctuels contre les horaires publiés.',
  },
  '#76': {
    en: 'commute_advice can return a shorter brief reply, and a script can measure how large tool replies are.',
    fr: 'commute_advice peut renvoyer une réponse courte, et un script peut mesurer la taille des réponses des outils.',
  },
  '#73': {
    en: 'The status page now counts tool calls and errors.',
    fr: 'La page d’état compte maintenant les appels d’outils et les erreurs.',
  },
  '#75': {
    en: 'You can ask which OC Transpo routes have detours or disruptions, including whether Line 1 is running normally.',
    fr: 'Vous pouvez demander quelles lignes d’OC Transpo ont des détours ou des perturbations, y compris si la Ligne 1 circule normalement.',
  },
  '#74': {
    en: 'The server now runs on Node 24, with the date and time support that Node 24 does not include.',
    fr: 'Le serveur fonctionne maintenant sous Node 24, avec le support des dates et heures que Node 24 n’inclut pas.',
  },
  '#71': {
    en: 'find_place is now marked as a local search, and the eval README no longer names an old server version.',
    fr: 'find_place est maintenant indiqué comme une recherche locale, et le README d’évaluation ne nomme plus une ancienne version du serveur.',
  },
  '#72': {
    en: 'The departures board on the French site now appears in French.',
    fr: 'Le tableau des départs du site français s’affiche maintenant en français.',
  },
  '#70': {
    en: 'A bus with a known heading now shows an arrow pointing the way it is going.',
    fr: 'Un bus dont on connaît le cap affiche maintenant une flèche dans le sens de la marche.',
  },
  '#69': {
    en: 'After a release, every open release pull request is refreshed.',
    fr: 'Après une publication, chaque demande de publication encore ouverte est actualisée.',
  },
  '#68': {
    en: 'The eval tool was released as version 0.1.3.',
    fr: 'L’outil d’évaluation a été publié en version 0.1.3.',
  },
  '#64': {
    en: 'The verification map now covers the changelog page and the newer trip details.',
    fr: 'La carte de vérification couvre maintenant la page du journal des modifications et les nouveaux détails de trajet.',
  },
  '#67': {
    en: 'The MCP server was released as version 0.3.1.',
    fr: 'Le serveur MCP a été publié en version 0.3.1.',
  },
  '#66': {
    en: 'The eval tool now reports its released version to the servers it tests.',
    fr: 'L’outil d’évaluation indique maintenant sa version publiée aux serveurs qu’il teste.',
  },
  '#65': {
    en: 'The server now reports its released version to clients.',
    fr: 'Le serveur indique maintenant sa version publiée aux clients.',
  },
  '#62': {
    en: 'The MCP server was released as version 0.3.0.',
    fr: 'Le serveur MCP a été publié en version 0.3.0.',
  },
  '#59': {
    en: 'The site now has a changelog page that lists every commit.',
    fr: 'Le site a maintenant une page de journal qui liste chaque commit.',
  },
  '#60': {
    en: 'Server releases are now listed in the MCP Registry.',
    fr: 'Les versions du serveur sont maintenant inscrites dans le registre MCP.',
  },
  '#61': {
    en: 'A pull request whose title is not a conventional commit is now refused.',
    fr: 'Une demande de fusion dont le titre n’est pas un commit conventionnel est maintenant refusée.',
  },
  '#58': {
    en: 'An extra bus is named by its last stop, and the site shows the credit STO requires.',
    fr: 'Un bus supplémentaire est nommé d’après son dernier arrêt, et le site affiche la mention exigée par la STO.',
  },
  '#56': {
    en: 'Bus positions on the map now refresh every 30 seconds.',
    fr: 'Les positions des bus sur la carte se rafraîchissent maintenant toutes les 30 secondes.',
  },
  '#57': {
    en: 'You can drag the departures list beside the map.',
    fr: 'Vous pouvez faire glisser la liste des départs à côté de la carte.',
  },
  '#55': {
    en: 'The MCP server was released as version 0.2.0.',
    fr: 'Le serveur MCP a été publié en version 0.2.0.',
  },
  '#54': {
    en: 'Releases now go through release-please and trusted publishing.',
    fr: 'Les publications passent maintenant par release-please et la publication de confiance.',
  },
  fc148487c9943704ab5482bbc28f8762c772343e: {
    en: 'The full departures list now sits above the street map.',
    fr: 'La liste complète des départs se trouve maintenant au-dessus de la carte des rues.',
  },
  '0a36b133419710356b60e93f847596b466fd5520': {
    en: 'Departures can be drawn on a street map, and the site can suggest stop codes.',
    fr: 'Les départs peuvent être dessinés sur une carte des rues, et le site peut suggérer des codes d’arrêt.',
  },
  '97b38d07ea027dde07a64a634776e50b5152ff17': {
    en: 'You can open a departures board for a stop.',
    fr: 'Vous pouvez ouvrir un tableau des départs pour un arrêt.',
  },
  '#48': {
    en: 'Trips now account for one-way road closures and daily hours, and STO live data is fetched the same way as OC Transpo.',
    fr: 'Les trajets tiennent maintenant compte des fermetures à sens unique et des heures quotidiennes, et les données en direct de la STO sont lues comme celles d’OC Transpo.',
  },
  '#50': {
    en: 'The eval tool was released as version 0.1.2.',
    fr: 'L’outil d’évaluation a été publié en version 0.1.2.',
  },
  '#49': {
    en: 'The docs now link the npm packages, and the eval report names tools that wrote no questions.',
    fr: 'La documentation lie maintenant les paquets npm, et le rapport d’évaluation nomme les outils qui n’ont écrit aucune question.',
  },
  '#45': {
    en: 'The departures board refreshes, and the server is listed for people who want to run it.',
    fr: 'Le tableau des départs se rafraîchit, et le serveur est listé pour les personnes qui veulent l’exécuter.',
  },
  '#47': {
    en: 'The eval tool can generate questions one tool at a time.',
    fr: 'L’outil d’évaluation peut générer des questions un outil à la fois.',
  },
  '#44': {
    en: 'The eval tool can score any MCP server with generated questions.',
    fr: 'L’outil d’évaluation peut noter n’importe quel serveur MCP avec des questions générées.',
  },
  '#46': {
    en: 'The README is shorter, and the longer detail now lives in docs/.',
    fr: 'Le README est plus court, et le détail plus long se trouve maintenant dans docs/.',
  },
  '#43': {
    en: 'The setup guide now shows the published npx server.',
    fr: 'Le guide d’installation montre maintenant le serveur npx publié.',
  },
  '#42': {
    en: 'The verification map was updated to match the current app.',
    fr: 'La carte de vérification a été mise à jour pour correspondre à l’application actuelle.',
  },
  '#41': {
    en: 'The generated tool contract was removed.',
    fr: 'Le contrat d’outils généré a été retiré.',
  },
  '#40': {
    en: 'contracts.md is now generated from the tool definitions.',
    fr: 'contracts.md est maintenant généré à partir des définitions des outils.',
  },
  '#39': {
    en: 'You can run @ottawamcp/server with npx.',
    fr: 'Vous pouvez lancer @ottawamcp/server avec npx.',
  },
  '#37': {
    en: 'In an MCP Apps client, next_departures can show a departures board.',
    fr: 'Dans un client MCP Apps, next_departures peut afficher un tableau des départs.',
  },
  '#38': {
    en: 'The site now has a tool playground and a line that says how fresh the data is.',
    fr: 'Le site a maintenant un atelier d’outils et une ligne qui indique la fraîcheur des données.',
  },
  '#36': {
    en: 'You can look up a route’s name and destinations with find_route.',
    fr: 'Vous pouvez consulter le nom et les destinations d’une ligne avec find_route.',
  },
  '#35': {
    en: 'The eval tool can run the question set with the server’s tools, and the site has an /eval dashboard.',
    fr: 'L’outil d’évaluation peut lancer le jeu de questions avec les outils du serveur, et le site a un tableau de bord /eval.',
  },
  '#33': {
    en: 'There is now a 30-question eval set and a baseline that answers without tools.',
    fr: 'Il y a maintenant un jeu de 30 questions d’évaluation et une référence qui répond sans outils.',
  },
  ea3387d759a8edd5a04039fbcbd8b7c64002f5db: {
    en: 'You can drag the trip panel, and the phone map has more room.',
    fr: 'Vous pouvez faire glisser le panneau de trajet, et la carte sur téléphone a plus de place.',
  },
  '#30': {
    en: 'Place-search tests now expect the English name from the merged results.',
    fr: 'Les tests de recherche de lieux attendent maintenant le nom anglais des résultats fusionnés.',
  },
  '98924e195b54908cf39d952ff578cc4e3f1346d9': {
    en: 'The docs now say that a Park and Ride lot behind the start is not on that trip.',
    fr: 'La documentation dit maintenant qu’un parc-o-bus situé derrière le départ n’est pas sur ce trajet.',
  },
  '2e3cd6a55d1287888bc34901d8910bc901555129': {
    en: 'find_place now returns a place it already has, instead of missing it.',
    fr: 'find_place renvoie maintenant un lieu qu’il a déjà, au lieu de le manquer.',
  },
  '27351103eade3c60acc39074f4a8b0e0444c5416': {
    en: 'A test now locks which disconnected street paths stay in the walking graph.',
    fr: 'Un test fixe maintenant quels chemins de rue déconnectés restent dans le graphe de marche.',
  },
  '87046900b2a530b039bc628b64817bc940e6647d': {
    en: 'Place names now follow the language of the page.',
    fr: 'Les noms de lieux suivent maintenant la langue de la page.',
  },
  '9b2dbd52cb5925b4d477c06f7461052f200501c4': {
    en: 'A Park and Ride stay on the trip, and the City note is included.',
    fr: 'Un parc-o-bus reste sur le trajet, et la note de la Ville est incluse.',
  },
  '6d65fadd56cf07e4d99c744db3cd58630005885c': {
    en: 'A far street piece is kept, so a hairpin walk keeps its length.',
    fr: 'Un tronçon de rue éloigné est conservé, pour qu’une marche en épingle garde sa longueur.',
  },
  '236cd6d7a4fe8658af1d993f5fc9b401dc1d492c': {
    en: 'A test now shows when find_place misses a place the index already holds.',
    fr: 'Un test montre maintenant quand find_place manque un lieu que l’index contient déjà.',
  },
  b3ba0c25e919a76d486fe12ebf0a64805c76b24f: {
    en: 'A test now fails when a place name ignores the page language.',
    fr: 'Un test échoue maintenant quand un nom de lieu ignore la langue de la page.',
  },
  '2714854b4e13a86695db2b4e0ebfc935f1a7d2eb': {
    en: 'A test now requires Park and Ride to stay on the trip and to quote the City note.',
    fr: 'Un test exige maintenant que le parc-o-bus reste sur le trajet et cite la note de la Ville.',
  },
  fa690d17a09c47a85bbb01505e5ca364e6ce8fe7: {
    en: 'A hairpin walk that was estimated as 65 m is now recorded.',
    fr: 'Une marche en épingle estimée à 65 m est maintenant enregistrée.',
  },
  '8c7f48cb833094d9a0b7005e372d6693266d139b': {
    en: 'Stop search now matches a compass word only as the letter printed in the stop name.',
    fr: 'La recherche d’arrêt ne reconnaît maintenant un mot de direction que comme la lettre imprimée dans le nom de l’arrêt.',
  },
  b1d17501fe082bee9ff981347a3c7bd500b5f467: {
    en: 'Service alerts now keep the routes named in the alert text.',
    fr: 'Les alertes de service conservent maintenant les lignes nommées dans le texte de l’alerte.',
  },
  '5c6312d20126674a5d79a14898be6acd4905b4a4': {
    en: 'A straight walk is used only when it is no longer than the walk to either street.',
    fr: 'Une marche en ligne droite n’est utilisée que si elle n’est pas plus longue que la marche vers l’une ou l’autre rue.',
  },
  e6abf158c3a13dbff79d377f94926d0075286a42: {
    en: 'A road closure is now measured along the line the City published.',
    fr: 'Une fermeture de route est maintenant mesurée le long de la ligne publiée par la Ville.',
  },
  '88ae09931e677216f3737707d953f2c988f0ee9c': {
    en: 'Each time on the trip axis is now labeled in Ottawa local time.',
    fr: 'Chaque heure sur l’axe du trajet est maintenant indiquée à l’heure locale d’Ottawa.',
  },
  e840df1013135b461b6347df76511bd959147787: {
    en: 'A test now requires a walk between two streets to use the bridge.',
    fr: 'Un test exige maintenant qu’une marche entre deux rues emprunte le pont.',
  },
  a549f7c4203c361c7f68c0b8cb032bcacd6e1684: {
    en: 'You can find a stop when the query spells the letters the stop name prints.',
    fr: 'Vous pouvez trouver un arrêt quand la recherche écrit les lettres imprimées dans le nom de l’arrêt.',
  },
  bbe9f7b957f6650dbf261e45ed86a335865af8ce: {
    en: 'A test now records that route 99 misses the Limebank detour.',
    fr: 'Un test enregistre maintenant que la ligne 99 manque le détour de Limebank.',
  },
  c24db6af9a0187702d819763e5d30a2b44a8bab3: {
    en: 'A test now expects a road closure to count along its published line.',
    fr: 'Un test attend maintenant qu’une fermeture de route compte le long de sa ligne publiée.',
  },
  adf9a5275989c26878d2f5af75657d272d4c5201: {
    en: 'A test now expects spring-forward ticks on Ottawa’s clock.',
    fr: 'Un test attend maintenant les graduations du passage à l’heure avancée sur l’horloge d’Ottawa.',
  },
  '045a3ef902de771034d19ee5018faf312e768289': {
    en: 'The stop queries that find_stop drops are now recorded.',
    fr: 'Les recherches d’arrêt que find_stop laisse tomber sont maintenant enregistrées.',
  },
  '#20': {
    en: 'The live site now deploys on one machine after the tests pass.',
    fr: 'Le site en ligne se déploie maintenant sur une seule machine après la réussite des tests.',
  },
  ddbd38b10d89b8f050397e69ca4e060a0d683f17: {
    en: 'The live site now deploys on one machine after the tests pass.',
    fr: 'Le site en ligne se déploie maintenant sur une seule machine après la réussite des tests.',
  },
  '#19': {
    en: 'The site now says it is not affiliated with OC Transpo, the STO, or the City.',
    fr: 'Le site indique maintenant qu’il n’est pas affilié à OC Transpo, à la STO ni à la Ville.',
  },
  '#18': {
    en: 'The site and the MCP server were deployed to Fly.io.',
    fr: 'Le site et le serveur MCP ont été déployés sur Fly.io.',
  },
  '#14': {
    en: 'Departures and trips now include OC Transpo service alerts.',
    fr: 'Les départs et les trajets comprennent maintenant les alertes de service d’OC Transpo.',
  },
  '#17': {
    en: 'Address search no longer uses Photon. find_place answers only from the local OpenStreetMap index.',
    fr: 'La recherche d’adresse n’utilise plus Photon. find_place répond seulement à partir de l’index OpenStreetMap local.',
  },
  '#12': {
    en: 'You can plan a trip that changes between OC Transpo and STO.',
    fr: 'Vous pouvez planifier un trajet qui passe d’OC Transpo à la STO.',
  },
  '#11': {
    en: 'next_departures now lists extra buses.',
    fr: 'next_departures liste maintenant les bus supplémentaires.',
  },
  '#15': {
    en: 'You can ask for wheelchair access, a walk limit, and a Park and Ride option.',
    fr: 'Vous pouvez demander l’accès en fauteuil roulant, une limite de marche et une option parc-o-bus.',
  },
  '#16': {
    en: 'Address search now answers from a local OpenStreetMap index.',
    fr: 'La recherche d’adresse répond maintenant à partir d’un index OpenStreetMap local.',
  },
  '#10': {
    en: 'The site can be hosted, with MCP over HTTP, a per-visitor limit, visitor wording, and data credits.',
    fr: 'Le site peut être hébergé, avec MCP en HTTP, une limite par visiteur, des textes pour les visiteurs et les crédits de données.',
  },
  '3d45f03dab694d717d678bc46edd1c178291e3f3': {
    en: 'The repository now uses Bun to install dependencies and run workspace scripts.',
    fr: 'Le dépôt utilise maintenant Bun pour installer les dépendances et lancer les scripts de l’espace de travail.',
  },
  '#8': {
    en: 'The site now has a bilingual guide for connecting Claude and other AI tools.',
    fr: 'Le site a maintenant un guide bilingue pour connecter Claude et d’autres outils d’IA.',
  },
  '#9': {
    en: 'The map now paints a bird’s-eye OC Transpo bus.',
    fr: 'La carte dessine maintenant un bus d’OC Transpo vu d’en haut.',
  },
  dc8f3283c84ab0a11f488fe31207e8f22869c0a7: {
    en: 'The README now notes that the Photon demo API can be down.',
    fr: 'Le README indique maintenant que l’API de démonstration Photon peut être indisponible.',
  },
  c6436dd013c90e17a95eab0c222ee2cf9f87ed9e: {
    en: 'The project now has a LICENSE file.',
    fr: 'Le projet a maintenant un fichier LICENSE.',
  },
  '28876dd53ac225d5bf59d886232ff29ebdc0ea1c': {
    en: 'On phones, the trip stays clear of the map controls, and the checklist was corrected.',
    fr: 'Sur téléphone, le trajet reste à l’écart des commandes de la carte, et la liste de contrôle a été corrigée.',
  },
  da0d371eddfd448b6d4fea8ee74f6b7b419079ef: {
    en: 'The dev server reloads its tools after an edit, and the page says why bus positions failed.',
    fr: 'Le serveur de développement recharge ses outils après une modification, et la page dit pourquoi les positions des bus ont échoué.',
  },
  c3a5cdab6fe90419b52bf4ee33bdeb6f20eb2eff: {
    en: 'The map keeps following the bus you selected, and live buses are documented.',
    fr: 'La carte continue de suivre le bus que vous avez choisi, et les bus en direct sont documentés.',
  },
  '84694a67f9b2e2a6476b29a3c472f61257089cf4': {
    en: 'The map shows the bus and the trip together, with clearer arrows.',
    fr: 'La carte montre le bus et le trajet ensemble, avec des flèches plus claires.',
  },
  f3d8108d1726174ad667d202005d376e5227237d: {
    en: 'You can see live buses on the map and ask where a bus is.',
    fr: 'Vous pouvez voir les bus en direct sur la carte et demander où se trouve un bus.',
  },
  '42e4dc35116f955df2b3f48737212303a29da8c9': {
    en: 'Departures now use OC Transpo’s live predictions and cancellations.',
    fr: 'Les départs utilisent maintenant les prévisions en direct et les annulations d’OC Transpo.',
  },
  '3d463533986181a7bd9795bb44f431c05c3aa3d0': {
    en: 'The schedule database now keeps OC Transpo trip ids and stop sequences.',
    fr: 'La base des horaires conserve maintenant les identifiants de trajet et les séquences d’arrêts d’OC Transpo.',
  },
  cc2b8920e1ae3c678e857efde0848358427213c5: {
    en: 'The verification skill now notes the street map.',
    fr: 'L’outil de vérification mentionne maintenant la carte des rues.',
  },
  bfbf77ebf48329a4f95b1e5c2a6bb6b6e08d13d5: {
    en: 'Walks now follow real streets from OpenStreetMap.',
    fr: 'Les marches suivent maintenant les vraies rues d’OpenStreetMap.',
  },
  '01353049fe7da373ee9803082b66e298af6b35c5': {
    en: 'The verification harness is safer, holds the viewport, and matches the feature map again.',
    fr: 'L’outil de vérification est plus sûr, conserve la taille de la fenêtre et correspond de nouveau à la carte des fonctions.',
  },
  '583fc7268d0e25c212a86b7143b7b151b7c7f988': {
    en: 'A browser viewport override now stays in place across verification steps.',
    fr: 'Un changement de taille de fenêtre du navigateur reste maintenant en place d’une étape de vérification à l’autre.',
  },
  c4eaced3b5fc6de0672eeccc2066749ef1991e5b: {
    en: 'The project now has a verification skill and a feature map.',
    fr: 'Le projet a maintenant un outil de vérification et une carte des fonctions.',
  },
  '274fd8eaffb7c11d549e6ce90bc1a8acda0587f1': {
    en: 'The trip planner and its share links now accept street addresses.',
    fr: 'Le planificateur de trajets et ses liens de partage acceptent maintenant les adresses.',
  },
  '20b10d11d651796aeccbaab7f14ae990c10a4d74': {
    en: 'find_place can look up Ottawa and Gatineau addresses.',
    fr: 'find_place peut trouver des adresses à Ottawa et à Gatineau.',
  },
  '3293ddae1eb445a16dfa704ab924250ed0a8f29f': {
    en: 'The schedule can reload while the server runs, and the docs cover the background refresh.',
    fr: 'L’horaire peut se recharger pendant que le serveur tourne, et la documentation couvre le rafraîchissement en arrière-plan.',
  },
  dc2981993367b33176f9289dbc6d82df1b06ab91: {
    en: 'The timetable refresh now runs one at a time, on a schedule.',
    fr: 'Le rafraîchissement de l’horaire s’exécute maintenant un à la fois, selon un horaire.',
  },
  '4692c4002116797f9c41bb3b093e4a9d6129264f': {
    en: 'GitHub Actions now runs the tests on each change.',
    fr: 'GitHub Actions lance maintenant les tests à chaque changement.',
  },
  fb6a802181ad29290f5ad03d1c270d8f1c493b0b: {
    en: 'Road work now says when it happens only at certain hours.',
    fr: 'Les travaux routiers indiquent maintenant quand ils n’ont lieu qu’à certaines heures.',
  },
  '1662385844381b42eac63d3fe254b640c31066a0': {
    en: 'The web app is documented, and the map data is credited.',
    fr: 'L’application web est documentée, et les données de la carte sont créditées.',
  },
  f93e0b8c75367e31a52d99addda4c50e3c6f6e1a: {
    en: 'The site now has a trip planning page and a map.',
    fr: 'Le site a maintenant une page de planification de trajets et une carte.',
  },
  '33b01875f4429aaa47036e56b1e58f9da285fa4e': {
    en: 'The trip page now has a time ruler, stop names, and shareable trip links.',
    fr: 'La page de trajet a maintenant une règle de temps, les noms d’arrêts et des liens de trajet à partager.',
  },
  d2302f327f4a6843cc73a30da1066df501b35bd5: {
    en: 'The website package was added, with one route that calls the MCP tools.',
    fr: 'Le paquet du site a été ajouté, avec une route qui appelle les outils MCP.',
  },
  ac970af4d0181e18828e1a139206a4418c8bb174: {
    en: 'Each trip leg now includes the path it follows.',
    fr: 'Chaque segment de trajet comprend maintenant le tracé qu’il suit.',
  },
  b0f27bce5978dcb206250c98001ee9c296366411: {
    en: 'The planner can offer a later departure when that trip still arrives sooner.',
    fr: 'Le planificateur peut proposer un départ plus tardif quand ce trajet arrive quand même plus tôt.',
  },
  '9588424b8cec911a3b8d6b874ea58a149b3e140e': {
    en: 'commute_advice, its limits, and when to rebuild are now documented.',
    fr: 'commute_advice, ses limites et le moment de reconstruire sont maintenant documentés.',
  },
  aea6578f32fc12a82b68978459bc3233b1a5ad27: {
    en: 'commute_advice can plan a trip and name the road events on the streets its buses use.',
    fr: 'commute_advice peut planifier un trajet et nommer les événements routiers sur les rues empruntées par ses bus.',
  },
  '056421a187d317b0ae446b6daf7dcd7d1dcc9df3': {
    en: 'A trip planner now uses the scheduled timetable.',
    fr: 'Un planificateur de trajets utilise maintenant l’horaire prévu.',
  },
  '7a60a2193179a5b79b16977e838e4e023a919329': {
    en: 'Stop times are stored once, as patterns, timings, and trips.',
    fr: 'Les heures d’arrêt sont stockées une fois, sous forme de motifs, d’horaires et de trajets.',
  },
  '84a861f2ca782b372c7411c9d0e8a036567ff967': {
    en: 'The tools now share time parsing and the start of the service day.',
    fr: 'Les outils partagent maintenant la lecture des heures et le début de la journée de service.',
  },
  '5a5a4023fdae0033e320e990105b8f7e57af1be1': {
    en: 'A road event now says whether it is inside its scheduled window.',
    fr: 'Un événement routier indique maintenant s’il est dans sa plage horaire prévue.',
  },
  '0e6783fa1cf7f96b0bdaf0aa570e233d64284e6a': {
    en: 'Setup, client config, tools, and limits are now documented.',
    fr: 'L’installation, la configuration des clients, les outils et les limites sont maintenant documentés.',
  },
  ddfae0be098ea2b0934cf24c2075834fe407c1a5: {
    en: 'The tools can now be served over stdio.',
    fr: 'Les outils peuvent maintenant être servis en stdio.',
  },
  b8e5f56e346f4af99a9728e9542d334fbc959980: {
    en: 'road_events and park_and_ride now read City of Ottawa feeds.',
    fr: 'road_events et park_and_ride lisent maintenant les flux de la Ville d’Ottawa.',
  },
  '8a461718ce6b799bd9db15c41c46605442ec875b': {
    en: 'You can find a stop and see its next departures.',
    fr: 'Vous pouvez trouver un arrêt et voir ses prochains départs.',
  },
  '21dc5ba11fd330ee9e8de8fbc6af652575734732': {
    en: 'The repository became a workspace, and OC Transpo schedules can be imported.',
    fr: 'Le dépôt est devenu un espace de travail, et les horaires d’OC Transpo peuvent être importés.',
  },
  '085d9464d3fa8426eee0cc43bd595b4dc75305fa': {
    en: 'The repository was started.',
    fr: 'Le dépôt a été créé.',
  },
};

export function noteFor(commit: Commit, notes: Record<string, ChangelogNote> = CHANGELOG_NOTES): ChangelogNote | null {
  if (commit.pullRequest != null) {
    const byPullRequest = notes[`#${commit.pullRequest}`];
    if (byPullRequest) return byPullRequest;
  }
  return notes[commit.hash] ?? null;
}
