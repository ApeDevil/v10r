import type { ExampleName, ExampleProject } from './example-project.ts';

export const ENGLISH_EXAMPLES: Record<ExampleName, ExampleProject> = {
	trip: {
		name: 'Trip to Lisbon',
		files: [
			{
				path: 'Start here.md',
				text: `# Trip to Lisbon

Everything for one trip in one folder. Change it, or delete what you do not need.

- [Packing list](<Packing list.md>)
- [Budget](Budget.json)
- [Places to see](<Notes/Places to see.md>)
- [Travel days](<Notes/Travel days.md>)

Choose “Show preview” to follow the links and to tick things off.
`,
			},
			{
				path: 'Packing list.md',
				text: `# Packing list

## Papers

- [x] Passport
- [ ] Train tickets
- [ ] Insurance card

## Clothes

- [ ] Rain jacket
- [ ] Comfortable shoes
- [ ] Swimwear

## Other

- [ ] Charger
- [ ] Medicine
`,
			},
			{
				path: 'Budget.json',
				widths: [160, 100, 100, 100],
				bold: [1, 6],
				rows: [
					['What', 'Planned', 'Paid', 'Left'],
					['Travel', '320', '298.50', '=B2-C2'],
					['Hotel', '540', '180', '=B3-C3'],
					['Food', '280', '46.20', '=B4-C4'],
					['Tickets', '90', '0', '=B5-C5'],
					['Total', '=SUM(B2:B5)', '=SUM(C2:C5)', '=SUM(D2:D5)'],
				],
			},
			{
				path: 'Notes/Places to see.md',
				text: `# Places to see

1. Belém Tower, best in the morning
2. Tram 28
3. The viewpoint at Graça, for the sunset

Opening times go into [Travel days](<Travel days.md>).
`,
			},
			{
				path: 'Notes/Travel days.md',
				text: `# Travel days

| Day | Morning | Evening |
|---|---|---|
| Friday | Arrive | Walk through Alfama |
| Saturday | Belém | Viewpoint |
| Sunday | Market | Leave |
`,
			},
		],
	},
	budget: {
		name: 'Household budget',
		files: [
			{
				path: 'Budget.json',
				widths: [180, 110, 110, 110],
				bold: [1, 4, 6, 12, 16],
				rows: [
					['Income', 'Amount'],
					['Salary', '2450'],
					['Child benefit', '255'],
					['Income in total', '=SUM(B2:B3)'],
					[],
					['Expenses', 'Planned', 'Spent', 'Left'],
					['Rent', '890', '890', '=B7-C7'],
					['Electricity and heating', '145', '145', '=B8-C8'],
					['Food', '480', '312.40', '=B9-C9'],
					['Transport', '96', '96', '=B10-C10'],
					['Free time', '180', '74.90', '=B11-C11'],
					['Expenses in total', '=SUM(B7:B11)', '=SUM(C7:C11)', '=SUM(D7:D11)'],
					[],
					['Share to put aside', '10%'],
					['That is', '=B4*B14'],
					['Free after that', '=B4-B12-B15'],
				],
			},
			{
				path: 'How it works.md',
				text: `# How the budget works

The sheet [Budget](Budget.json) adds up by itself.

- Write your own amounts over the ones that are there.
- “Share to put aside” is a percentage. Change 10% to 5%, and the lines below follow.
- For a new kind of expense, insert a row between two others. The totals then include it.
- For the next month, duplicate the sheet in the Explorer.
`,
			},
		],
	},
	novel: {
		name: 'My novel',
		files: [
			{
				path: 'Outline.md',
				text: `# The lighthouse

## Part one: the letter

- Mara finds a letter in a book from the library. → [Chapter 1](<Chapters/01 The letter.md>)
- She takes the last ferry. → [Chapter 2](<Chapters/02 The ferry.md>)

## Part two: the island

- Nobody admits to having written it.
- Jonas knows more than he says.

## Open questions

- [ ] Why was the light switched off?
- [ ] Who keeps the key?
`,
			},
			{
				path: 'Chapters/01 The letter.md',
				text: `# 1. The letter

The book had not been borrowed for eleven years, and the letter in it was dated yesterday.

`,
			},
			{
				path: 'Chapters/02 The ferry.md',
				text: `# 2. The ferry

“You are the only one tonight,” said the man at the rail.

`,
			},
			{
				path: 'Characters/Mara.json',
				fields: [
					['Name', 'Mara Lind'],
					['Age', 34],
					['Work', 'Restores old books'],
					['Wants', 'To know who wrote the letter'],
					['Afraid of', 'Deep water'],
					['Notes', 'Counts stairs without noticing. Never says that she is cold, but always sits beside the stove.'],
				],
			},
			{
				path: 'Characters/Jonas.json',
				fields: [
					['Name', 'Jonas Vik'],
					['Age', 61],
					['Work', 'The last lighthouse keeper'],
					['Wants', 'To be left alone'],
					['Afraid of', 'Being asked about the winter of the storm'],
				],
			},
		],
	},
};
