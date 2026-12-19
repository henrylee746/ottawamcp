import type { Language } from './language.ts';
import type { Category } from './eval-report.ts';

export type EvalCopy = {
  title: string;
  description: string;
  navLabel: string;
  backToGuide: string;
  otherLanguage: string;
  overview: (questions: number, models: number) => string;
  intro: (model: string, questions: number, withoutRuns: number, withRuns: number) => string;
  compareHeading: string;
  compareIntro: string;
  model: string;
  runs: string;
  without: string;
  withServer: string;
  rightInRuns: (rights: number[], questions: number) => string;
  accuracyHeading: string;
  accuracyIntro: string;
  category: Record<Category, string>;
  questionCount: (count: number) => string;
  barLabel: (arm: string, category: string, percent: string) => string;
  strengthHeading: string;
  strengthIntro: string;
  allRight: string;
  someRight: string;
  noneRight: string;
  cellLabel: (arm: string, id: string, rightRuns: number, runs: number) => string;
  costHeading: string;
  costIntro: string;
  metric: string;
  toolCalls: string;
  seconds: string;
  inputTokens: string;
  outputTokens: string;
  missesHeading: string;
  missesIntro: string;
  expected: string;
  answered: string;
  noAnswer: string;
  tableSummary: string;
  tableId: string;
  tableQuestion: string;
  tableExpected: string;
  runsRight: (right: number, runs: number) => string;
  limitsHeading: string;
  limits: (serviceDate: string, ranAt: string) => string[];
  noResults: string;
};

