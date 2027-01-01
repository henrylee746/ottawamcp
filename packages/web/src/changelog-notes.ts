import type { Commit } from './changelog.ts';

export type ChangelogNote = { en: string; fr: string };

export const CHANGELOG_NOTES: Record<string, ChangelogNote> = {
  '#315': {
    en: 'Asking for “Route 7” or “Line 1” now works in every tool. Live buses no longer says there are none when the route is written that way.',
    fr: 'Demander « Route 7 » ou « Line 1 » fonctionne maintenant dans tous les outils. Les bus en direct ne disent plus qu’il n’y en a aucun quand la ligne est écrite ainsi.',
  },
  '#305': {
    en: 'Selecting a bus in the trip planner now shows only that bus in the panel. Closing it takes you back to your trips.',
    fr: 'Choisir un autobus dans le planificateur n’affiche plus que cet autobus dans le panneau. Le fermer vous ramène à vos trajets.',
  },
  '#306': {
    en: 'Tapping a tab or link now responds right away. Departures, Routes and AI tools are fetched before you tap, and pages that still need a moment show a loading spinner.',
    fr: 'Toucher un onglet ou un lien réagit maintenant tout de suite. Départs, Lignes et Outils IA sont chargés avant que vous les touchiez, et les pages qui demandent encore un instant affichent une roue de chargement.',
  },
  '#304': {
    en: 'A late trip that has not left its first stop now reads “Not started yet, expected 8 min late” instead of “Live, 8 min late”. The Departures map now says when no bus is reporting its position.',
    fr: 'Un voyage en retard qui n’a pas quitté son premier arrêt indique maintenant « Pas encore parti, 8 min de retard prévu » au lieu de « En temps réel, 8 min de retard ». La carte de la page Départs indique maintenant quand aucun bus ne signale sa position.',
  },
  '#312': {
    en: 'STO trips on or after January 1, 2027 now show the new card fare of $4.10. Trips in 2026 still show $4.00.',
    fr: 'Les trajets de la STO à compter du 1er janvier 2027 affichent maintenant le nouveau tarif par carte de 4,10 $. Les trajets en 2026 affichent toujours 4,00 $.',
  },
  '#303': {
    en: 'Opening a route number that does not exist now says so, instead of “That route does not serve this stop.”',
    fr: 'Ouvrir un numéro de ligne qui n’existe pas l’indique maintenant, au lieu d’afficher « Ce circuit ne dessert pas cet arrêt ».',
  },
  '#313': {
    en: 'A very large request can no longer make the site run out of memory while reading a tool call or a bug report.',
    fr: 'Une requête très volumineuse ne peut plus épuiser la mémoire du site pendant la lecture d’un appel d’outil ou d’un signalement de bogue.',
  },
  '#316': {
    en: 'Live bus positions and route reliability can now answer in French.',
    fr: 'Les positions des autobus en direct et la fiabilité des lignes peuvent maintenant répondre en français.',
  },
  '#318': {
    en: 'Service alerts now answer in French when asked, not only the notices themselves.',
    fr: 'Les avis de service répondent maintenant en français sur demande, et pas seulement le texte des avis.',
  },
  '#323': {
    en: 'O-Train rows in departures no longer say “Not on the road”. Trains do not report a position, so a running train got that label too.',
    fr: 'Les rangées de l’O-Train dans les départs n’indiquent plus « Pas sur la route ». Les trains ne transmettent pas leur position, alors un train en service recevait aussi cette mention.',
  },
  '#320': {
    en: 'Sending a large upload to a page of the site no longer makes it use more memory.',
    fr: 'L’envoi d’un fichier volumineux à une page du site ne lui fait plus utiliser davantage de mémoire.',
  },
  '#300': {
    en: 'The reliability page now says the server checks the live feeds every 31 seconds, not 30.',
    fr: 'La page de fiabilité indique maintenant que le serveur consulte les flux en temps réel toutes les 31 secondes, et non 30.',
  },
  '#299': {
    en: 'When OC Transpo or STO publishes a timetable that starts the next day, today’s trips now stay in the planner until the day is over.',
    fr: 'Quand OC Transpo ou la STO publie un horaire qui commence le lendemain, les voyages du jour restent maintenant dans le planificateur jusqu’à la fin de la journée.',
  },
  '#296': {
    en: 'With the dark theme on, a trip now prints dark on white instead of white on black. The Departures page now prints its whole list, without the empty map.',
    fr: 'Avec le thème sombre, un trajet s’imprime maintenant en foncé sur blanc plutôt qu’en blanc sur noir. La page Départs imprime maintenant toute sa liste, sans la carte vide.',
  },
  '#293': {
    en: 'If STO reuses a trip number for another route, a live bus or cancellation no longer shows on the wrong trip.',
    fr: 'Si la STO réutilise un numéro de voyage pour un autre circuit, un autobus en direct ou une annulation ne s’affiche plus sur le mauvais voyage.',
  },
  '#292': {
    en: 'The eval page now shows a rerun on the 23 December 2026 timetable, with the new scores.',
    fr: 'La page d’évaluation présente maintenant une nouvelle exécution sur l’horaire du 23 décembre 2026, avec les nouveaux résultats.',
  },
  '#284': {
    en: 'A bus leaving in the next 45 minutes with no live prediction now reads “Scheduled” on the plan page, instead of showing no status.',
    fr: 'Un autobus qui part dans les 45 prochaines minutes sans prévision en temps réel affiche maintenant « À l’horaire » sur la page de planification, au lieu de n’afficher aucun état.',
  },
  '#286': {
    en: 'A bus no longer shows another route’s destination when OC Transpo reuses its trip number in a new timetable.',
    fr: 'Un autobus n’affiche plus la destination d’un autre circuit quand OC Transpo réutilise son numéro de voyage dans un nouvel horaire.',
  },
  '#283': {
    en: 'The record of how late buses run now gets new live predictions more regularly. Before, it could read the same ones twice and go a minute between updates.',
    fr: 'L’historique des retards reçoit maintenant de nouvelles prévisions en temps réel plus régulièrement. Auparavant, il pouvait lire les mêmes deux fois et passer une minute sans mise à jour.',
  },
  '#281': {
    en: 'A planned bus ride whose trip has just reached its start time, with no bus reporting yet, now reads “Due to start”, instead of “Live, on time”.',
    fr: 'Dans un trajet planifié, un voyage d’autobus dont l’heure de départ vient d’arriver, sans autobus signalé pour l’instant, affiche maintenant « Départ attendu », au lieu de « En temps réel, à l’heure ».',
  },
  '#280': {
    en: 'A bus trip that has just reached its start time, with no bus reporting yet, now reads “Due to start” in departures, instead of “Live, on time” and “Not on the road”.',
    fr: 'Un voyage d’autobus dont l’heure de départ vient d’arriver, sans autobus signalé pour l’instant, affiche maintenant « Départ attendu » dans les départs, au lieu de « En temps réel, à l’heure » et « Pas sur la route ».',
  },
  '#278': {
    en: 'A planned bus ride whose trip is not due to start yet now reads “Not started yet”, instead of “Live, on time”.',
    fr: 'Dans un trajet planifié, un voyage d’autobus qui n’est pas encore censé partir affiche maintenant « Pas encore parti », au lieu de « En temps réel, à l’heure ».',
  },
  '#276': {
    en: 'A bus trip that is not due to start yet now reads “Not started yet” in departures, instead of “Live, on time” and “Not on the road”.',
    fr: 'Un voyage d’autobus qui n’est pas encore censé partir affiche maintenant « Pas encore parti » dans les départs, au lieu de « En temps réel, à l’heure » et « Pas sur la route ».',
  },
  '#275': {
    en: 'On a bus route’s map, each version of the route now shows only its own buses, added extra trips can appear there, and bus details no longer get cut off on a phone.',
    fr: 'Sur la carte d’un circuit, chaque version du trajet ne montre maintenant que ses propres autobus, les voyages ajoutés peuvent y apparaître et les détails d’un autobus ne sont plus coupés sur un téléphone.',
  },
  '#272': {
    en: 'How late STO buses run is now recorded along the whole trip, not mostly near the end. STO history recorded before this change still leans toward the end of trips.',
    fr: 'Les retards des autobus de la STO sont maintenant enregistrés sur tout le trajet, et non surtout vers la fin. L’historique de la STO enregistré avant ce changement reste surtout composé des fins de trajet.',
  },
  '#273': {
    en: 'On a bus route’s map, an open bus stays at its last reported position if live positions stop coming in, instead of jumping back.',
    fr: 'Sur la carte d’un circuit, l’autobus que vous consultez reste à sa dernière position signalée si les positions en direct cessent d’arriver, au lieu de revenir en arrière.',
  },
  '#271': {
    en: 'A bus route’s page now shows its buses on the map, one direction at a time, on today’s date. Buses and “seen” times are also right on a device whose clock is wrong.',
    fr: 'La page d’un circuit d’autobus montre maintenant ses autobus sur la carte, une direction à la fois, pour la date d’aujourd’hui. La position des autobus et le temps écoulé sont aussi exacts sur un appareil dont l’horloge est déréglée.',
  },
  '#269': {
    en: 'When you set where you are going, the planner now scrolls down to the trip options for you.',
    fr: 'Quand vous choisissez votre trajet, le planificateur défile maintenant de lui-même jusqu’aux options.',
  },
  '#268': {
    en: 'The theme and language buttons are now together in the top-right corner, in the same spot on every page.',
    fr: 'Les boutons de thème et de langue sont maintenant réunis dans le coin supérieur droit, au même endroit sur chaque page.',
  },
  '#267': {
    en: 'Trip planner, departures, routes, reliability and AI tools are now one tap apart: in a bar along the bottom on a phone, and down the left side on a computer. Coming back to the planner keeps your trip.',
    fr: 'Le planificateur, les départs, les lignes, la fiabilité et les outils IA sont maintenant à un seul geste : dans une barre au bas de l’écran sur un téléphone, et sur le côté gauche sur un ordinateur. En revenant au planificateur, votre trajet est conservé.',
  },
  '#266': {
    en: 'The departures board now matches the minimalist black-and-white theme instead of the old navy colours, the OC Transpo/STO and Heatmap/Table toggles on the reliability page stay side by side on every screen size, and rounded corners and input backgrounds match across pages.',
    fr: 'Le tableau des départs reprend maintenant le thème minimaliste noir et blanc au lieu des anciennes couleurs bleu marine, les boutons OC Transpo/STO et Carte thermique/Tableau de la page de fiabilité restent côte à côte sur toutes les tailles d’écran, et les coins arrondis et fonds de champs sont harmonisés sur tout le site.',
  },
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
  '#249': {
    en: 'Buses on the map no longer twitch as they turn, slide forward instead of jumping when their estimate moves ahead, and should appear sooner after you zoom in.',
    fr: 'Les autobus sur la carte ne tressautent plus dans les virages, glissent au lieu de sauter quand leur position estimée avance et devraient apparaître plus vite après un zoom.',
  },
  '#252': {
    en: 'The page showing how often buses run late loads faster.',
    fr: 'La page sur la fréquence des retards d’autobus se charge plus vite.',
  },
  '#245': {
    en: 'The map now shows city buses once you zoom in, and moves them along their routes between position reports. Clicking a bus no longer makes it jump.',
    fr: 'La carte affiche maintenant les autobus de la ville une fois que vous zoomez, et les déplace le long de leur circuit entre deux signalements. Cliquer sur un autobus ne le fait plus sauter.',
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
  '#237': {
    en: 'A bus that waits on the road before its trip starts is no longer flagged as maybe stuck just because the trip has started. Stuck time now counts from the start time.',
    fr: 'Un bus qui attend sur la route avant le début de son voyage n’est plus signalé comme peut-être coincé dès que le voyage commence. La durée d’immobilité se compte maintenant à partir de l’heure de départ.',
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
  '#224': {
    en: 'The French trip planner heading now stays on one row beside the theme toggle and English link at the default desktop panel width, and the verification skill now includes a dark mode toggle check.',
    fr: 'Le titre français du planificateur reste maintenant sur une seule ligne à côté du bouton de thème et du lien English dans la largeur de panneau par défaut sur ordinateur, et la fiche de vérification inclut maintenant un contrôle du thème sombre.',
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
  '#193': {
    en: 'The trip planner now shows the estimated 2026 adult fare on transit options and a card/cash summary note below the itinerary, and marks elevator alerts with an Elevator badge.',
    fr: 'Le planificateur affiche maintenant le tarif adulte estimé 2026 sur les options de transport en commun ainsi qu’une note carte/comptant sous l’itinéraire, et signale les avis d’ascenseur avec une pastille Ascenseur.',
  },
  '#191': {
    en: 'The trip planner and commute_advice now let you bike to and from stops (within 3 km, adding 60 s to lock or unlock) or bike the whole trip (up to 8 km), while keeping transfers on foot. Bike legs draw as dashed teal lines on the map, time ruler, and itinerary.',
    fr: 'Le planificateur et commute_advice permettent maintenant d’aller aux arrêts à vélo (jusqu’à 3 km, avec 60 s pour verrouiller ou déverrouiller) ou de faire tout le trajet à vélo (jusqu’à 8 km), tout en gardant les correspondances à pied. Les trajets à vélo s’affichent en pointillés turquoise sur la carte, la frise et l’itinéraire.',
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
  '#160': {
    en: 'Reliability read errors are no longer cached while valid answers stay cached for 5 minutes, API rate limiting and MCP host validation are tighter, and trip planner, departures board, playground, map, and time-field edge cases are fixed.',
    fr: 'Les erreurs de lecture de la fiabilité ne sont plus mises en cache alors que les réponses valides restent en cache 5 minutes, la limite de requêtes API et la validation de l’hôte MCP sont resserrées, et plusieurs cas limites du planificateur, du tableau des départs, de l’atelier, de la carte et des champs d’heure sont corrigés.',
  },
  '#159': {
    en: 'Fixed STO live trips after midnight, stopped OC Transpo alerts and extras from attaching to STO routes, excluded unscheduled dates from cancellation rates, skipped cancelled stops from delay recording, and hardened traffic, alerts, and timetable refresh handling.',
    fr: 'Correction des trajets en direct de la STO après minuit, arrêt des alertes et trajets supplémentaires d’OC Transpo sur les circuits STO, exclusion des dates sans service des taux d’annulation, retrait des arrêts annulés de l’enregistrement des retards et renforcement du traitement du trafic, des alertes et des mises à jour d’horaire.',
  },
  '#157': {
    en: 'Reliability grid and stop-search queries are much faster, and the web planner and guide pages share panel-resize and layout code.',
    fr: 'Les requêtes de grille de fiabilité et de recherche d’arrêts sont beaucoup plus rapides, et le planificateur web ainsi que les pages de guide partagent le code de redimensionnement et de mise en page.',
  },
  '#148': {
    en: 'Holiday service dates such as December 25 and January 1 are now recorded under the day type the timetable actually runs instead of skewing weekday reliability cells.',
    fr: 'Les jours fériés comme le 25 décembre et le 1er janvier sont maintenant enregistrés selon le type de journée réellement desservi à l’horaire plutôt que de fausser les données de semaine.',
  },
  '#147': {
    en: 'The /api/reliability and /api/reliability/grid endpoints now cache answers in memory for 5 minutes with matching Cache-Control headers and slow-query logging.',
    fr: 'Les routes /api/reliability et /api/reliability/grid mettent maintenant les réponses en cache en mémoire pendant 5 minutes avec des en-têtes Cache-Control adaptés et la journalisation des requêtes lentes.',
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
  '#137': {
    en: 'The trip search form now reappears if you hide it on a phone with More map and widen the window to desktop size, and builds now check for unused code and tool-doc drift.',
    fr: 'Le formulaire de recherche réapparaît maintenant si vous le masquez sur mobile avec Plus de carte puis agrandissez la fenêtre, et la compilation vérifie désormais le code inutilisé et la liste des outils.',
  },
  '#127': {
    en: 'find_route can now filter by mode and match "O-Train", and next_departures supports up to 50 departures with a next_at cursor for paging.',
    fr: 'find_route peut maintenant filtrer par mode et trouver « O-Train », et next_departures accepte jusqu’à 50 départs avec un curseur next_at pour paginer.',
  },
  '#124': {
    en: 'The /eval page now shows results from multiple AI models side by side, adding three runs of gpt-5.6-luna alongside Claude Sonnet 5.5.',
    fr: 'La page /eval affiche maintenant les résultats de plusieurs modèles d’IA côte à côte, avec trois essais de gpt-5.6-luna en plus de Claude Sonnet 5.5.',
  },
  '#125': {
    en: 'The route picker on the reliability page now gives its arrow more room from the right border.',
    fr: 'Le sélecteur de circuit sur la page de fiabilité laisse maintenant plus d’espace entre sa flèche et le bord droit.',
  },
  '#122': {
    en: 'The site now has a Reliability page showing how often each OC Transpo bus route has run on time by day and hour, with a stop filter and a table view.',
    fr: 'Le site a maintenant une page Fiabilité montrant à quelle fréquence chaque circuit d’autobus d’OC Transpo a été à l’heure par jour et par heure, avec un filtre par arrêt et une vue en tableau.',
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
  '#95': {
    en: 'When asked for French, next_departures now writes its reply text in French too, not only the board and the note.',
    fr: 'Quand on demande le français, next_departures écrit maintenant aussi le texte de sa réponse en français, et pas seulement le tableau et la note.',
  },
  '#96': {
    en: 'The changelog now lists plain sentences. Open one to see the commit message and pull request.',
    fr: 'Le journal des modifications liste maintenant des phrases simples. Ouvrez-en une pour voir le message de commit et la demande de tirage.',
  },
  '#91': {
    en: 'The server now records how late buses run, and a new reliability tool reports how often a route is on time at a stop. It says there is not enough data until enough has been recorded.',
    fr: 'Le serveur enregistre maintenant le retard des autobus, et un nouvel outil de fiabilité indique à quelle fréquence un circuit est à l’heure à un arrêt. Il dit qu’il n’y a pas assez de données tant qu’il n’en a pas assez enregistré.',
  },
  '#85': {
    en: 'Claude and other AI tools can show the departures board in French, and next_departures notes and errors can be French too.',
    fr: 'Claude et les autres outils d’IA peuvent afficher le tableau des départs en français, et les notes et erreurs de next_departures peuvent aussi être en français.',
  },
  '#83': {
    en: 'The playground and the MCP guide now include service_status, so you can try live route alerts from the site.',
    fr: 'L’atelier et le guide MCP comprennent maintenant service_status, pour essayer les alertes de ligne en direct depuis le site.',
  },
  '#76': {
    en: 'commute_advice can return a shorter brief reply, and a script can measure how large tool replies are.',
    fr: 'commute_advice peut renvoyer une réponse courte, et un script peut mesurer la taille des réponses des outils.',
  },
  '#75': {
    en: 'You can ask which OC Transpo routes have detours or disruptions, including whether Line 1 is running normally.',
    fr: 'Vous pouvez demander quelles lignes d’OC Transpo ont des détours ou des perturbations, y compris si la Ligne 1 circule normalement.',
  },
  '#72': {
    en: 'The departures board on the French site now appears in French.',
    fr: 'Le tableau des départs du site français s’affiche maintenant en français.',
  },
  '#70': {
    en: 'A bus with a known heading now shows an arrow pointing the way it is going.',
    fr: 'Un bus dont on connaît le cap affiche maintenant une flèche dans le sens de la marche.',
  },
  '#59': {
    en: 'The site now has a changelog page that lists every commit.',
    fr: 'Le site a maintenant une page de journal qui liste chaque commit.',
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
  '#45': {
    en: 'The departures board refreshes, and the server is listed for people who want to run it.',
    fr: 'Le tableau des départs se rafraîchit, et le serveur est listé pour les personnes qui veulent l’exécuter.',
  },
  '#43': {
    en: 'The setup guide now shows the published npx server.',
    fr: 'Le guide d’installation montre maintenant le serveur npx publié.',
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
  ea3387d759a8edd5a04039fbcbd8b7c64002f5db: {
    en: 'You can drag the trip panel, and the phone map has more room.',
    fr: 'Vous pouvez faire glisser le panneau de trajet, et la carte sur téléphone a plus de place.',
  },
  '2e3cd6a55d1287888bc34901d8910bc901555129': {
    en: 'find_place now returns a place it already has, instead of missing it.',
    fr: 'find_place renvoie maintenant un lieu qu’il a déjà, au lieu de le manquer.',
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
  a549f7c4203c361c7f68c0b8cb032bcacd6e1684: {
    en: 'You can find a stop when the query spells the letters the stop name prints.',
    fr: 'Vous pouvez trouver un arrêt quand la recherche écrit les lettres imprimées dans le nom de l’arrêt.',
  },
  '#19': {
    en: 'The site now says it is not affiliated with OC Transpo, the STO, or the City.',
    fr: 'Le site indique maintenant qu’il n’est pas affilié à OC Transpo, à la STO ni à la Ville.',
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
  '#8': {
    en: 'The site now has a bilingual guide for connecting Claude and other AI tools.',
    fr: 'Le site a maintenant un guide bilingue pour connecter Claude et d’autres outils d’IA.',
  },
  '#9': {
    en: 'The map now paints a bird’s-eye OC Transpo bus.',
    fr: 'La carte dessine maintenant un bus d’OC Transpo vu d’en haut.',
  },
  '28876dd53ac225d5bf59d886232ff29ebdc0ea1c': {
    en: 'On phones, the trip stays clear of the map controls, and the checklist was corrected.',
    fr: 'Sur téléphone, le trajet reste à l’écart des commandes de la carte, et la liste de contrôle a été corrigée.',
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
  bfbf77ebf48329a4f95b1e5c2a6bb6b6e08d13d5: {
    en: 'Walks now follow real streets from OpenStreetMap.',
    fr: 'Les marches suivent maintenant les vraies rues d’OpenStreetMap.',
  },
  '274fd8eaffb7c11d549e6ce90bc1a8acda0587f1': {
    en: 'The trip planner and its share links now accept street addresses.',
    fr: 'Le planificateur de trajets et ses liens de partage acceptent maintenant les adresses.',
  },
  '20b10d11d651796aeccbaab7f14ae990c10a4d74': {
    en: 'find_place can look up Ottawa and Gatineau addresses.',
    fr: 'find_place peut trouver des adresses à Ottawa et à Gatineau.',
  },
  fb6a802181ad29290f5ad03d1c270d8f1c493b0b: {
    en: 'Road work now says when it happens only at certain hours.',
    fr: 'Les travaux routiers indiquent maintenant quand ils n’ont lieu qu’à certaines heures.',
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
  aea6578f32fc12a82b68978459bc3233b1a5ad27: {
    en: 'commute_advice can plan a trip and name the road events on the streets its buses use.',
    fr: 'commute_advice peut planifier un trajet et nommer les événements routiers sur les rues empruntées par ses bus.',
  },
  '056421a187d317b0ae446b6daf7dcd7d1dcc9df3': {
    en: 'A trip planner now uses the scheduled timetable.',
    fr: 'Un planificateur de trajets utilise maintenant l’horaire prévu.',
  },
  '5a5a4023fdae0033e320e990105b8f7e57af1be1': {
    en: 'A road event now says whether it is inside its scheduled window.',
    fr: 'Un événement routier indique maintenant s’il est dans sa plage horaire prévue.',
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
};

export function noteFor({ pullRequest, hash }: Commit): ChangelogNote | null {
  return CHANGELOG_NOTES[`#${pullRequest}`] ?? CHANGELOG_NOTES[hash] ?? null;
}
