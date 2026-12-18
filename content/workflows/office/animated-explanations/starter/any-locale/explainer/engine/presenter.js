// The presenter: steps, buttons, keys, autoplay, the checks and video recording.
// What the explanation says lives in explainer/content.js; this file never needs to change.
(() => {
	const WORDS = {
		process: 'Process',
		space: 'Space',
		back: 'Back',
		next: 'Next',
		play: 'Play',
		pause: 'Pause',
		step: 'Step',
		of: 'of',
		check: 'Check',
		checkHeading: 'Checks',
		close: 'Close',
		record: 'Record video',
		recordStop: 'Stop recording',
		recordHint: "This browser cannot record itself. Use your computer's screen recording instead (see README.md).",
		recordWebm: "Saved as WebM. If PowerPoint will not play it, record with your computer's screen recording instead.",
		noSpace: 'The space view is not available:',
		checks: {
			stations: 'Every step names a station that exists',
			unknownStation: 'Step {step} names a station that does not exist: {station}',
			sequence: 'The steps follow the order {order}',
			outOfOrder: 'Step {step} goes back to {station} after a later station',
			missing: 'No step shows the station {station}',
			labelsFit: 'Every station label fits its box',
			labelTooLong: 'The label \u201c{label}\u201d does not fit its box: shorten it',
			labelsReadable: 'Station labels are at least {min} px high on this screen',
			labelTooSmall: 'Labels are only {px} px high on this screen: make the window larger or --label-size bigger',
			reading: 'Every step stays long enough to read',
			tooFast: 'Step {step} has {words} words for {seconds} s: give it at least {need} s, or shorten the text',
			local: 'Everything comes from this folder; nothing is loaded from the internet',
			remote: 'content.js names an internet address: {address}',
			icons: 'Every icon in assets/ loads',
			iconMissing: 'The icon {icon} does not load',
		},
	};
	// Shown when content.js itself cannot be read, so its own words are not available.
	const BROKEN_CONTENT = {
		en: 'explainer/content.js has a mistake, so there is nothing to show. Open it in the editor, where the mistake is underlined in red, or ask Copilot: “preview.html says explainer/content.js has a mistake. Find it and fix it.”',
		de: 'In explainer/content.js ist ein Fehler, deshalb ist nichts zu sehen. Öffnen Sie die Datei im Editor, dort ist der Fehler rot unterstrichen, oder bitten Sie Copilot: „preview.html meldet einen Fehler in explainer/content.js. Finde und behebe ihn.“',
		ru: 'В explainer/content.js ошибка, поэтому показать нечего. Откройте файл в редакторе, ошибка там подчёркнута красным, или попросите Copilot: «В preview.html сообщение об ошибке в explainer/content.js. Найди и исправь её.»',
	};
	const MIN_LABEL_PX = 12;
	const WORDS_PER_SECOND = 3;
	const $ = (id) => document.getElementById(id);

	function fill(template, values) {
		return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
	}

	function showProblem(text) {
		const box = $('problem');
		box.textContent = text;
		box.hidden = false;
	}

	function start() {
		const content = window.EXPLAINER;
		if (!content || !Array.isArray(content.steps) || !Array.isArray(content.stations)) {
			const language = navigator.language.slice(0, 2);
			showProblem(`${BROKEN_CONTENT[language] ?? BROKEN_CONTENT.en} ${window.CONTENT_ERROR ?? ''}`.trim());
			return;
		}
		const words = { ...WORDS, ...content.words, checks: { ...WORDS.checks, ...content.words?.checks } };
		const steps = content.steps;
		const params = new URLSearchParams(location.search);

		document.documentElement.lang = content.language || 'en';
		document.title = content.title;
		$('title').textContent = content.title;
		$('subtitle').textContent = content.subtitle || '';
		$('tab-process').textContent = words.process;
		$('tab-space').textContent = words.space;
		$('back').textContent = words.back;
		$('next').textContent = words.next;
		$('check').textContent = words.check;
		$('record').textContent = words.record;
		$('check-heading').textContent = words.checkHeading;
		$('check-close').textContent = words.close;

		const process = window.ProcessView.create($('view-process'), content);
		let space = null;
		let view = 'process';
		let index = Math.min(Math.max(0, Number(params.get('step') || 1) - 1), steps.length - 1);
		let timer = 0;
		let recorder = null;

		function selectView(name) {
			view = name;
			if (name === 'space' && !space) {
				space = window.SpaceView.create($('view-space'), content);
				if (!space.available) {
					showProblem(`${words.noSpace} ${space.reason}.`);
					view = 'process';
				} else {
					space.show(index, { animate: false });
				}
			}
			$('view-process').hidden = view !== 'process';
			$('view-space').hidden = view !== 'space';
			$('tab-process').setAttribute('aria-selected', String(view === 'process'));
			$('tab-space').setAttribute('aria-selected', String(view === 'space'));
			if (view === 'space') space.resize();
		}

		function go(to, { animate = true } = {}) {
			index = Math.min(Math.max(0, to), steps.length - 1);
			const step = steps[index];
			$('caption-count').textContent = `${words.step} ${index + 1} ${words.of} ${steps.length}`;
			$('caption-title').textContent = step.title;
			$('caption-text').textContent = step.text || '';
			$('back').disabled = index === 0;
			$('next').disabled = index === steps.length - 1;
			process.show(index);
			if (space?.available) space.show(index, { animate });
		}

		function secondsOf(step) {
			return Number(step.seconds) > 0 ? Number(step.seconds) : 5;
		}

		function playing() {
			return timer !== 0;
		}

		function pause() {
			clearTimeout(timer);
			timer = 0;
			$('play').textContent = words.play;
		}

		function play({ onEnd } = {}) {
			$('play').textContent = words.pause;
			const tick = () => {
				if (index >= steps.length - 1) {
					pause();
					onEnd?.();
					return;
				}
				go(index + 1);
				timer = setTimeout(tick, secondsOf(steps[index]) * 1000);
			};
			timer = setTimeout(tick, secondsOf(steps[index]) * 1000);
		}

		function runChecks() {
			const results = [];
			const ids = new Set(content.stations.map((station) => station.id));
			const unknown = steps.flatMap((step, i) =>
				ids.has(step.station) ? [] : [fill(words.checks.unknownStation, { step: i + 1, station: step.station })],
			);
			results.push({ ok: unknown.length === 0, text: words.checks.stations, problems: unknown });

			const order = content.sequence || content.stations.map((station) => station.id);
			const sequenceProblems = [];
			let reached = 0;
			steps.forEach((step, i) => {
				const at = order.indexOf(step.station);
				if (at < 0) return;
				if (at < reached) sequenceProblems.push(fill(words.checks.outOfOrder, { step: i + 1, station: step.station }));
				reached = Math.max(reached, at);
			});
			for (const id of order) {
				if (!steps.some((step) => step.station === id)) {
					sequenceProblems.push(fill(words.checks.missing, { station: id }));
				}
			}
			results.push({
				ok: sequenceProblems.length === 0,
				text: fill(words.checks.sequence, { order: order.join(' \u2192 ') }),
				problems: sequenceProblems,
			});

			const shownView = view;
			selectView('process');
			const labels = process.measureLabels();
			selectView(shownView);
			const tooLong = labels.filter((label) => !label.fits);
			results.push({
				ok: tooLong.length === 0,
				text: words.checks.labelsFit,
				problems: tooLong.map((label) => fill(words.checks.labelTooLong, { label: label.label })),
			});
			const smallest = Math.min(...labels.map((label) => label.pixels));
			results.push({
				ok: smallest >= MIN_LABEL_PX,
				text: fill(words.checks.labelsReadable, { min: MIN_LABEL_PX }),
				problems: smallest >= MIN_LABEL_PX ? [] : [fill(words.checks.labelTooSmall, { px: smallest.toFixed(1) })],
			});

			const tooFast = steps.flatMap((step, i) => {
				const count = `${step.title} ${step.text || ''}`.trim().split(/\s+/).length;
				const need = Math.ceil(count / WORDS_PER_SECOND);
				return secondsOf(step) >= need
					? []
					: [fill(words.checks.tooFast, { step: i + 1, words: count, seconds: secondsOf(step), need })];
			});
			results.push({ ok: tooFast.length === 0, text: words.checks.reading, problems: tooFast });

			const addresses = JSON.stringify(content).match(/https?:\/\/[^"\s]+/g) || [];
			results.push({
				ok: addresses.length === 0,
				text: words.checks.local,
				problems: addresses.map((address) => fill(words.checks.remote, { address })),
			});

			const icons = [...new Set([content.token?.icon, ...content.stations.map((station) => station.icon)])].filter(
				Boolean,
			);
			return Promise.all(
				icons.map(
					(icon) =>
						new Promise((resolve) => {
							const image = new Image();
							image.onload = () => resolve(null);
							image.onerror = () => resolve(fill(words.checks.iconMissing, { icon }));
							image.src = icon;
						}),
				),
			).then((missing) => {
				const problems = missing.filter(Boolean);
				results.push({ ok: problems.length === 0, text: words.checks.icons, problems });
				return results;
			});
		}

		function showChecks() {
			runChecks().then((results) => {
				const list = $('check-list');
				list.replaceChildren();
				for (const result of results) {
					const lines = result.ok ? [result.text] : result.problems;
					for (const line of lines) {
						const item = document.createElement('li');
						item.className = result.ok ? 'ok' : 'problem';
						item.textContent = line;
						list.appendChild(item);
					}
				}
				document.body.dataset.checks = results.every((result) => result.ok) ? 'ok' : 'problems';
				$('check-dialog').showModal();
			});
		}

		function setRecording(on) {
			document.body.classList.toggle('is-recording', on);
			if (space?.available) space.resize();
		}

		function pickVideoType() {
			const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
			return types.find((type) => window.MediaRecorder?.isTypeSupported(type)) || '';
		}

		async function recordVideo() {
			if (recorder) {
				recorder.stop();
				return;
			}
			if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
				showProblem(words.recordHint);
				return;
			}
			let stream;
			try {
				stream = await navigator.mediaDevices.getDisplayMedia({
					video: { displaySurface: 'browser', frameRate: 30 },
					audio: false,
					preferCurrentTab: true,
				});
			} catch {
				return;
			}
			const type = pickVideoType();
			const chunks = [];
			recorder = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6_000_000 } : undefined);
			recorder.ondataavailable = (event) => {
				if (event.data.size > 0) chunks.push(event.data);
			};
			recorder.onstop = () => {
				for (const track of stream.getTracks()) track.stop();
				const mime = recorder.mimeType || type || 'video/webm';
				const extension = mime.includes('mp4') ? 'mp4' : 'webm';
				const link = document.createElement('a');
				link.href = URL.createObjectURL(new Blob(chunks, { type: mime }));
				link.download = `${content.videoName || 'explanation'}.${extension}`;
				link.click();
				if (extension === 'webm') showProblem(words.recordWebm);
				document.body.dataset.recorded = extension;
				recorder = null;
				pause();
				setRecording(false);
				$('record').textContent = words.record;
			};
			stream.getVideoTracks()[0].addEventListener('ended', () => recorder?.stop());
			$('record').textContent = words.recordStop;
			setRecording(true);
			go(0, { animate: false });
			recorder.start(1000);
			setTimeout(() => {
				play({ onEnd: () => setTimeout(() => recorder?.stop(), 1500) });
			}, 1000);
		}

		$('tab-process').addEventListener('click', () => selectView('process'));
		$('tab-space').addEventListener('click', () => selectView('space'));
		$('back').addEventListener('click', () => {
			pause();
			go(index - 1);
		});
		$('next').addEventListener('click', () => {
			pause();
			go(index + 1);
		});
		$('play').addEventListener('click', () => {
			if (playing()) pause();
			else {
				if (index === steps.length - 1) go(0, { animate: false });
				play();
			}
		});
		$('check').addEventListener('click', showChecks);
		$('record').addEventListener('click', recordVideo);
		document.addEventListener('keydown', (event) => {
			if (event.target instanceof HTMLButtonElement && (event.key === ' ' || event.key === 'Enter')) return;
			if ($('check-dialog').open) return;
			if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'PageDown') {
				event.preventDefault();
				pause();
				go(index + 1);
			} else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
				pause();
				go(index - 1);
			} else if (event.key === 'p') {
				$('play').click();
			} else if (event.key === '1') {
				selectView('process');
			} else if (event.key === '2') {
				selectView('space');
			} else if (event.key === 'c') {
				showChecks();
			} else if (event.key === 'r') {
				setRecording(!document.body.classList.contains('is-recording'));
			} else if (event.key === 'f') {
				if (document.fullscreenElement) document.exitFullscreen();
				else document.documentElement.requestFullscreen?.();
			} else if (event.key === 'Escape') {
				setRecording(false);
			}
		});

		selectView(params.get('view') === 'space' ? 'space' : 'process');
		go(index, { animate: false });
		$('play').textContent = words.play;
		if (params.has('record')) setRecording(true);
		if (params.has('play')) play();
		document.body.dataset.ready = 'true';
	}

	start();
})();
