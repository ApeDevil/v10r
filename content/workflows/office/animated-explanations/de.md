# Einen Ablauf animiert erklären

Ein Ablauf, der für die Leute, die ihn betreiben, klar ist, bleibt für alle anderen oft ein
Rätsel. Folien mit Kästchen und Pfeilen helfen ein wenig; zu sehen, wie sich etwas durch den Ablauf
bewegt, hilft sehr. Ein KI-Assistent wie GitHub Copilot kann diese Animation bauen, aber ohne
Vorgabe baut er meist eine kleine Website: Er will einen Server, lädt Code aus dem Internet und
funktioniert nicht mehr, sobald man ihn auf einen anderen Rechner kopiert.

Dieses Tutorial vermeidet all das. Sie beginnen mit einer **vorbereiteten Vorlage in einem
gewöhnlichen Ordner**. Sie beschreiben den Ablauf in Alltagssprache, Copilot ändert eine Datei, und
Sie sehen das Ergebnis per Doppelklick auf `preview.html`. Keine Installation, keine
Kommandozeile, kein Internet für die Vorschau, kein Hosting. Derselbe Ordner liefert eine
Schritt-für-Schritt-Präsentation, eine interaktive 3D-Ansicht zum Erkunden und ein Video für
PowerPoint.

Das durchgehende Beispiel ist erfunden: wie eine Palette durch ein Lager läuft, vom Wareneingang
über Lager und Kommissionierung bis zum Versand.

**[Beispielordner herunterladen](/de/workflows/animated-explanations/starter-de.zip)** zum
Mitmachen: das Briefing als `README.md`, die Fakten in `input/`, die vorbereitete Vorlage, ein
fertiges Beispiel zum Vergleichen in `reference/` und die Prompts dieser Seite in `prompts.md`.
Entpacken (Rechtsklick, **Alle extrahieren**).

## Was Sie brauchen

- Einen aktuellen Browser: Edge, Chrome, Firefox oder Safari.
- Einen Editor mit GitHub Copilot, den Ihre Firma erlaubt, zum Beispiel Visual Studio Code mit
  Copilot Chat. Öffnen Sie den Ordner darin (**Datei → Ordner öffnen**) und nutzen Sie den Chat in
  einem Modus, der Dateien ändern darf. Sonst nichts zu installieren.
- Etwa eine Stunde für die erste Erklärung. Die nächste, aus demselben Ordner, geht viel schneller.

Die Idee hinter dem Ordner (ein Briefing in `README.md`, schreibgeschützte Quellen in `input/`,
Ergebnisse in `output/`) stammt aus [Einen Ordner für die Arbeit mit KI anlegen](/de/workflows/ai-project-folder).

## 1. Entpacken und die Vorschau ansehen

```text
Lager-Erklärung/
  README.md               das Briefing: zuerst lesen
  preview.html            Doppelklick zeigt die Erklärung
  prompts.md              die Prompts dieser Seite
  input/
    lager-fakten.md       die einzige Quelle für Fakten und Zahlen
  explainer/
    content.js            was die Erklärung sagt: die Datei, die Copilot ändert
    look.css              Farben, Schriften, Größen
    engine/               die vorbereitete Vorlage: nicht anfassen
  assets/                 Symbole, alle lokal
  reference/              ein fertiges Beispiel zum Vergleichen
  output/                 Videos und Prüfungen kommen hierher
```

Doppelklicken Sie auf `preview.html`. Sie öffnet sich im Browser und zeigt einen Platzhalter: drei
Stationen namens *Anfang*, *Mitte* und *Ende*, eine Bildunterschrift und Schaltflächen. Drücken
Sie ein paarmal **Weiter**, dann **Abspielen**. Wechseln Sie zwischen **Ablauf** und **Raum**. Das
ist die Vorlage, wie sie funktioniert, bevor Sie etwas geändert haben, und sie funktioniert schon
mit ausgeschaltetem Netzwerk.

Fragt der Browser, mit welchem Programm geöffnet werden soll, wählen Sie Ihren normalen Browser.
Meldet die Ansicht **Raum**, dass sie nicht verfügbar ist, hat Ihr Browser die 3D-Grafik
abgeschaltet; die Ablaufansicht funktioniert trotzdem, und Ihre IT kann sagen, ob
Hardwarebeschleunigung erlaubt ist.

