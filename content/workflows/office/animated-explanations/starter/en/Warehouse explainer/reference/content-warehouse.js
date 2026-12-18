// A finished example to compare with, after prompt 1 of prompts.md. Your own result will be
// worded differently; the stations, the order and the numbers should match.
// To look at it, copy this file over explainer/content.js (keep a copy of yours first).
window.EXPLAINER = {
	language: 'en',
	title: 'How a pallet moves through our warehouse',
	subtitle: 'Lindenhof Outdoor, central warehouse (fictional example)',

	stations: [
		{ id: 'receiving', label: 'Receiving', icon: 'assets/truck.svg', look: 'dock' },
		{ id: 'storage', label: 'Storage', icon: 'assets/shelf.svg', look: 'racks' },
		{ id: 'picking', label: 'Picking', icon: 'assets/picking.svg', look: 'table' },
		{ id: 'dispatch', label: 'Dispatch', icon: 'assets/truck.svg', look: 'dock' },
	],

	sequence: ['receiving', 'storage', 'picking', 'dispatch'],

	token: { icon: 'assets/pallet.svg' },

	steps: [
		{
			station: 'receiving',
			action: 'unload',
			title: 'A truck delivers 12 pallets at dock 2',
			text: 'Trucks arrive between 07:00 and 10:00. The team scans the delivery note against the purchase order.',
			seconds: 12,
		},
		{
			station: 'receiving',
			action: 'inspect',
			title: 'Each pallet is checked and labelled',
			text: 'Count the cartons, look for damage, stick on a storage label with a barcode. Damaged pallets go to clarification.',
			seconds: 10,
		},
		{
			station: 'storage',
			action: 'store',
			title: 'A forklift puts the pallet into a rack',
			text: 'The hand scanner proposes a free place. The driver scans the place label to confirm.',
			seconds: 11,
		},
		{
			station: 'storage',
			action: 'locate',
			title: 'Every carton now has an address',
			text: 'Stock is booked to its rack place, one of 1,440. Nobody has to search for anything.',
			seconds: 8,
		},
		{
			station: 'picking',
			action: 'retrieve',
			title: 'An order arrives and is printed as a picking list',
			text: 'About 380 orders a day. The list is sorted by the walking route through the aisles.',
			seconds: 12,
		},
		{
			station: 'picking',
			action: 'pack',
			title: 'The picker scans every item into the parcel',
			text: 'A wrong item beeps at once, at the picking table, not later at the customer.',
			seconds: 8,
		},
		{
			station: 'dispatch',
			action: 'label',
			title: 'The parcel is weighed and labelled',
			text: 'Weight and size choose the carrier. The shipping label prints automatically.',
			seconds: 7,
		},
		{
			station: 'dispatch',
			action: 'depart',
			title: 'The carrier collects at 16:00',
			text: 'Orders placed by 15:00 are packed by 15:30, so they still leave the same day.',
			seconds: 8,
		},
	],

	videoName: 'warehouse-explainer',
};
