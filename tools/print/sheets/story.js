// The Kursaal's paper world: every name, date and programme printed on the sheets, in one
// place, so the posters, the programme, the cue sheet, the score and the newspaper tell the same
// story. All of it is invented for this game (no real performers, composers or places); the
// language is our made-up town's French-flavoured one.
//
// The story (docs/kursaal.md): built 1912, refitted 1958, the warm spring broke into the
// cellars during the second half of the concert on Friday 23 March 1979, at 21:47. The water
// never went down. The building was closed "temporarily".

export const TOWN = 'Aiguecreuse-les-Bains';      // "hollow water": the spa town of the springs
export const TOWN_SHORT = 'Aiguecreuse';
export const HALL = 'Kursaal d’Aiguecreuse';
export const ORCH = 'Orchestre du Kursaal';

export const PEOPLE = {
  conductor: 'Anselme Darrigaud',
  cellist: 'Irène Vasseraud',
  leader: 'Lucien Morvaine',            // first violin, the orchestra's leader
  stageManager: 'Gaston Ferrat',        // signs the cue sheet "G. F."
  director: 'Hortense Balaguier',       // the Kursaal's director in 1979
  founder: 'Hippolyte Cazenave-Roul',   // built the Kursaal in 1912 (the portrait)
  caretaker: 'Marcel Tisserand',
  organist: 'Blandine Aurouze',
};

// Composers (all invented), with the years on the programme.
export const COMPOSERS = {
  taulade: { name: 'Félicien Taulade', years: '1868–1931' },
  valombre: { name: 'Ernestine Valombre', years: '1891–1962' },
  brisemoure: { name: 'Achille Brisemoure', years: '1903–1977' },
  sarrebrune: { name: 'Odilon Sarrebrune', years: '1874–1940' },
  marchetaine: { name: 'Rosalie Marchetaine', years: 'née 1938' },
  lunel: { name: 'Gaspard Lunel', years: '1882–1955' },
};

// The last night: Friday 23 March 1979, 20 h 30.
export const LAST_NIGHT = {
  title: 'Concert de Printemps',
  date: 'Vendredi 23 mars 1979', short: '23.III.1979', time: '20 h 30',
  works: [
    { by: 'taulade', title: '« Les Eaux du Matin »', form: 'ouverture', note: 'composée pour l’inauguration du Kursaal, 1912', mvts: [] },
    { by: 'valombre', title: 'Concerto pour violoncelle et orchestre en ré mineur', form: '', note: 'soliste : ' + PEOPLE.cellist,
      mvts: ['I. Lento – Allegro moderato', 'II. Barcarolle', 'III. Finale : Vivo'] },
    { interval: true },
    { by: 'brisemoure', title: 'Symphonie n° 3 « La Source »', form: '', note: 'créée au Kursaal le 9 juillet 1961',
      mvts: ['I. Souterrain – Lent', 'II. Résurgence – Allegro', 'III. Les Bassins – Adagio', 'IV. Crue – Presto'] },
  ],
  stoppedAt: { movement: 'III. Les Bassins', bar: 147, time: '21 h 47' },
};

// The 1978/79 season (every event invented). The last one never took place.
export const SEASON = [
  { date: 'Sam. 7 oct. 1978', what: 'Ouverture de la saison', who: ORCH + ', dir. ' + PEOPLE.conductor },
  { date: 'Sam. 28 oct. 1978', what: 'Le Quatuor Ondine', who: 'Lunel, Sarrebrune, Marchetaine' },
  { date: 'Sam. 18 nov. 1978', what: 'Nuit du Jazz', who: 'Les Pluviers – quintette' },
  { date: 'Sam. 2 déc. 1978', what: 'Trio Corvelle', who: 'piano, violon, violoncelle' },
  { date: '24 – 31 déc. 1978', what: 'Valses de Noël', who: ORCH },
  { date: '13 – 14 janv. 1979', what: 'La Baigneuse de Minuit', who: 'opérette en trois actes' },
  { date: 'Sam. 10 fév. 1979', what: 'Récital ' + PEOPLE.cellist, who: 'violoncelle' },
  { date: 'Sam. 24 fév. 1979', what: 'Bal des Sources', who: 'grand bal costumé' },
  { date: 'Ven. 23 mars 1979', what: 'Concert de Printemps', who: ORCH + ', ' + PEOPLE.cellist },
  { date: 'Sam. 21 avr. 1979', what: 'Requiem pour les Thermes', who: 'S. Marchetaine – création' },
  { date: 'Sam. 19 mai 1979', what: 'Clôture de la saison', who: 'Grand concert d’orgue – ' + PEOPLE.organist },
];