## 2. Das Briefing lesen

`README.md` ist das Briefing. Das meiste darin handelt vom Publikum und von der Botschaft, nicht
von Animation:

```markdown
## Publikum und Zweck
Neue Kolleginnen und Kollegen im Büro, die noch nie im Lager waren. Fünf Minuten auf dem
Beamer, danach als Video in der Einarbeitungspräsentation.

## Kernbotschaft (ein Satz)
Eine Palette durchläuft vier Stationen, Wareneingang, Lager, Kommissionierung und Versand,
und weil an jeder Station jeder Karton gescannt wird, muss niemand etwas suchen.

## Regeln
- Stationen in dieser Reihenfolge: Wareneingang, Lager, Kommissionierung, Versand.
- Stationsnamen höchstens 18 Zeichen, damit sie auf dem Beamer lesbar bleiben.
- Schritt-Texte höchstens 25 Wörter. Jeder Schritt bleibt lange genug stehen.
- Jede Zahl stammt aus input/lager-fakten.md.
- Nichts aus dem Internet: keine Web-Schriften, keine Links, keine Bibliotheken von anderswo.
```

Die letzte Regel ist wichtiger, als sie aussieht. Copilot hat Tausende Webseiten gesehen, die
Bibliotheken aus dem Internet laden, und macht es genauso, wenn man es ihm nicht verbietet. Die
Vorlage enthält bereits alles, was sie braucht, auch die 3D-Bibliothek.

Für Ihren eigenen Ablauf schreiben Sie zuerst die Kernbotschaft. Wenn Sie nicht in einem Satz sagen
können, was die Leute nach dem Ansehen verstehen sollen, findet es auch keine Animation für Sie.

## 3. Copilot die Vorlage füllen lassen

Im Copilot-Chat, mit geöffnetem Ordner:

> Lies README.md und input/lager-fakten.md. Schreibe explainer/content.js für diese Erklärung
> neu: die vier Stationen mit kurzen Namen und passenden Symbolen aus assets/, und 8 bis 10
> Schritte, die erzählen, wie eine Palette vom Wareneingang bis zum Versand läuft. Behalte den
> Aufbau der Datei und den Abschnitt words bei. Ändere keine andere Datei.

Copilot schlägt Änderungen an `content.js` vor. Übernehmen, speichern und den Browser neu laden
(**F5**).

**Was Sie sehen sollten:** vier Stationen, *Wareneingang → Lager → Kommissionierung → Versand*,
jede mit Symbol; etwa acht Schritte wie „Ein Lkw liefert 12 Paletten an Tor 2“ und „Jeder Artikel
wird ins Paket gescannt“; die Palette wandert bei **Weiter** von Station zu Station. In der
Ansicht **Raum** eine kleine Halle mit einem Lkw am Wareneingang, Regalen im Lager, einem Tisch
an der Kommissionierung und einem Lkw am Versand.

`content.js` selbst ist eine lesbare Liste, kein Code, den Sie verstehen müssen:

```js
stations: [
	{ id: 'receiving', label: 'Wareneingang', icon: 'assets/truck.svg', look: 'dock' },
	{ id: 'storage', label: 'Lager', icon: 'assets/shelf.svg', look: 'racks' },
	...
],
steps: [
	{ station: 'receiving', title: 'Ein Lkw liefert 12 Paletten an Tor 2',
	  text: 'Lkw kommen zwischen 07:00 und 10:00 Uhr. ...', seconds: 9 },
	...
]
```

Sieht Ihr Ergebnis ganz anders aus, vergleichen Sie es mit `reference/content-lager.js`, dem
fertigen Beispiel. Zeigt die Vorschau einen roten Kasten, dass `content.js` einen Fehler hat,
fragen Sie Copilot genau mit dem Text aus dem Kasten; meist fehlt ein Komma.

Bietet Copilot an, etwas zu installieren, einen Server zu starten oder „ein Projekt einzurichten“,
lehnen Sie ab: „Installiere nichts. Die Vorschau muss weiter per Doppelklick auf preview.html
funktionieren.“

## 4. Prüfen

Drücken Sie **Prüfen** in der Vorschau. Die Schaltfläche testet, was leicht schiefgeht und mit dem
Auge mühsam zu prüfen ist:

