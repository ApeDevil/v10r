// Was die Erklärung sagt. preview.html liest diese Datei; ändern, speichern, Browser neu laden.
// Das ist ein Platzhalter, der zeigt, wie die Datei funktioniert: drei Stationen, vier Schritte.
window.EXPLAINER = {
	language: 'de',
	title: 'Hier steht Ihre Erklärung',
	subtitle: 'Ein Platzhalter: Bitten Sie Copilot, diese Datei aus der README.md zu füllen',

	// Die Stationen, in der Reihenfolge, in der sie gezeichnet werden. "id" ist ein Kurzname,
	// auf den sich die Schritte beziehen, "label" liest das Publikum, "icon" ist ein Bild aus
	// assets/, "look" ist die Einrichtung in der Raumansicht: "dock", "racks", "table" oder "floor".
	// Ein optionales "place: [x, z]" stellt eine Station beliebig in den Raum (in Metern).
	stations: [
		{ id: 'start', label: 'Anfang', icon: 'assets/truck.svg', look: 'dock' },
		{ id: 'middle', label: 'Mitte', icon: 'assets/shelf.svg', look: 'racks' },
		{ id: 'end', label: 'Ende', icon: 'assets/check.svg', look: 'table' },
	],

	// Die Reihenfolge, der die Schritte folgen müssen; die Schaltfläche Prüfen hält sie daran.
	sequence: ['start', 'middle', 'end'],

	// Was von Station zu Station wandert: ein Symbol für die Ablaufansicht.
	token: { icon: 'assets/pallet.svg' },

	// Die Schritte, einer pro Klick oder pro Pause beim Abspielen. "seconds" ist die Wartezeit.
	steps: [
		{
			station: 'start',
			title: 'Etwas kommt am Anfang an',
			text: 'Jeder Schritt hat einen Titel und einen kurzen Text.',
			seconds: 5,
		},
		{
			station: 'middle',
			title: 'Es wandert zur Mitte',
			text: 'Marke und Palette wandern zu der Station, die der Schritt nennt.',
			seconds: 6,
		},
		{
			station: 'middle',
			title: 'Es bleibt einen Moment',
			text: 'Zwei Schritte an einer Station halten das Bild still und wechseln die Worte.',
			seconds: 6,
		},
		{
			station: 'end',
			title: 'Es erreicht das Ende',
			text: 'Prüfen testet die Reihenfolge, die Namen und die Lesezeit.',
			seconds: 6,
		},
	],

	// Der Name einer aufgenommenen Videodatei, ohne Endung.
	videoName: 'erklaerung',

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
		checks: {
			stations: 'Jeder Schritt nennt eine Station, die es gibt',
			unknownStation: 'Schritt {step} nennt eine Station, die es nicht gibt: {station}',
			sequence: 'Die Schritte folgen der Reihenfolge {order}',
			outOfOrder: 'Schritt {step} geht nach einer späteren Station zurück zu {station}',
			missing: 'Kein Schritt zeigt die Station {station}',
			labelsFit: 'Jeder Stationsname passt in sein Feld',
			labelTooLong: 'Der Name „{label}“ passt nicht in sein Feld: kürzen',
			labelsReadable: 'Die Stationsnamen sind auf diesem Bildschirm mindestens {min} px hoch',
			labelTooSmall:
				'Die Namen sind auf diesem Bildschirm nur {px} px hoch: Fenster vergrößern oder --label-size erhöhen',
			reading: 'Jeder Schritt bleibt lange genug stehen, um ihn zu lesen',
			tooFast: 'Schritt {step} hat {words} Wörter für {seconds} s: mindestens {need} s geben oder den Text kürzen',
			local: 'Alles kommt aus diesem Ordner; nichts wird aus dem Internet geladen',
			remote: 'content.js nennt eine Internetadresse: {address}',
			icons: 'Jedes Symbol in assets/ lädt',
			iconMissing: 'Das Symbol {icon} lädt nicht',
		},
	},
};