// Members of the orchestra (for the programme's list and the call-board rota).
export const PLAYERS = {
  'Violons I': ['L. Morvaine', 'A. Peyrelade', 'S. Combarieu', 'J.-P. Allemoz', 'M. Tavernier-Six', 'C. Brugal', 'R. Ozenne', 'D. Fayolle'],
  'Violons II': ['H. Castagnet', 'N. Lafforgue', 'P. Vidalenc', 'E. Saint-Aulaire', 'G. Mirepoix', 'T. Dalbis'],
  'Altos': ['F. Bouscatel', 'Y. Malafosse', 'O. Rieutort', 'B. Cazaubon'],
  'Violoncelles': ['V. Lestrade', 'J. Montaudon', 'A. Chabrolle', 'I. Sarrazy'],
  'Contrebasses': ['M. Ferrand-Lacoste', 'K. Andrieu'],
  'Flûtes': ['C. Lagarrigue', 'S. Dumoulin-Vey'],
  'Hautbois': ['P. Escande', 'L. Rouquayrol'],
  'Clarinettes': ['A. Pujolas', 'G. Fenouillet'],
  'Bassons': ['R. Gaubert-Mas', 'E. Lacombe'],
  'Cors': ['T. Barraud', 'J. Sarniguet', 'M. Lavergnolle'],
  'Trompettes': ['D. Malbec', 'F. Cassagnes'],
  'Trombones': ['P. Arnaudet', 'H. Gisclard'],
  'Timbales': ['C. Puyrenier'],
  'Harpe': ['A. Montesquiou-Bel'],
};

// Advertisers in the programme and on the calendar (local businesses of the invented town).
export const SHOPS = [
  { name: 'Hôtel des Thermes', line: 'Cent chambres – Ascenseur – Vue sur le parc', tel: 'Tél. 12-40' },
  { name: 'Pharmacie des Sources', line: 'Pastilles à l’eau d’Aiguecreuse', tel: 'Tél. 3-17' },
  { name: 'Pâtisserie Lamourette', line: 'Ses bains-de-mousse, spécialité de la maison', tel: 'Tél. 8-02' },
  { name: 'Garage du Parc', line: 'Toutes marques – Station-service', tel: 'Tél. 21-66' },
  { name: 'Pianos Bressolier', line: 'Vente – Location – Accord', tel: 'Tél. 5-93' },
  { name: 'Eaux d’Aiguecreuse', line: 'L’eau chaude qui vient de loin', tel: '' },
];

// French-flavoured filler for long columns (newspaper body text, notes). Built from real-looking
// sentences of this story, recombined so a column never repeats exactly.
export const SENTENCES = [
  'Vers vingt et une heures quarante, pendant le troisième mouvement de la symphonie, un grondement sourd s’est fait entendre sous la salle.',
  'Les musiciens ont continué de jouer quelques mesures avant que le chef ne baisse sa baguette.',
  'L’eau est apparue d’abord dans la fosse d’orchestre, puis sous les premiers rangs du parterre.',
  'Le personnel du Kursaal a ouvert toutes les portes et guidé le public vers le foyer avec un calme remarquable.',
  'On ne déplore aucun blessé, mais les instruments sont restés sur la scène.',
  'Selon les services techniques de la ville, la source chaude a trouvé un nouveau chemin sous les caves.',
  'Les pompes de la caserne ont travaillé toute la nuit sans parvenir à faire baisser le niveau.',
  'Au petit matin, l’eau tiède recouvrait les fauteuils du parterre jusqu’au huitième rang.',
  'La direction a annoncé la fermeture provisoire de l’établissement et l’annulation des concerts d’avril et de mai.',
  'Les spectateurs pourront se faire rembourser leurs billets au bureau de location de la mairie.',
  'Construit en 1912 et rénové en 1958, le Kursaal est le cœur de la saison thermale depuis plus de soixante ans.',
  'Les géologues rappellent que les sources d’Aiguecreuse ont déjà changé de cours en 1887.',
  'Un expert est attendu de la préfecture dès lundi pour évaluer l’état des fondations.',
  'Le maire a tenu à remercier les pompiers, les ouvreuses et les musiciens pour leur sang-froid.',
  'Plusieurs commerçants de la place craignent pour la saison qui devait commencer à Pâques.',
  'La température de l’eau, mesurée à trois heures du matin, était de trente et un degrés.',
  'Des curieux se sont rassemblés toute la matinée devant les grilles du parc.',
  'Le concert sera rejoué intégralement dès la réouverture, a promis la directrice.',
];
export function filler(R, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(SENTENCES[Math.floor(R() * SENTENCES.length)]);
  return out.join(' ');
}