| Prüfung | Sie findet |
|---|---|
| Jeder Schritt nennt eine Station, die es gibt | Einen Schritt, der auf eine umbenannte Station zeigt |
| Die Schritte folgen der Reihenfolge receiving → storage → picking → dispatch | Eine Palette, die nach der Kommissionierung zurück zum Wareneingang geht |
| Ablaufansicht: Jeder Name passt in sein Feld | „Wareneingang und Qualitätsprüfung“ auf dem Beamer |
| Die Namen sind in diesem Fenster mindestens 12 px hoch | Ein Fenster, das aus der letzten Reihe nicht lesbar ist |
| Raumansicht: Der aktuelle Name ist sichtbar und nicht verdeckt | Ein Name, der am Rand abgeschnitten oder von einem anderen verdeckt ist |
| Jeder Schritt bleibt lange genug zum Lesen und für die Bewegung | 40 Wörter in 5 Sekunden; ein Lkw, der beim nächsten Schritt noch fährt |
| Alles Geladene kam aus diesem Ordner | Ein Logo oder eine Schrift von einer Webadresse |
| Jedes Symbol lädt | Ein Symbol, das genannt, aber nie nach `assets/` gelegt wurde |

Die Reihenfolge nennt die Kurznamen (`id`) der Stationen, nicht die angezeigten Namen.

**Was Sie sehen sollten:** eine Liste grüner Haken. Ist etwas rot, fügen Sie die roten Zeilen in
den Chat ein: „Die Schaltfläche Prüfen in preview.html meldet diese Probleme: … Behebe sie nur in
explainer/content.js.“

Dann prüfen Sie, was keine Schaltfläche prüfen kann, auch einen Computer ohne Internet:

- **Fakten:** Suchen Sie drei Zahlen vom Bildschirm in `input/lager-fakten.md`.
- **Geschichte:** Lesen Sie nur die Schritt-Titel nacheinander. Sie sollten die ganze Geschichte
  erzählen.
- **Abstand:** Stellen Sie sich drei Meter vor den Bildschirm oder zoomen Sie den Browser auf 50 %.
  Sind Namen und Bildunterschrift noch lesbar?
- **Offline:** WLAN ausschalten, Browser schließen und `preview.html` wieder öffnen. Alles muss
  noch erscheinen.

Lassen Sie Copilot die Ergebnisse in `output/<Datum>/pruefungen.md` schreiben, damit die nächste
Person weiß, was geprüft wurde.

## 5. In Alltagssprache überarbeiten

Der Sinn des Ordners ist, dass Sie die Erklärung ändern, indem Sie sagen, was Sie wollen, nicht
indem Sie Code bearbeiten. Angenommen, das Publikum ändert sich:

> Das Publikum hat sich geändert: Es sind Saisonkräfte an ihrem ersten Tag im Lager. Schreibe die
> Schritt-Texte aus ihrer Sicht neu, höchstens 20 Wörter je Schritt, und füge einen letzten
> Schritt hinzu, der sagt, wen sie fragen, wenn etwas unklar ist (die Schichtleitung am
> Versandtisch). Stationen, Reihenfolge und Zahlen bleiben.

**Was Sie sehen sollten:** dieselben vier Stationen und denselben Weg der Palette; kürzere Texte,
die die Leser ansprechen („Sie scannen das Platzetikett zur Bestätigung“); einen Schritt mehr am
*Versand*. Drücken Sie wieder **Prüfen**: Reihenfolge und Lesezeit werden erneut geprüft, denn
genau bei einer Überarbeitung gehen sie kaputt.

Eine Änderung pro Prompt funktioniert besser als fünf auf einmal. Geht eine Überarbeitung schief,
bitten Sie Copilot, sie zurückzunehmen, oder nutzen Sie **Rückgängig** im Editor: Alles steht in
einer Datei, nichts anderes ist betroffen.

## 6. Zwei Arten von Bild: Ablauf und Raum

Die Vorlage zeichnet denselben Inhalt zweimal, mit zwei Techniken, die verschiedene Dinge gut
können.