export const EVAL_COPY: Record<Language, EvalCopy> = {
  en: {
    title: 'Does the server make AI models better at Ottawa transit?',
    description: 'The same 30 Ottawa transit and parking questions put to AI models with and without the ottawamcp server, scored against answers computed from the timetable.',
    navLabel: 'Page navigation',
    backToGuide: 'Connect Claude or other AI tools',
    otherLanguage: 'Français',
    overview: (questions, models) =>
      `We put ${questions} questions about Ottawa stops, routes, timetables and Park & Ride lots to ${models === 1 ? 'an AI model' : `${models} AI models`}, with and without the ottawamcp server's tools. Every question has one right answer, computed from OC Transpo's timetable or the City of Ottawa's Park & Ride list.`,
    intro: (model, questions, withoutRuns, withRuns) => {
      const times = (count: number) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`);
      return `${model} answered the ${questions} questions ${times(withoutRuns)} from what it knows and ${times(withRuns)} with the server's tools.`;
    },
    compareHeading: 'Models side by side',
    compareIntro: 'Accuracy is the share of questions answered right, averaged over the runs. Tool calls and seconds are averages per question with the server.',
    model: 'Model',
    runs: 'Runs (without / with)',
    without: 'Without the server',
    withServer: 'With the server',
    rightInRuns: (rights, questions) => {
      if (new Set(rights).size === 1) return `${rights[0]} of ${questions} right in each run`;
      const head = rights.slice(0, -1).join(', ');
      return `${head} and ${rights.at(-1)} of ${questions} right`;
    },
    accuracyHeading: 'Accuracy by kind of question',
    accuracyIntro: 'Each bar is the share of that kind of question answered right, averaged over the runs.',
    category: {
      'stop-code': 'Stop code from a name',
      'stop-name': 'Stop name from a code',
      routes: 'Routes at a stop',
      route: 'Route facts',
      timetable: 'Timetable times and counts',
      'park-and-ride': 'Park & Ride lots',
    },
    questionCount: (count) => (count === 1 ? '1 question' : `${count} questions`),
    barLabel: (arm, category, percent) => `${arm}, ${category}: ${percent} right`,
    strengthHeading: 'Question by question',
    strengthIntro: 'One square per question. The darker the square, the more of the runs got it right.',
    allRight: 'Right in every run',
    someRight: 'Right in some runs',
    noneRight: 'Never right',
    cellLabel: (arm, id, rightRuns, runs) => `${arm}, ${id}: right in ${rightRuns} of ${runs} runs`,
    costHeading: 'What it costs',
    costIntro: 'Averages per question. The server’s tools make the model read the data it needs, so each question uses far more input than an answer from memory.',
    metric: 'Per question',
    toolCalls: 'Tool calls',
    seconds: 'Seconds',
    inputTokens: 'Input tokens',
    outputTokens: 'Output tokens',
    missesHeading: 'Questions it still gets wrong',
    missesIntro: 'These are the questions that the runs with the server did not always get right.',
    expected: 'Right answer',
    answered: 'The model answered',
    noAnswer: 'no answer',
    tableSummary: 'Show all questions as a table',
    tableId: 'No.',
    tableQuestion: 'Question',
    tableExpected: 'Right answer',
    runsRight: (right, runs) => `${right} of ${runs}`,
    limitsHeading: 'What this does not show',
    limits: (serviceDate, ranAt) => [
      'The questions are lookups that the server was built to answer. The score on them is a ceiling, not a score for real trip questions.',
      'Each model answered the questions only a few times with and without the server. A gap of one or two questions is noise.',
      `Timetable answers are for ${serviceDate}. The Park & Ride sizes were read from the City's list when the set was written.`,
      `Trip planning, live bus positions and road events have no fixed answer, so none are included. The last run finished ${ranAt}.`,
    ],
    noResults: 'No results yet. Run the questions with and without the server to fill this page.',
  },
  fr: {
    title: 'Le serveur aide-t-il les modèles d’IA à mieux répondre sur le transport à Ottawa?',
    description: 'Les mêmes 30 questions sur le transport en commun et le stationnement à Ottawa, posées à des modèles d’IA avec et sans le serveur ottawamcp, et notées d’après des réponses tirées de l’horaire.',
    navLabel: 'Navigation de la page',
    backToGuide: 'Connecter Claude ou d’autres outils d’IA',
    otherLanguage: 'English',
    overview: (questions, models) =>
      `Nous avons posé ${questions} questions sur les arrêts, les routes, les horaires et les parcs-o-bus d’Ottawa à ${models === 1 ? 'un modèle d’IA' : `${models} modèles d’IA`}, avec et sans les outils du serveur ottawamcp. Chaque question a une seule bonne réponse, tirée de l’horaire d’OC Transpo ou de la liste des parcs-o-bus de la Ville d’Ottawa.`,
    intro: (model, questions, withoutRuns, withRuns) => {
      const times = (count: number) => (count === 1 ? 'une fois' : `${count} fois`);
      return `${model} a répondu aux ${questions} questions ${times(withoutRuns)} de mémoire et ${times(withRuns)} avec les outils du serveur.`;
    },
    compareHeading: 'Les modèles côte à côte',
    compareIntro: 'L’exactitude est la part des questions qui ont reçu une bonne réponse, en moyenne sur les essais. Les appels d’outils et les secondes sont des moyennes par question avec le serveur.',
    model: 'Modèle',
    runs: 'Essais (sans / avec)',
    without: 'Sans le serveur',
    withServer: 'Avec le serveur',
    rightInRuns: (rights, questions) => {
      if (new Set(rights).size === 1) return `${rights[0]} bonnes réponses sur ${questions} à chaque essai`;
      const head = rights.slice(0, -1).join(', ');
      return `${head} et ${rights.at(-1)} bonnes réponses sur ${questions}`;
    },
    accuracyHeading: 'Exactitude selon le type de question',
    accuracyIntro: 'Chaque barre est la part des questions de ce type qui ont reçu une bonne réponse, en moyenne sur les essais.',
    category: {
      'stop-code': 'Code d’arrêt à partir d’un nom',
      'stop-name': 'Nom d’arrêt à partir d’un code',
      routes: 'Routes à un arrêt',
      route: 'Faits sur une route',
      timetable: 'Heures et nombres de départs',
      'park-and-ride': 'Parcs-o-bus',
    },
    questionCount: (count) => (count === 1 ? '1 question' : `${count} questions`),
    barLabel: (arm, category, percent) => `${arm}, ${category} : ${percent} de bonnes réponses`,
    strengthHeading: 'Question par question',
    strengthIntro: 'Un carré par question. Plus il est foncé, plus d’essais ont donné la bonne réponse.',
    allRight: 'Juste à chaque essai',
    someRight: 'Juste à certains essais',
    noneRight: 'Jamais juste',
    cellLabel: (arm, id, rightRuns, runs) => `${arm}, ${id} : juste à ${rightRuns} essais sur ${runs}`,
    costHeading: 'Ce que ça coûte',
    costIntro: 'Moyennes par question. Les outils du serveur font lire au modèle les données dont il a besoin, si bien que chaque question utilise beaucoup plus d’entrée qu’une réponse de mémoire.',
    metric: 'Par question',
    toolCalls: 'Appels d’outils',
    seconds: 'Secondes',
    inputTokens: 'Jetons d’entrée',
    outputTokens: 'Jetons de sortie',
    missesHeading: 'Les questions qui restent fausses',
    missesIntro: 'Ce sont les questions que les essais avec le serveur n’ont pas toujours réussies.',
    expected: 'Bonne réponse',
    answered: 'Réponse du modèle',
    noAnswer: 'aucune réponse',
    tableSummary: 'Afficher toutes les questions dans un tableau',
    tableId: 'No',
    tableQuestion: 'Question',
    tableExpected: 'Bonne réponse',
    runsRight: (right, runs) => `${right} sur ${runs}`,
    limitsHeading: 'Ce que ceci ne montre pas',
    limits: (serviceDate, ranAt) => [
      'Les questions sont des recherches que le serveur est fait pour résoudre. Le score est un plafond, pas une note pour de vraies questions de trajet.',
      'Chaque modèle n’a répondu aux questions que quelques fois avec et sans le serveur. Un écart d’une ou deux questions est du bruit.',
      `Les réponses d’horaire valent pour le ${serviceDate}. La taille des parcs-o-bus vient de la liste de la Ville au moment où l’ensemble a été écrit.`,
      `La planification de trajet, les positions des autobus en direct et les événements routiers n’ont pas de réponse fixe et ne sont donc pas inclus. Le dernier essai s’est terminé le ${ranAt}.`,
    ],
    noResults: 'Aucun résultat pour l’instant. Lancez les questions avec et sans le serveur pour remplir cette page.',
  },
};
