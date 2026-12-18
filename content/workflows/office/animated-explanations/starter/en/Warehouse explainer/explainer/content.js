// What the explanation says. preview.html reads this file; change it, save, reload the browser.
// This is a placeholder that shows how the file works: three stations, four steps.
window.EXPLAINER = {
	language: 'en',
	title: 'Your explanation goes here',
	subtitle: 'A placeholder: ask Copilot to fill this file from README.md',

	// The stations, in the order they are drawn. "id" is a short name the steps refer to,
	// "label" is what the viewer reads, "icon" is a picture from assets/,
	// "look" is the furniture in the space view: "dock", "racks", "table" or "floor".
	// An optional "place: [x, z]" puts a station anywhere in the space view (metres).
	stations: [
		{ id: 'start', label: 'Start', icon: 'assets/truck.svg', look: 'dock' },
		{ id: 'middle', label: 'Middle', icon: 'assets/shelf.svg', look: 'racks' },
		{ id: 'end', label: 'End', icon: 'assets/check.svg', look: 'table' },
	],

	// The order the steps must follow; the Check button holds them to it.
	sequence: ['start', 'middle', 'end'],

	// What moves from station to station: an icon for the process view.
	token: { icon: 'assets/pallet.svg' },

	// The steps, one per click or per autoplay pause. "seconds" is how long autoplay waits.
	// An optional "action" picks the movement in the space view: unload, inspect, store, locate,
	// retrieve, pack, label, depart, move or stay. Without it, each station plays its usual one.
	steps: [
		{
			station: 'start',
			title: 'Something arrives at the start',
			text: 'Each step has a title and a short text.',
			seconds: 12,
		},
		{
			station: 'middle',
			title: 'It moves to the middle',
			text: 'The token and the pallet move to the station the step names.',
			seconds: 11,
		},
		{
			station: 'middle',
			title: 'It stays a moment',
			text: 'Two steps at one station keep the picture still and change the words.',
			seconds: 6,
		},
		{
			station: 'end',
			title: 'It reaches the end',
			text: 'Press Check to test the order, the labels and the reading time.',
			seconds: 12,
		},
	],

	// The name of a recorded video file, without the ending.
	videoName: 'explanation',
};