**Die Ablaufansicht ist SVG und CSS.** SVG ist eine Zeichnung aus Formen (Rechtecke, Linien, Text),
die bei jeder Größe scharf bleibt; CSS bestimmt ihre Farben und wie sich Dinge bewegen. Die
Stationen sind Rechtecke, die Pfeile Linien, und die Palettenmarke gleitet von Station zu Station,
weil in `look.css` steht `transition: transform var(--move-time)`. Für die meisten Abläufe ist das
das richtige Bild: eine Abfolge, Entscheidungen, Übergaben. Es ist leicht, druckt gut und liest
sich auf jedem Bildschirm.

Um das Aussehen zu ändern, sagen Sie es in Worten:

> In explainer/look.css: Der Rahmen der aktiven Station soll orange sein und die Pfeile zwischen
> den Stationen dicker. Alles andere bleibt.

**Was Sie sehen sollten:** die aktuelle Station orange umrahmt, kräftigere Pfeile, sonst nichts
verändert.

**Die Raumansicht ist Three.js**, eine verbreitete Bibliothek für 3D im Browser, die in
`explainer/engine/` liegt und deshalb offline funktioniert. Sie lohnt sich, wenn es darauf ankommt,
**wo** etwas passiert: Laufwege, Höhen, welches Tor neben welchem liegt. Im Lager zeigt die
3D-Ansicht, warum das Lager zwischen Wareneingang und Kommissionierung liegt und wie hoch die Regale
sind. Jeder Schritt spielt eine Bewegung: Der Lkw setzt zurück, der Stapler hebt die Palette auf
ihren Regalplatz, das Paket kommt auf den Lkw. Die Kamera folgt, die Wege bleiben auf dem Boden
sichtbar. Ein optionales `action` je Schritt (`unload`, `store`, `pack`, `depart`, …) wählt die
Bewegung. Ziehen zum Umsehen, Mausrad zum Zoomen; **Ansicht zurücksetzen** holt die Kamera zurück.
Ist in Windows „Animationen reduzieren“ eingeschaltet, springt jeder Schritt gleich an sein Ende.

Um die echte Halle nachzubilden:

> Ordne die Stationen in der Raumansicht als U an, wie in unserer Halle: Wareneingang vorne links,
> Lager hinten, Kommissionierung vorne rechts, Versand neben dem Wareneingang. Verwende dafür die
> Einstellung place jeder Station in explainer/content.js.

**Was Sie sehen sollten:** die vier Zonen als U angeordnet, die Palette nimmt den längeren Weg
außen herum. Copilot ergänzt nur bei jeder Station ein `place: [x, z]`; den Rest erledigt die
Vorlage. Längere Wege dauern länger, deshalb fordert **Prüfen** vielleicht mehr Sekunden für
einige Schritte: Prompt 2 behebt das.

Wenn Tiefe nichts hinzufügt, bei einer Schrittfolge, einer Freigabekette, einer Zeitleiste, bleiben
Sie bei der Ablaufansicht. Eine 3D-Ansicht eines flachen Ablaufs liest sich langsamer, nicht klarer.

## 7. Vorführen

| Um | Drücken Sie |
|---|---|
| Vor oder zurück zu gehen | **→** / **←**, Leertaste oder einen Presenter (Bild ab / Bild auf) |
| Die Schritte automatisch abzuspielen oder anzuhalten | **P** oder die Schaltfläche Abspielen |
| Zwischen Ablauf und Raum zu wechseln | **1** / **2** |
| Vollbild | **F** |
| Alle Schaltflächen auszublenden (Aufnahmemodus) | **R**; **Esc** zeigt sie wieder |
| Die Prüfungen zu starten | **C** |
| Die 3D-Kamera zurückzuholen | **0** oder Ansicht zurücksetzen |

`seconds` jedes Schritts in `content.js` legt fest, wie lange beim Abspielen gewartet wird. In
einer Live-Präsentation klicken Sie meist selbst weiter und wechseln in den Raum, wenn jemand fragt:
„Wo genau ist das?“

## 8. Ein Video für PowerPoint speichern

Ein Video und die interaktive Vorschau sind zwei verschiedene Dinge, und es lohnt sich, beide zu
behalten:

