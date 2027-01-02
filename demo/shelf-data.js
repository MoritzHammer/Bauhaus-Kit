// Beispiele für das Regal: Bücher mit Seiten, Filme mit Minuten.
const list = (rows) => rows.map(([title, by, size, rating], i) => ({ id: String(i), title, by, size, rating }));
const books = list([
  ['Der Prozess', 'Franz Kafka', 288, 9],
  ['Momo', 'Michael Ende', 304, 10],
  ['Die Verwandlung', 'Franz Kafka', 96, 8],
  ['Stolz und Vorurteil', 'Jane Austen', 448, 8],
  ['Der Steppenwolf', 'Hermann Hesse', 288, 7],
  ['Krieg und Frieden', 'Lew Tolstoi', 1536, 9],
  ['Effi Briest', 'Theodor Fontane', 352, 6],
  ['Frankenstein', 'Mary Shelley', 280, 8],
  ['Dracula', 'Bram Stoker', 544, 7],
  ['Moby-Dick', 'Herman Melville', 912, 5],
  ['Emma', 'Jane Austen', 560, 7],
  ['Siddhartha', 'Hermann Hesse', 128, 10],
  ['Der Zauberberg', 'Thomas Mann', 1008, 8],
  ['Buddenbrooks', 'Thomas Mann', 768, 9],
  ['Der kleine Prinz', 'Antoine de Saint-Exupéry', 96, 10],
  ['Schachnovelle', 'Stefan Zweig', 112, 9],
  ['Im Westen nichts Neues', 'Erich Maria Remarque', 224, 9],
  ['1984', 'George Orwell', 384, 8],
  ['Farm der Tiere', 'George Orwell', 132, 7],
  ['Schöne neue Welt', 'Aldous Huxley', 368, 6],
  ['Der Fremde', 'Albert Camus', 160, 8],
  ['Die Pest', 'Albert Camus', 350, null],
  ['Die unendliche Geschichte', 'Michael Ende', 480, 10],
  ['Der Richter und sein Henker', 'Friedrich Dürrenmatt', 192, 7],
  ['Homo faber', 'Max Frisch', 208, 6],
  ['Das Parfum', 'Patrick Süskind', 336, 8],
  ['Die Entdeckung der Langsamkeit', 'Sten Nadolny', 384, 5],
  ['Nachtzug nach Lissabon', 'Pascal Mercier', 496, 4],
  ['Tintenherz', 'Cornelia Funke', 576, 8],
  ['Krabat', 'Otfried Preußler', 256, 9],
  ['Die Wand', 'Marlen Haushofer', 288, 10],
  ['Malina', 'Ingeborg Bachmann', 368, 7],
]);
export const BOOKS = { owner: 'Erika Beispiel', title: 'Gelesen', mark: '2026', unit: 'Seiten', nouns: ['Buch', 'Bücher'], order: 'Lesedatum', review: { months: [1900, 2400, 1250, 3100, 2200, 1750, 4200, 3900, 2100, 1600, 2800, 3300], favorite: '1' }, tips: true, items: [...books, ...books.map((b) => ({ ...b, id: `${b.id}b`, title: `${b.title} II` }))].map((b, i) => ({ ...b, month: 1 + Math.floor((i * 12) / 64) })) };
export const FILMS = { owner: 'Erika Beispiel', title: 'Lieblingsfilme', look: 'dvd', unit: 'Minuten', nouns: ['Film', 'Filme'], order: 'Datum gesehen', items: list([
  ['Metropolis', 'Fritz Lang', 153, 9],
  ['Der blaue Engel', 'Josef von Sternberg', 108, 7],
  ['M', 'Fritz Lang', 117, 10],
  ['Nosferatu', 'F. W. Murnau', 94, 8],
  ['Das Cabinet des Dr. Caligari', 'Robert Wiene', 77, 9],
  ['Playtime', 'Jacques Tati', 124, 10],
  ['Mein Onkel', 'Jacques Tati', 117, 8],
  ['2001: Odyssee im Weltraum', 'Stanley Kubrick', 149, 9],
  ['Blade Runner', 'Ridley Scott', 117, 8],
  ['Der Himmel über Berlin', 'Wim Wenders', 128, 7],
  ['Lola rennt', 'Tom Tykwer', 81, 8],
  ['Das Boot', 'Wolfgang Petersen', 149, 6],
  ['Good Bye, Lenin!', 'Wolfgang Becker', 121, null],
  ['Paris, Texas', 'Wim Wenders', 147, 9],
  ['Babylon Berlin S1', 'Tom Tykwer', 360, 10],
  ['Dekalog', 'Krzysztof Kieślowski', 572, 9],
]).map((f) => ({ ...f, href: '#/werk', ...(['Babylon Berlin S1', 'Dekalog'].includes(f.title) && { imprint: 'Serie' }) })) };
// Öffentliche Seiten für den Vergleich und das gemischte Regal.
export const YEAR_FILMS = { ...FILMS, title: 'Gesehen', mark: '2026', order: 'Datum gesehen', review: { favorite: '2' }, items: FILMS.items.map(({ href, ...f }, i) => ({ ...f, month: 1 + Math.floor((i * 12) / 16) })) };
export const FRIEND = { ...BOOKS, owner: 'Uli', tips: false, items: [...BOOKS.items.slice(0, 9).map((b, i) => ({ ...b, rating: i % 3 ? b.rating : 3 })), { id: 'x', title: 'Herkunft', by: 'Saša Stanišić', size: 368, rating: 9, month: 3 }, { id: 'y', title: 'Tschick', by: 'Wolfgang Herrndorf', size: 254, rating: 8, month: 8 }] };
export const WISHES = { ...BOOKS, title: 'Wunschliste', mark: '', order: 'Autor', review: null, tips: false, gifts: true, items: BOOKS.items.slice(3, 15).map(({ month, rating, ...b }) => b) };
