// Ein fertiges Beispiel zum Vergleichen, nach Prompt 1 aus prompts.md. Ihr eigenes Ergebnis ist
// anders formuliert; Stationen, Reihenfolge und Zahlen sollten übereinstimmen.
// Zum Ansehen diese Datei über explainer/content.js kopieren (vorher eine Kopie Ihrer Datei behalten).
window.EXPLAINER = {
	language: 'de',
	title: 'Wie eine Palette durch unser Lager läuft',
	subtitle: 'Lindenhof Outdoor, Zentrallager (erfundenes Beispiel)',

	stations: [
		{ id: 'receiving', label: 'Wareneingang', icon: 'assets/truck.svg', look: 'dock' },
		{ id: 'storage', label: 'Lager', icon: 'assets/shelf.svg', look: 'racks' },
		{ id: 'picking', label: 'Kommissionierung', icon: 'assets/picking.svg', look: 'table' },
		{ id: 'dispatch', label: 'Versand', icon: 'assets/truck.svg', look: 'dock' },
	],

	sequence: ['receiving', 'storage', 'picking', 'dispatch'],

	token: { icon: 'assets/pallet.svg' },

	steps: [
		{
			station: 'receiving',
			action: 'unload',
			title: 'Ein Lkw liefert 12 Paletten an Tor 2',
			text: 'Lkw kommen zwischen 07:00 und 10:00 Uhr. Das Team scannt den Lieferschein und gleicht ihn mit der Bestellung ab.',
			seconds: 12,
		},
		{
			station: 'receiving',
			action: 'inspect',
			title: 'Jede Palette wird geprüft und etikettiert',
			text: 'Kartons zählen, auf Schäden prüfen, Lageretikett mit Barcode aufkleben. Beschädigte Paletten kommen in den Klärbereich.',
			seconds: 10,
		},
		{
			station: 'storage',
			action: 'store',
			title: 'Ein Stapler stellt die Palette ins Regal',
			text: 'Der Handscanner schlägt einen freien Platz vor. Der Fahrer scannt das Platzetikett zur Bestätigung.',
			seconds: 11,
		},
		{
			station: 'storage',
			action: 'locate',
			title: 'Jeder Karton hat jetzt eine Adresse',
			text: 'Der Bestand ist auf seinen Regalplatz gebucht, einen von 1.440. Niemand muss etwas suchen.',
			seconds: 8,
		},
		{
			station: 'picking',
			action: 'retrieve',
			title: 'Ein Auftrag kommt als Pickliste',
			text: 'Etwa 380 Aufträge am Tag. Die Liste ist nach dem Laufweg durch die Gänge sortiert.',
			seconds: 12,
		},
		{
			station: 'picking',
			action: 'pack',
			title: 'Jeder Artikel wird ins Paket gescannt',
			text: 'Ein falscher Artikel piept sofort, am Packtisch, nicht erst beim Kunden.',
			seconds: 7,
		},
		{
			station: 'dispatch',
			action: 'label',
			title: 'Das Paket wird gewogen und etikettiert',
			text: 'Gewicht und Größe bestimmen den Paketdienst. Das Versandetikett druckt automatisch.',
			seconds: 7,
		},
		{
			station: 'dispatch',
			action: 'depart',
			title: 'Der Paketdienst holt um 16:00 Uhr ab',
			text: 'Aufträge bis 15:00 Uhr sind um 15:30 Uhr gepackt und gehen noch am selben Tag raus.',
			seconds: 8,
		},
	],

	videoName: 'lager-erklaerung',

	// Die Wörter auf den Schaltflächen und in den Prüfungen. {step}, {label} usw. werden ersetzt.
	words: {
		process: 'Ablauf',
		space: 'Raum',
		back: 'Zurück',
		next: 'Weiter',
		play: 'Abspielen',
		pause: 'Pause',
		step: 'Schritt',
		of: 'von',
		check: 'Prüfen',
		checkHeading: 'Prüfungen',
		close: 'Schließen',
		record: 'Video aufnehmen',
		recordStop: 'Aufnahme beenden',
		recordHint:
			'Dieser Browser kann sich nicht selbst aufnehmen. Nehmen Sie stattdessen mit der Bildschirmaufnahme Ihres Computers auf (siehe README.md).',
		recordWebm:
			'Als WebM gespeichert. Falls PowerPoint es nicht abspielt, nehmen Sie mit der Bildschirmaufnahme Ihres Computers auf.',
		noSpace: 'Die Raumansicht ist nicht verfügbar:',
		resetView: 'Ansicht zurücksetzen',
		noEngine: 'die Datei engine/three.min.js wurde nicht geladen',
		noWebGL: 'in diesem Browser ist 3D-Grafik (WebGL) ausgeschaltet',
		checks: {
			stations: 'Jeder Schritt nennt eine Station, die es gibt',
			unknownStation: 'Schritt {step} nennt eine Station, die es nicht gibt: {station}',
			sequence: 'Die Schritte folgen der Reihenfolge {order}',
			outOfOrder: 'Schritt {step} geht nach einer späteren Station zurück zu {station}',
			missing: 'Kein Schritt zeigt die Station {station}',
			labelsFit: 'Ablaufansicht: Jeder Stationsname passt in sein Feld',
			labelTooLong: 'Der Name „{label}“ passt nicht in sein Feld: kürzen',
			labelsReadable: 'Ablaufansicht: Die Stationsnamen sind in diesem Fenster mindestens {min} px hoch',
			labelTooSmall:
				'Ablaufansicht: Die Namen sind in diesem Fenster nur {px} px hoch: Fenster vergrößern oder --label-size erhöhen',
			reading: 'Jeder Schritt bleibt lange genug stehen, um ihn zu lesen',
			tooFast: 'Schritt {step} hat {words} Wörter für {seconds} s: mindestens {need} s geben oder den Text kürzen',
			local: 'Alles, was die Seite geladen hat, kam aus diesem Ordner, und content.js nennt keine Internetadresse',
			remote: 'content.js nennt eine Internetadresse: {address}',
			icons: 'Jedes Symbol in assets/ lädt',
			iconMissing: 'Das Symbol {icon} lädt nicht',
			space: 'Raumansicht: Der Name der aktuellen Station ist bei jedem Schritt sichtbar, lesbar und nicht verdeckt',
			spaceOff: 'Raumansicht, Schritt {step}: Der Name „{label}“ ragt aus dem Bild',
			spaceSmall: 'Raumansicht, Schritt {step}: Der Name „{label}“ ist in diesem Fenster nur {px} px hoch',
			spaceCovered: 'Raumansicht, Schritt {step}: Der Name „{label}“ überdeckt „{other}“',
			spaceSqueezed: 'Raumansicht: Der Name „{label}“ wird gestaucht: kürzen',
			spaceNotChecked: 'Raumansicht nicht geprüft: {reason}',
			movement: 'Jeder Schritt bleibt lange genug für seine Bewegung in der Raumansicht',
			tooShortForMove:
				'Schritt {step} bleibt {seconds} s, seine Bewegung dauert aber {need} s: mindestens {need} s geben',
			unknownAction: 'Schritt {step} nennt eine Bewegung, die es nicht gibt: {action}. Möglich sind: {list}',
			loadedRemote: 'Die Seite hat etwas von außerhalb dieses Ordners geladen: {address}',
			offlineNote:
				'Hier nicht geprüft: ein Computer ohne Internet. Zur Sicherheit preview.html einmal bei ausgeschaltetem WLAN öffnen.',
		},
	},
};
