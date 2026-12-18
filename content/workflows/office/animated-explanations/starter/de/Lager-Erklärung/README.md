# Lager-Erklärung: wie eine Palette durch die Halle läuft

Lesen Sie diese Datei zuerst und folgen Sie ihr. Alles in diesem Ordner ist erfunden.

## Publikum und Zweck
Neue Kolleginnen und Kollegen im Büro (Einkauf, Kundenservice), die noch nie im Lager waren.
Fünf Minuten am Einarbeitungsvormittag, auf dem Beamer, danach als Video in der
Einarbeitungspräsentation. Sie sollen verstehen, warum eine Bestellung von 15:00 Uhr noch am
selben Tag rausgeht.

## Kernbotschaft (ein Satz)
Eine Palette durchläuft vier Stationen, Wareneingang, Lager, Kommissionierung und Versand, und
weil an jeder Station jeder Karton gescannt wird, muss niemand etwas suchen.

## Quellen (input/)
- lager-fakten.md: die einzige Quelle für Stationen, Zeiten und Zahlen.

## So ist die Erklärung aufgebaut
- preview.html im Browser öffnen, um sie zu sehen. Sie funktioniert ohne Internet.
- explainer/content.js enthält, was die Erklärung sagt: Stationen, Schritte, Wörter auf den
  Schaltflächen. Für die Geschichte diese Datei ändern.
- explainer/look.css enthält Farben, Schriften und Größen. Für das Aussehen diese Datei ändern.
- explainer/engine/ ist die vorbereitete Vorlage. Nicht ändern, außer das Briefing verlangt es.
- assets/ enthält die Symbole. Nur Dateien aus diesem Ordner verwenden.

## Regeln
- Stationen in dieser Reihenfolge: Wareneingang, Lager, Kommissionierung, Versand.
- Stationsnamen höchstens 18 Zeichen, damit sie auf dem Beamer lesbar bleiben.
- Schritt-Titel sind ganze Sätze, die sagen, was passiert („Ein Stapler stellt die Palette ins Regal“).
- Schritt-Texte höchstens 25 Wörter. Jeder Schritt bleibt lange genug stehen, um ihn zu lesen:
  etwa 3 Wörter pro Sekunde.
- Jede Zahl stammt aus input/lager-fakten.md.
- Nichts aus dem Internet: keine Web-Schriften, keine Links, keine Bibliotheken von anderswo.
- Sprache: Deutsch.

## Ergebnis (output/)
- Die fertige Erklärung ist dieser Ordner selbst; preview.html zeigt sie.
- output/<Datum>/lager-erklaerung.mp4: das Video für die Einarbeitungspräsentation.
- output/<Datum>/pruefungen.md: was geprüft wurde, und das Ergebnis.

## Fertig, wenn
- Die Schaltfläche Prüfen keine Probleme zeigt.
- Jemand, der nie im Lager war, nach dem Ansehen die vier Stationen nacherzählen kann.

## Entscheidungen
- (noch keine)
