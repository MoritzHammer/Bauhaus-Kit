# DESIGN.md: Warum es so aussieht, und wie Seiten aufgebaut sind

Werte, Verbote und alles Messbare stehen in `RULES.md` und `web/css/tokens.css`. Hier steht nur, was dort keinen Platz hat: die Haltung dahinter und Muster für ganze Seiten. Aufbau und Sicherheit stehen in `ARCHITEKTUR.md`.

## Haltung

Gedruckt, geordnet, warm. Eher Museumskatalog oder Fahrplan als App-Store-App. Die Inhalte (Cover, Plakate, Zahlen) sind der Mittelpunkt, die Oberfläche tritt zurück.

| Regler | Stufe | Heißt |
| --- | --- | --- |
| Energie | 2 von 3 | Schmale Titel in Großbuchstaben und harte Haarlinien auf ruhigem Papier. Farbe ist Akzent, nicht Fläche. |
| Rhythmus | 2 von 3 | Dichte Raster, Regale und ruhige Listen wechseln sich ab. Jede Ansicht hat einen Bruch, nicht viele. |
| Bewegung | 1 von 3 | Jede Bewegung bestätigt eine Bedienung. Nichts bewegt sich von selbst. |

Bei Zielkonflikten gewinnt, was weiter oben steht:

1. Handy zuerst, dann Tablet, dann Desktop. Das Tablet ist kein großes Handy: Ab 641 px stehen Liste und Inhalt nebeneinander.
2. Ein Bildschirm, eine Aufgabe.
3. Inhalt vor Eingabe.
4. Bedienbar ohne Raten.
5. Ein Name pro Ding, überall derselbe.
6. Ruhe vor Fülle: Abstand oder Haarlinie statt noch einer Karte.
7. Farbe hat Bedeutung.
8. Darstellung bleibt auf dem Gerät, Inhalte liegen am Server.
9. Rückgängig statt Rückfrage.

## Schrift

| Schrift | Wofür | Nie für |
| --- | --- | --- |
| Big Shoulders Display | Seitentitel, Abschnitte, Dialogtitel, Name der App, große Zahlen | Fließtext, Knöpfe, Etiketten |
| Instrument Serif | Titel von Werken, Zitate, Lesetext | Bedienelemente |
| Instrument Sans | alles andere | große Überschriften |

Ein Abschnitt direkt auf dem Papier trägt `.shelf-title`. In einem Panel steht der ruhige `.panel-title`. Mehr als vier laute Titel auf einer Seite sind ein Zeichen, dass sie Unterseiten braucht.

## Reihenfolge auf jeder Seite

Stufen dürfen fehlen, die Reihenfolge bleibt.

1. Zurück-Link mit dem Namen des Ziels, nur auf Unterseiten
2. Seitenkopf: kurze Angabe, Titel, höchstens ein gefüllter und zwei umrandete Knöpfe. Selteneres wie Export steht am Seitenende.
3. Hinweis, nur wenn etwas zu tun ist
4. Suche und ein Knopf „Filter“
5. Inhalt
6. Seltene Eingaben, zugeklappt
7. Löschen, ganz unten

## Seitentypen

**Übersicht.** Kacheln, jede beantwortet eine Frage. Höchstens vier sind farbig. Beginnt nie mit einem Formular, Eintragen öffnet sich auf Knopfdruck.

**Sammlung.** Regale zum Stöbern oder ein Raster, umschaltbar. Am Handy öffnet „Filter“ ein Blatt von unten und zeigt, wie viele Filter gelten.

**Karte.** Bild 2:3, darunter Titel, eine Zeile Angaben und der Zustand als Text. Auf dem Bild liegt höchstens ein Zeichen, nie im oberen Drittel, denn dort steht meist der Titel. Fortschritt ist ein Streifen am unteren Rand. Fehlt das Bild, kommt `posterShapes`.

**Detailseite.** Handy: kleines Bild neben Titel und Fortschritt, dann Hauptaktion, dann Teile. Ab 641 px Haupt- und Nebenspalte (`.split`).

**Statistik.** Zuerst Zeitraum, Kennzahlen und Kalender. Ranglisten und Details liegen auf Unterseiten oder zugeklappt. Ein Kalender ist ein einziges Element: Tab erreicht ihn, Pfeiltasten wählen den Tag (`role="grid"`).

**Listen und Empfehlungen.** Je Abschnitt drei bis fünf Einträge, dann „Alle ansehen“.

**Reader.** Nur der Text. Bedienelemente verschwinden beim Lesen und kommen mit einem Tipp auf den Text zurück.

**Öffentliche Seite.** Ohne Anmeldung lesbar, Modus im Menü, damit der Name der App Platz hat.

## Zustände und Texte

| Zustand | Darstellung | Text |
| --- | --- | --- |
| Lädt | `.state-box` mit `role="status"` | „Lade Bücher …“ |
| Leer | `emptyState` | Was fehlt und der nächste Schritt |
| Ansicht kaputt | `.alert-box` mit „Erneut versuchen“ | Ursache in einfachen Worten, ohne Entschuldigung |
| Aktion gescheitert | Meldung, Bedienelement springt zurück | Meldung des Servers |
| Gelöscht | Meldung mit „Rückgängig“ | „Buch gelöscht.“ |

- Knöpfe nennen, was passiert, und behalten ihren Namen bis in die Meldung. Ein Knopf nur mit „✕“ schließt etwas, sonst steht dort Text.
- Ein- und Mehrzahl stimmen: „1 Buch“, „2 Bücher“.
- Ein Datum läuft immer über eine gemeinsame Funktion und sieht überall gleich aus.
- Erfolg klingt nach Erfolg: „Ziel erreicht, 7 Bücher mehr“ statt „158 %“.
