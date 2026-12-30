import type { ExampleName, ExampleProject } from './example-project.ts';

export const GERMAN_EXAMPLES: Record<ExampleName, ExampleProject> = {
	trip: {
		name: 'Reise nach Lissabon',
		files: [
			{
				path: 'Hier anfangen.md',
				text: `# Reise nach Lissabon

Alles für eine Reise in einem Ordner. Ändern Sie es, oder löschen Sie, was Sie nicht brauchen.

- [Packliste](Packliste.md)
- [Budget](Budget.json)
- [Sehenswertes](Notizen/Sehenswertes.md)
- [Reisetage](Notizen/Reisetage.md)

Mit „Vorschau zeigen“ folgen Sie den Links und haken Dinge ab.
`,
			},
			{
				path: 'Packliste.md',
				text: `# Packliste

## Papiere

- [x] Reisepass
- [ ] Zugtickets
- [ ] Versicherungskarte

## Kleidung

- [ ] Regenjacke
- [ ] Bequeme Schuhe
- [ ] Badesachen

## Sonstiges

- [ ] Ladegerät
- [ ] Medikamente
`,
			},
			{
				path: 'Budget.json',
				widths: [160, 100, 100, 100],
				bold: [1, 6],
				rows: [
					['Was', 'Geplant', 'Bezahlt', 'Übrig'],
					['Fahrt', '320', '298.50', '=B2-C2'],
					['Hotel', '540', '180', '=B3-C3'],
					['Essen', '280', '46.20', '=B4-C4'],
					['Eintritte', '90', '0', '=B5-C5'],
					['Summe', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)'],
				],
			},
			{
				path: 'Notizen/Sehenswertes.md',
				text: `# Sehenswertes

1. Turm von Belém, am besten morgens
2. Straßenbahn 28
3. Der Aussichtspunkt in Graça, zum Sonnenuntergang

Öffnungszeiten kommen zu den [Reisetagen](Reisetage.md).
`,
			},
			{
				path: 'Notizen/Reisetage.md',
				text: `# Reisetage

| Tag | Vormittag | Abend |
|---|---|---|
| Freitag | Ankunft | Spaziergang durch die Alfama |
| Samstag | Belém | Aussichtspunkt |
| Sonntag | Markt | Abreise |
`,
			},
		],
	},
	budget: {
		name: 'Haushaltsbudget',
		files: [
			{
				path: 'Budget.json',
				widths: [180, 110, 110, 110],
				bold: [1, 4, 6, 12, 16],
				rows: [
					['Einnahmen', 'Betrag'],
					['Gehalt', '2450'],
					['Kindergeld', '255'],
					['Einnahmen gesamt', '=SUM(B2:B3)'],
					[],
					['Ausgaben', 'Geplant', 'Ausgegeben', 'Übrig'],
					['Miete', '890', '890', '=B7-C7'],
					['Strom und Heizung', '145', '145', '=B8-C8'],
					['Lebensmittel', '480', '312.40', '=B9-C9'],
					['Fahrkarten', '96', '96', '=B10-C10'],
					['Freizeit', '180', '74.90', '=B11-C11'],
					['Ausgaben gesamt', '=SUM(B7:B11)', '=SUM(C7:C11)', '=SUM(D7:D11)'],
					[],
					['Anteil zum Sparen', '10%'],
					['Das sind', '=B4*B14'],
					['Danach frei', '=B4-B12-B15'],
				],
			},
			{
				path: 'So funktioniert es.md',
				text: `# So funktioniert das Budget

Die Tabelle [Budget](Budget.json) rechnet von selbst.

- Schreiben Sie Ihre eigenen Beträge über die vorhandenen.
- „Anteil zum Sparen“ ist ein Prozentwert. Machen Sie aus 10 % einmal 5 %, und die Zeilen darunter folgen.
- Für eine neue Ausgabe fügen Sie eine Zeile zwischen zwei anderen ein. Die Summen zählen sie dann mit.
- Für den nächsten Monat duplizieren Sie die Tabelle im Explorer.
`,
			},
		],
	},
	novel: {
		name: 'Mein Roman',
		files: [
			{
				path: 'Gliederung.md',
				text: `# Der Leuchtturm

## Erster Teil: der Brief

- Mara findet in einem Buch aus der Bücherei einen Brief. → [Kapitel 1](<Kapitel/01 Der Brief.md>)
- Sie nimmt die letzte Fähre. → [Kapitel 2](<Kapitel/02 Die Fähre.md>)

## Zweiter Teil: die Insel

- Niemand will ihn geschrieben haben.
- Jonas weiß mehr, als er sagt.

## Offene Fragen

- [ ] Warum wurde das Licht ausgeschaltet?
- [ ] Wer hat den Schlüssel?
`,
			},
			{
				path: 'Kapitel/01 Der Brief.md',
				text: `# 1. Der Brief

Das Buch war seit elf Jahren nicht ausgeliehen worden, und der Brief darin war von gestern.

`,
			},
			{
				path: 'Kapitel/02 Die Fähre.md',
				text: `# 2. Die Fähre

„Sie sind heute Abend die Einzige“, sagte der Mann an der Reling.

`,
			},
			{
				path: 'Figuren/Mara.json',
				fields: [
					['Name', 'Mara Lind'],
					['Alter', 34],
					['Beruf', 'Restauriert alte Bücher'],
					['Will', 'Wissen, wer den Brief geschrieben hat'],
					['Hat Angst vor', 'Tiefem Wasser'],
					[
						'Notizen',
						'Zählt Stufen, ohne es zu merken. Sagt nie, dass ihr kalt ist, setzt sich aber immer an den Ofen.',
					],
				],
			},
			{
				path: 'Figuren/Jonas.json',
				fields: [
					['Name', 'Jonas Vik'],
					['Alter', 61],
					['Beruf', 'Der letzte Leuchtturmwärter'],
					['Will', 'In Ruhe gelassen werden'],
					['Hat Angst vor', 'Fragen nach dem Sturmwinter'],
				],
			},
		],
	},
};