| | Interaktive Vorschau | Video |
|---|---|---|
| Was es ist | `preview.html`, im Browser geöffnet | Eine `.mp4`-Datei, eine feste Aufnahme |
| Im Vortrag | Sie klicken, halten an, drehen die 3D-Ansicht, beantworten Fragen | Es läuft jedes Mal gleich ab |
| In PowerPoint | Nein, neben der Präsentation öffnen | Ja, **Einfügen → Video → Dieses Gerät** |
| Für alle, die nicht dabei waren | Sie brauchen den Ordner | Sie brauchen nur die Präsentation |

**Weg A: die Schaltfläche Video aufnehmen** (Chrome und Edge). Drücken Sie **Video aufnehmen**.
Der Browser fragt, was geteilt werden soll; wählen Sie diesen Tab. Die Vorschau blendet ihre
Schaltflächen aus, beginnt bei Schritt 1, spielt jeden Schritt ab und hört nach dem letzten von
selbst auf. Das Video wird als `lager-erklaerung.mp4` in Ihren Downloads gespeichert. Verschieben
Sie es nach `output/<Datum>/` im Auftragsordner und fügen Sie es dann in PowerPoint ein. Die
Aufnahme zeigt die Ansicht, die gerade offen ist; wechseln Sie also vorher zur gewünschten. Andere
Browser bieten die Schaltfläche vielleicht nicht an oder speichern eine `.webm`-Datei, die
PowerPoint womöglich nicht abspielt; dann nehmen Sie Weg B.

**Weg B: die Bildschirmaufnahme Ihres Computers.** Sie funktioniert mit jedem Browser:

- **Windows 11:** Snipping Tool öffnen, **Aufzeichnen** wählen, das Browserfenster markieren,
  mit **P** das Abspielen starten, die Aufnahme am Ende beenden und als MP4 speichern.
- **PowerPoint (Windows):** **Einfügen → Bildschirmaufzeichnung** nimmt direkt in eine Folie auf;
  Rechtsklick auf das Video, **Medien speichern unter**, um eine Kopie in `output/` abzulegen.
- **Mac:** **Umschalt+Befehl+5** drücken, das Fenster aufnehmen und über die Menüleiste beenden.

Drücken Sie vor der Aufnahme **R**, um die Schaltflächen auszublenden. So oder so: Spielen Sie das
Video einmal von Anfang bis Ende ab, bevor es in die Präsentation kommt.

## Copilot, Ihre Daten und das Netzwerk

In diesem Tutorial passieren zwei verschiedene Dinge, und für sie gelten verschiedene Regeln:

- **Ansehen** der Erklärung braucht kein Netzwerk. `preview.html` liest nur Dateien aus dem eigenen
  Ordner; die Schaltfläche **Prüfen** bestätigt, dass alles Geladene aus diesem Ordner kam. Sie können sie
  auf einem Laptop mit ausgeschaltetem WLAN vorführen.
- **Schreiben** mit Copilot braucht eine Copilot-Lizenz, eine Anmeldung und eine
  Netzwerkverbindung. Copilot schickt Ihren Prompt und Teile der geöffneten Dateien und des Ordners
  an den Dienst, um zu antworten. Deshalb verwendet das Beispiel erfundene Daten, und deshalb
  sollten Sie die Regeln Ihrer Firma befolgen, was in ein KI-Werkzeug darf: keine Kundennamen,
  keine personenbezogenen Daten, keine vertraulichen Zahlen, außer Ihre Firma hat Copilot genau
  dafür freigegeben.

Wenn Sie nicht sicher sind, was erlaubt ist, bauen Sie die Erklärung zuerst mit erfundenen Namen
und Zahlen und setzen die echten selbst, von Hand, in `content.js` ein.

## Beim nächsten Mal

Ordner kopieren, die Fakten in `input/` ersetzen, Publikum, Kernbotschaft und Regeln in `README.md`
anpassen und bei Schritt 3 neu beginnen. Vorlage, Prüfungen und die Art, vorzuführen und
aufzunehmen, bleiben gleich, ob der Ablauf ein Lager, eine Bestellfreigabe oder ein Support-Ticket
ist.

## Wann Sie den Ordner weglassen

Ein Ablauf mit drei Schritten für das eigene Team braucht keine Animation; ein Satz oder ein
einfaches Diagramm ist schneller. Der Ordner lohnt sich, wenn derselbe Ablauf immer wieder Leuten
erklärt werden muss, die ihn nie gesehen haben, oder wenn der Ort, an dem etwas passiert, Teil der
Erklärung ist.
