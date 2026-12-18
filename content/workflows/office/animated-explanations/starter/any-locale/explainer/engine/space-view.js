// The space view: the same stations as a small 3D hall, drawn with Three.js (engine/three.min.js).
// Each step plays a movement ("action" in content.js): a truck arrives, a forklift stores the
// pallet, a parcel is packed and leaves. Drag to look around, use the wheel to zoom;
// "Reset view" or the next step brings the camera back.
(() => {
	const SPACING = 7;
	const COLOURS = {
		floor: 0xe9e6df,
		zone: 0xd6dbe3,
		active: 0x1f6fd1,
		done: 0x2e8b57,
		path: 0x1f6fd1,
		pathDone: 0x9aa3ad,
		wood: 0xb7791f,
		box: 0xc8a165,
		fork: 0xe0a100,
		truck: 0xf2f2f2,
		cab: 0x3b5b7a,
		marker: 0xff8a00,
	};
	const ACTIONS = ['unload', 'inspect', 'store', 'locate', 'retrieve', 'pack', 'label', 'depart', 'move', 'stay'];
	const DEFAULT_ACTIONS = {
		dockIn: ['unload', 'inspect'],
		dockOut: ['label', 'depart'],
		racks: ['store', 'locate'],
		table: ['retrieve', 'pack'],
		floor: ['move'],
	};
	const FORK_REACH = 1.35;
	const TRUCK_BED = 0.5;
	const LABEL_TEXT_SHARE = 0.46;
	const LABEL_HEIGHT = 0.06;
	const SPEED = 4.5;

	const clone = (value) => JSON.parse(JSON.stringify(value));
	const lerp = (a, b, t) => a + (b - a) * t;
	const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
	function lerpAngle(a, b, t) {
		const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
		return a + d * t;
	}

	function labelSprite(THREE, text) {
		const canvas = document.createElement('canvas');
		canvas.width = 1024;
		canvas.height = 192;
		const g = canvas.getContext('2d');
		g.font = "600 88px 'Segoe UI', system-ui, sans-serif";
		const textWidth = g.measureText(text).width;
		g.fillStyle = 'rgba(255,255,255,0.92)';
		g.beginPath();
		g.roundRect(8, 8, 1008, 176, 36);
		g.fill();
		g.fillStyle = '#1d232b';
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.fillText(text, 512, 100, 960);
		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		const sprite = new THREE.Sprite(
			new THREE.SpriteMaterial({ map: texture, depthTest: false, sizeAttenuation: false }),
		);
		sprite.scale.set(LABEL_HEIGHT * (1024 / 192), LABEL_HEIGHT, 1);
		sprite.renderOrder = 10;
		sprite.userData = { text, squeezed: textWidth > 960 };
		return sprite;
	}

	function box(THREE, w, h, d, colour, options = {}) {
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(w, h, d),
			new THREE.MeshStandardMaterial({ color: colour, ...options }),
		);
		mesh.castShadow = true;
		return mesh;
	}

	// The rack slot our pallet goes into, relative to the storage station.
	const SLOT = { x: -1.6, y: 1.44, z: -0.6 };

	function furniture(THREE, look, role) {
		const group = new THREE.Group();
		if (look === 'dock') {
			for (const x of [-1.5, 1.5]) {
				const post = box(THREE, 0.2, 3, 0.2, 0x8a8f98);
				post.position.set(x, 1.5, -3);
				group.add(post);
			}
			const lintel = box(THREE, 3.2, 0.25, 0.2, 0x8a8f98);
			lintel.position.set(0, 3, -3);
			group.add(lintel);
			if (role === 'out') {
				const scale = box(THREE, 1, 0.8, 1, 0x6b7280);
				scale.position.set(1.8, 0.4, 1.2);
				group.add(scale);
			}
		} else if (look === 'racks') {
			for (const x of [-1.6, 1.6]) {
				[0.3, 1.4, 2.5].forEach((y, level) => {
					const shelf = box(THREE, 1.4, 0.08, 3.6, 0x2f4858);
					shelf.position.set(x, y, -0.6);
					group.add(shelf);
					[-2.2, -0.6, 0.6].forEach((z, slot) => {
						const isOurSlot = x === SLOT.x && level === 1 && z === SLOT.z;
						if (isOurSlot || (level + slot + (x > 0 ? 1 : 0)) % 3 === 0) return;
						const carton = box(THREE, 1, 0.7, 0.9, COLOURS.box);
						carton.position.set(x, y + 0.39, z);
						group.add(carton);
					});
				});
				for (const z of [-2.4, 1.2]) {
					const post = box(THREE, 0.1, 3.4, 0.1, 0xd97706);
					post.position.set(x + (x < 0 ? -0.7 : 0.7), 1.7, z);
					group.add(post);
				}
			}
		} else if (look === 'table') {
			const top = box(THREE, 3, 0.12, 1.4, 0x8a8f98);
			top.position.set(0, 1, -1.4);
			group.add(top);
			for (const [x, z] of [
				[-1.3, -2],
				[1.3, -2],
				[-1.3, -0.8],
				[1.3, -0.8],
			]) {
				const leg = box(THREE, 0.1, 1, 0.1, 0x555b63);
				leg.position.set(x, 0.5, z);
				group.add(leg);
			}
		}
		return group;
	}

	function makePallet(THREE) {
		const group = new THREE.Group();
		const base = box(THREE, 1.2, 0.15, 1, COLOURS.wood);
		base.position.y = 0.08;
		group.add(base);
		let top = null;
		for (const [x, y, z] of [
			[-0.3, 0.43, -0.25],
			[0.3, 0.43, -0.25],
			[-0.3, 0.43, 0.25],
			[0.3, 0.43, 0.25],
			[0, 0.98, 0],
		]) {
			const carton = box(THREE, 0.55, 0.55, 0.48, COLOURS.box);
			carton.position.set(x, y, z);
			group.add(carton);
			top = carton;
		}
		group.userData.top = top;
		return group;
	}

	function makeForklift(THREE) {
		const group = new THREE.Group();
		const body = box(THREE, 1.1, 0.9, 1.6, COLOURS.fork);
		body.position.set(0, 0.65, 0.35);
		const roof = box(THREE, 1.1, 0.08, 0.9, 0x333333);
		roof.position.set(0, 2.05, 0.45);
		group.add(body, roof);
		for (const x of [-0.5, 0.5]) {
			const pillar = box(THREE, 0.08, 1.2, 0.08, 0x333333);
			pillar.position.set(x, 1.45, 0.05);
			const mast = box(THREE, 0.1, 2.6, 0.1, 0x444444);
			mast.position.set(x * 0.8, 1.3, -0.55);
			group.add(pillar, mast);
		}
		const forks = new THREE.Group();
		for (const x of [-0.3, 0.3]) {
			const tine = box(THREE, 0.12, 0.05, 1.1, 0x444444);
			tine.position.set(x, 0, -1.15);
			forks.add(tine);
		}
		group.add(forks);
		group.userData.forks = forks;
		return group;
	}

	function makeTruck(THREE) {
		const group = new THREE.Group();
		const parts = [
			[2.2, 0.12, 4.4, 0, TRUCK_BED - 0.06, -2.2, 0x666666],
			[0.08, 2.2, 4.4, -1.06, TRUCK_BED + 1.1, -2.2, COLOURS.truck],
			[0.08, 2.2, 4.4, 1.06, TRUCK_BED + 1.1, -2.2, COLOURS.truck],
			[2.2, 0.08, 4.4, 0, TRUCK_BED + 2.2, -2.2, COLOURS.truck],
			[2.2, 2.2, 0.08, 0, TRUCK_BED + 1.1, -4.4, COLOURS.truck],
			[2.2, 1.8, 1.4, 0, 1.2, -5.2, COLOURS.cab],
		];
		for (const [w, h, d, x, y, z, colour] of parts) {
			const part = box(THREE, w, h, d, colour);
			part.position.set(x, y, z);
			group.add(part);
		}
		for (const x of [-1, 1]) {
			for (const z of [-0.8, -3.6, -5.2]) {
				const wheel = new THREE.Mesh(
					new THREE.CylinderGeometry(0.42, 0.42, 0.3, 20),
					new THREE.MeshStandardMaterial({ color: 0x222222 }),
				);
				wheel.rotation.z = Math.PI / 2;
				wheel.position.set(x * 1.15, 0.42, z);
				group.add(wheel);
			}
		}
		return group;
	}

	function create(container, content) {
		const THREE = window.THREE;
		if (!THREE) return { available: false, reason: 'noEngine' };
		let renderer;
		try {
			renderer = new THREE.WebGLRenderer({ antialias: true });
		} catch {
			return { available: false, reason: 'noWebGL' };
		}
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		renderer.shadowMap.enabled = true;
		container.appendChild(renderer.domElement);
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

		const scene = new THREE.Scene();
		scene.background = new THREE.Color(0xf6f4ef);
		const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
		scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 1.6));
		const sun = new THREE.DirectionalLight(0xffffff, 2);
		sun.position.set(8, 16, 10);
		sun.castShadow = true;
		sun.shadow.mapSize.set(2048, 2048);
		Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 30, bottom: -30 });
		scene.add(sun);

		const stations = content.stations;
		const steps = content.steps;
		const order = content.sequence || stations.map((station) => station.id);
		const offset = ((stations.length - 1) * SPACING) / 2;
		const spots = new Map();
		const zones = new Map();
		const labels = new Map();
		const trucks = new Map();
		const firstDock = stations.find((station) => station.look === 'dock')?.id;
		stations.forEach((station, i) => {
			const x = Array.isArray(station.place) ? station.place[0] : i * SPACING - offset;
			const z = Array.isArray(station.place) ? station.place[1] : 0;
			spots.set(station.id, { x, z });
			const zone = new THREE.Mesh(
				new THREE.BoxGeometry(5.6, 0.06, 6),
				new THREE.MeshStandardMaterial({ color: COLOURS.zone }),
			);
			zone.position.set(x, 0.03, z);
			zone.receiveShadow = true;
			const role = station.id === firstDock ? 'in' : 'out';
			const things = furniture(THREE, station.look, role);
			things.position.set(x, 0, z);
			const label = labelSprite(THREE, station.label);
			label.position.set(x, 4, z);
			scene.add(zone, things, label);
			zones.set(station.id, zone);
			labels.set(station.id, label);
			if (station.look === 'dock') {
				const truck = makeTruck(THREE);
				scene.add(truck);
				trucks.set(station.id, truck);
			}
		});
		const centre = [...spots.values()].reduce((sum, spot) => ({ x: sum.x + spot.x, z: sum.z + spot.z }), {
			x: 0,
			z: 0,
		});
		const floor = new THREE.Mesh(
			new THREE.PlaneGeometry(220, 220),
			new THREE.MeshStandardMaterial({ color: COLOURS.floor }),
		);
		floor.rotation.x = -Math.PI / 2;
		floor.position.set(centre.x / stations.length, 0, centre.z / stations.length);
		floor.receiveShadow = true;
		scene.add(floor);

		const pallet = makePallet(THREE);
		const forklift = makeForklift(THREE);
		const parcel = box(THREE, 0.5, 0.4, 0.5, COLOURS.box);
		const parcelLabel = box(THREE, 0.3, 0.02, 0.2, 0xffffff);
		parcelLabel.position.y = 0.21;
		parcel.add(parcelLabel);
		const marker = new THREE.Mesh(
			new THREE.BoxGeometry(1.5, 1.35, 1.3),
			new THREE.MeshBasicMaterial({ color: COLOURS.marker, wireframe: true }),
		);
		const scan = new THREE.Mesh(
			new THREE.RingGeometry(0.9, 1.05, 48),
			new THREE.MeshBasicMaterial({ color: COLOURS.marker, side: THREE.DoubleSide, transparent: true }),
		);
		scan.rotation.x = -Math.PI / 2;
		scene.add(pallet, forklift, parcel, marker, scan);

		// --- Where things are: one plain object per moment, so any step can be shown at once. ---

		const spotOf = (id) => spots.get(id) ?? { x: 0, z: 0 };
		const truckParked = (id) => ({ x: spotOf(id).x, z: spotOf(id).z - 3.1 });
		const truckAway = (id) => ({ x: spotOf(id).x, z: spotOf(id).z - 26 });
		const forward = (rot) => ({ x: -Math.sin(rot), z: -Math.cos(rot) });
		const headingTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));

		function holderPosition(state, holder, inTruck) {
			if (holder === 'fork') {
				const f = state.fork;
				const dir = forward(f.rot);
				return { x: f.x + dir.x * FORK_REACH, y: f.lift, z: f.z + dir.z * FORK_REACH };
			}
			if (holder?.startsWith('truck:')) {
				const truck = state.trucks[holder.slice(6)];
				return { x: truck.x + inTruck.x, y: TRUCK_BED + inTruck.y, z: truck.z + inTruck.z };
			}
			return null;
		}
		const palletPosition = (state) =>
			holderPosition(state, state.pallet.holder, { x: 0, y: 0, z: -1.4 }) ?? state.pallet;
		const parcelPosition = (state) =>
			holderPosition(state, state.parcel.holder, { x: 0.6, y: 0, z: -0.9 }) ?? state.parcel;

		function initialState() {
			const state = {
				fork: { x: 0, z: 0, rot: 0, lift: 0.15 },
				pallet: { x: 0, y: 0, z: 0, rot: 0, holder: null, top: true, access: null },
				parcel: { x: 0, y: 0, z: 0, holder: null, shown: false, label: false },
				trucks: {},
				marker: false,
				scan: false,
			};
			for (const id of trucks.keys()) state.trucks[id] = truckParked(id);
			const first = steps[0];
			const start = spotOf(first?.station ?? stations[0]?.id);
			state.fork = { x: start.x + 2.6, z: start.z + 4, rot: 0, lift: 0.15 };
			if (actionOf(0) === 'unload' && trucks.has(first.station)) {
				state.trucks[first.station] = truckAway(first.station);
				state.pallet.holder = `truck:${first.station}`;
			} else {
				Object.assign(state.pallet, { x: start.x, y: 0, z: start.z + 1.6 });
			}
			return state;
		}

		function actionOf(index) {
			const step = steps[index];
			if (!step) return 'stay';
			if (step.action) return step.action;
			const station = stations.find((s) => s.id === step.station);
			const visitsBefore = steps.slice(0, index).filter((s) => s.station === step.station).length;
			let kind = station?.look ?? 'floor';
			if (kind === 'dock') kind = order.indexOf(step.station) === 0 ? 'dockIn' : 'dockOut';
			return (DEFAULT_ACTIONS[kind] ?? DEFAULT_ACTIONS.floor)[visitsBefore] ?? 'stay';
		}

		// A builder records segments: each one moves from the last state to a new one.
		function builder(start) {
			const b = { state: clone(start), segments: [], path: [], focus: null, distance: 15, pitch: 0.55, yaw: -0.35 };
			b.push = (seconds, lead, change) => {
				const from = clone(b.state);
				change(b.state);
				b.segments.push({ seconds, lead, from, to: clone(b.state) });
			};
			b.turn = (rot) => {
				if (Math.abs(Math.atan2(Math.sin(rot - b.state.fork.rot), Math.cos(rot - b.state.fork.rot))) < 0.05) return;
				b.push(0.35, 'fork', (s) => {
					s.fork.rot = rot;
				});
			};
			b.drive = (to, { backwards = false } = {}) => {
				const from = { x: b.state.fork.x, z: b.state.fork.z };
				const distance = Math.hypot(to.x - from.x, to.z - from.z);
				if (distance < 0.05) return;
				if (!backwards) b.turn(headingTo(from, to));
				b.path.push([from.x, from.z], [to.x, to.z]);
				b.push(Math.max(0.5, distance / SPEED), 'fork', (s) => {
					s.fork.x = to.x;
					s.fork.z = to.z;
				});
			};
			b.lift = (y) => {
				if (Math.abs(y - b.state.fork.lift) < 0.05) return;
				b.push(0.45, 'fork', (s) => {
					s.fork.lift = y;
				});
			};
			b.standFor = (target, rot) => {
				const dir = forward(rot);
				return { x: target.x - dir.x * FORK_REACH, z: target.z - dir.z * FORK_REACH };
			};
			b.pickPallet = () => {
				const where = palletPosition(b.state);
				const access = b.state.pallet.access ?? { rot: 0, ...b.standFor(where, 0) };
				const back = access.back ?? 2.2;
				const before = { x: access.x - forward(access.rot).x * back, z: access.z - forward(access.rot).z * back };
				b.lift(0.15);
				if (access.via) b.drive(access.via);
				b.drive(before);
				b.turn(access.rot);
				b.lift(where.y + 0.02);
				b.drive({ x: access.x, z: access.z });
				b.push(0.15, 'fork', (s) => {
					s.pallet.holder = 'fork';
					s.pallet.access = null;
				});
				b.drive(before, { backwards: true });
				b.lift(0.15);
				if (access.via) b.drive(access.via);
			};
			b.setPallet = (target, rot) => {
				const stand = b.standFor(target, rot);
				const before = { x: stand.x - forward(rot).x * 2.2, z: stand.z - forward(rot).z * 2.2 };
				b.drive(before);
				b.turn(rot);
				b.lift(target.y + 0.02);
				b.drive(stand);
				b.push(0.2, 'fork', (s) => {
					s.fork.lift = target.y;
				});
				b.push(0.15, 'fork', (s) => {
					Object.assign(s.pallet, {
						x: target.x,
						y: target.y,
						z: target.z,
						rot,
						holder: null,
						access: { ...stand, rot },
					});
				});
				b.drive(before, { backwards: true });
				b.lift(0.15);
			};
			b.carryPalletTo = (target) => {
				if (b.state.pallet.holder !== 'fork') b.pickPallet();
				b.setPallet(target, 0);
			};
			b.moveParcel = (target, holder = null) => {
				const from = parcelPosition(b.state);
				const high = Math.max(from.y, target.y) + 0.8;
				b.path.push([from.x, from.z], [target.x, target.z]);
				b.push(0.4, 'parcel', (s) => {
					Object.assign(s.parcel, { ...from, y: high, holder: null });
				});
				b.push(Math.max(0.8, Math.hypot(target.x - from.x, target.z - from.z) / SPEED), 'parcel', (s) => {
					Object.assign(s.parcel, { x: target.x, z: target.z });
				});
				b.push(0.4, 'parcel', (s) => {
					Object.assign(s.parcel, { y: target.y, holder });
				});
			};
			return b;
		}

		function choreograph(action, here, id, b) {
			const floorSpot = { x: here.x, y: 0, z: here.z + 1.6 };
			b.focus = { x: here.x, y: 1, z: here.z };
			if (action === 'unload') {
				const parked = truckParked(id);
				b.path.push([parked.x, parked.z - 22], [parked.x, parked.z]);
				b.push(2, `truck:${id}`, (state) => {
					state.trucks[id] = parked;
				});
				b.carryPalletTo(floorSpot);
				b.focus = { x: here.x, y: 0.6, z: here.z };
			} else if (action === 'inspect') {
				b.push(1.2, null, (state) => {
					state.scan = true;
				});
				const p = palletPosition(b.state);
				b.focus = { x: p.x, y: 0.6, z: p.z };
				b.distance = 11;
			} else if (action === 'store') {
				const slot = { x: here.x + SLOT.x, y: SLOT.y, z: here.z + SLOT.z };
				if (b.state.pallet.holder !== 'fork') b.pickPallet();
				const stand = b.standFor(slot, Math.PI / 2);
				const aisle = { x: stand.x + 0.7, z: here.z + 3.6 };
				b.drive(aisle);
				b.drive({ x: stand.x, z: stand.z });
				b.turn(Math.PI / 2);
				b.lift(slot.y + 0.02);
				b.push(0.2, 'fork', (state) => {
					state.fork.lift = slot.y;
				});
				b.push(0.15, 'fork', (state) => {
					Object.assign(state.pallet, {
						...slot,
						rot: Math.PI / 2,
						holder: null,
						access: { ...stand, rot: Math.PI / 2, back: 0.7, via: aisle },
					});
				});
				b.drive({ x: stand.x + 0.7, z: stand.z }, { backwards: true });
				b.lift(0.15);
				b.drive(aisle);
				b.drive({ x: here.x - 3.4, z: here.z + 3.4 });
				b.focus = { x: slot.x + 0.8, y: 1.4, z: slot.z };
				b.yaw = 0.25;
			} else if (action === 'locate') {
				b.push(1.2, null, (state) => {
					state.marker = true;
				});
				const p = palletPosition(b.state);
				b.focus = { x: p.x, y: p.y + 0.5, z: p.z };
				b.distance = 11;
				b.pitch = 0.45;
				b.yaw = 0.25;
			} else if (action === 'retrieve' || action === 'move') {
				b.push(0.01, null, (state) => {
					state.marker = false;
					state.scan = false;
				});
				b.carryPalletTo({ x: here.x, y: 0, z: here.z + 0.5 });
				b.focus = { x: here.x, y: 0.8, z: here.z };
			} else if (action === 'pack') {
				const p = palletPosition(b.state);
				b.push(0.01, null, (state) => {
					Object.assign(state.parcel, { x: p.x, y: p.y + 0.78, z: p.z, shown: true, holder: null });
					state.pallet.top = false;
				});
				b.moveParcel({ x: here.x, y: 1.06, z: here.z - 1.2 });
				b.focus = { x: here.x, y: 1, z: here.z - 0.6 };
				b.distance = 12;
			} else if (action === 'label') {
				const scale = { x: here.x + 1.8, y: 0.8, z: here.z + 1.2 };
				if (b.state.parcel.shown) b.moveParcel(scale);
				else b.carryPalletTo(floorSpot);
				b.push(0.6, null, (state) => {
					state.parcel.label = true;
				});
				b.focus = { x: scale.x, y: 1, z: scale.z };
				b.distance = 12;
			} else if (action === 'depart') {
				const parked = truckParked(id);
				if (b.state.parcel.shown) {
					b.moveParcel({ x: parked.x + 0.6, y: TRUCK_BED + 0.2, z: parked.z - 0.9 }, `truck:${id}`);
				} else if (trucks.has(id)) {
					b.setPallet({ x: parked.x, y: TRUCK_BED, z: parked.z - 1.4 }, 0);
					b.push(0.01, null, (state) => {
						state.pallet.holder = `truck:${id}`;
					});
				}
				if (trucks.has(id)) {
					const away = truckAway(id);
					b.path.push([parked.x, parked.z], [away.x, away.z]);
					b.push(2.2, `truck:${id}`, (state) => {
						state.trucks[id] = away;
					});
				}
				b.focus = { x: here.x, y: 1, z: here.z - 2 };
				b.distance = 17;
			}
		}

		const poses = [];
		const plans = [];
		let state = initialState();
		const start = clone(state);
		steps.forEach((step, index) => {
			const b = builder(state);
			const here = spotOf(step.station);
			const action = actionOf(index);
			b.push(0.01, null, (s) => {
				if (action !== 'inspect') s.scan = false;
				if (action !== 'locate') s.marker = false;
			});
			choreograph(action, here, step.station, b);
			plans.push({
				action,
				segments: b.segments,
				path: b.path,
				seconds: b.segments.reduce((sum, segment) => sum + segment.seconds, 0),
				framing: { focus: b.focus, distance: b.distance, pitch: b.pitch, yaw: b.yaw },
			});
			state = clone(b.state);
			poses.push(clone(state));
		});

		// --- Transport paths: a flat ribbon on the floor for each step's movements. ---

		const pathMeshes = plans.map((plan) => {
			const group = new THREE.Group();
			for (let i = 0; i + 1 < plan.path.length; i += 2) {
				const [ax, az] = plan.path[i];
				const [bx, bz] = plan.path[i + 1];
				const length = Math.hypot(bx - ax, bz - az);
				if (length < 0.2) continue;
				const strip = new THREE.Mesh(
					new THREE.PlaneGeometry(0.35, length),
					new THREE.MeshBasicMaterial({ color: COLOURS.path, transparent: true, opacity: 0.75 }),
				);
				strip.rotation.x = -Math.PI / 2;
				strip.rotation.z = Math.atan2(-(bx - ax), bz - az);
				strip.position.set((ax + bx) / 2, 0.08, (az + bz) / 2);
				group.add(strip);
			}
			group.visible = false;
			scene.add(group);
			return group;
		});

		function showPaths(index) {
			pathMeshes.forEach((group, i) => {
				group.visible = i <= index;
				for (const strip of group.children) {
					strip.material.color.setHex(i === index ? COLOURS.path : COLOURS.pathDone);
					strip.material.opacity = i === index ? 0.75 : 0.35;
				}
			});
		}

		// --- Putting a state on screen. ---

		function blend(a, b, t) {
			const s = clone(b);
			s.fork = {
				x: lerp(a.fork.x, b.fork.x, t),
				z: lerp(a.fork.z, b.fork.z, t),
				rot: lerpAngle(a.fork.rot, b.fork.rot, t),
				lift: lerp(a.fork.lift, b.fork.lift, t),
			};
			for (const id of Object.keys(b.trucks)) {
				s.trucks[id] = { x: lerp(a.trucks[id].x, b.trucks[id].x, t), z: lerp(a.trucks[id].z, b.trucks[id].z, t) };
			}
			for (const [key, position] of [
				['pallet', palletPosition],
				['parcel', parcelPosition],
			]) {
				const same = a[key].holder && a[key].holder === b[key].holder;
				if (same) {
					s[key].holder = b[key].holder;
				} else {
					const pa = position(a);
					const pb = position(b);
					Object.assign(s[key], {
						x: lerp(pa.x, pb.x, t),
						y: lerp(pa.y, pb.y, t),
						z: lerp(pa.z, pb.z, t),
						holder: null,
					});
				}
			}
			s.parcel.shown = t < 1 ? a.parcel.shown || b.parcel.shown : b.parcel.shown;
			return s;
		}

		function apply(s, now) {
			forklift.position.set(s.fork.x, 0, s.fork.z);
			forklift.rotation.y = s.fork.rot;
			forklift.userData.forks.position.y = s.fork.lift;
			const p = palletPosition(s);
			pallet.position.set(p.x, p.y, p.z);
			pallet.rotation.y = s.pallet.holder === 'fork' ? s.fork.rot : (s.pallet.rot ?? 0);
			pallet.userData.top.visible = s.pallet.top;
			const q = parcelPosition(s);
			parcel.position.set(q.x, q.y + 0.2, q.z);
			parcel.visible = s.parcel.shown;
			parcelLabel.visible = s.parcel.label;
			for (const [id, truck] of trucks) truck.position.set(s.trucks[id].x, 0, s.trucks[id].z);
			marker.visible = s.marker;
			marker.position.set(p.x, p.y + 0.62, p.z);
			scan.visible = s.scan;
			scan.position.set(p.x, 0.1, p.z);
			const pulse = 1 + 0.12 * Math.sin(now / 160);
			scan.scale.setScalar(pulse);
			scan.material.opacity = 0.5 + 0.4 * Math.sin(now / 160);
			marker.scale.setScalar(1 + 0.04 * Math.sin(now / 160));
		}

		function leadPosition(s, lead) {
			if (lead === 'fork') return { x: s.fork.x, y: 1, z: s.fork.z };
			if (lead === 'parcel') return parcelPosition(s);
			return null;
		}

		// --- Camera: follows what moves, settles on the step's subject, gives way to the viewer. ---

		const view = { yaw: -0.35, pitch: 0.55, distance: 15, target: new THREE.Vector3(), manual: false };
		const goal = { yaw: -0.35, pitch: 0.55, distance: 15, target: new THREE.Vector3() };
		let shown = -1;
		let playing = null;
		let pulseUntil = 0;
		let frame = 0;
		let drag = null;

		function placeCamera(cam, v) {
			cam.position.set(
				v.target.x + v.distance * Math.sin(v.yaw) * Math.cos(v.pitch),
				v.target.y + v.distance * Math.sin(v.pitch),
				v.target.z + v.distance * Math.cos(v.yaw) * Math.cos(v.pitch),
			);
			cam.lookAt(v.target);
		}

		function setGoal(framing, at, into = goal) {
			const f = at ?? framing.focus;
			into.target.set(f.x, f.y ?? 1, f.z);
			into.distance = framing.distance;
			into.pitch = framing.pitch;
			into.yaw = framing.yaw;
		}

		function render(now) {
			frame = 0;
			let current = poses[shown] ?? start;
			let moving = false;
			if (playing) {
				const elapsed = (now - playing.started) / 1000;
				let t = 0;
				let segment = null;
				for (const s of playing.plan.segments) {
					if (elapsed < t + s.seconds) {
						segment = s;
						break;
					}
					t += s.seconds;
				}
				if (segment) {
					const local = segment.seconds > 0 ? (elapsed - t) / segment.seconds : 1;
					current = blend(segment.from, segment.to, ease(Math.min(1, local)));
					const lead = leadPosition(current, segment.lead);
					setGoal(playing.plan.framing, lead ? { x: lead.x, y: lead.y, z: lead.z } : null);
					if (lead) goal.distance = Math.max(playing.plan.framing.distance, 13);
					moving = true;
				} else {
					playing = null;
					setGoal(plans[shown].framing);
				}
			}
			apply(current, now);
			let settling = false;
			if (!view.manual) {
				const k = reducedMotion.matches ? 1 : 0.06;
				view.target.lerp(goal.target, k);
				view.distance = lerp(view.distance, goal.distance, k);
				view.pitch = lerp(view.pitch, goal.pitch, k);
				view.yaw = lerpAngle(view.yaw, goal.yaw, k);
				settling =
					view.target.distanceTo(goal.target) > 0.01 ||
					Math.abs(view.distance - goal.distance) > 0.01 ||
					Math.abs(view.pitch - goal.pitch) > 0.001 ||
					Math.abs(Math.atan2(Math.sin(view.yaw - goal.yaw), Math.cos(view.yaw - goal.yaw))) > 0.001;
				if (!settling) {
					view.target.copy(goal.target);
					Object.assign(view, { distance: goal.distance, pitch: goal.pitch, yaw: goal.yaw });
				}
			}
			placeCamera(camera, view);
			renderer.render(scene, camera);
			if (moving || settling || now < pulseUntil) frame = requestAnimationFrame(render);
		}

		function requestRender() {
			if (!frame) frame = requestAnimationFrame(render);
		}

		function resize() {
			const { clientWidth: w, clientHeight: h } = container;
			if (!w || !h) return;
			renderer.setSize(w, h, false);
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
			requestRender();
		}
		new ResizeObserver(resize).observe(container);

		const canvas = renderer.domElement;
		canvas.addEventListener('pointerdown', (event) => {
			drag = { x: event.clientX, y: event.clientY };
			view.manual = true;
			canvas.setPointerCapture(event.pointerId);
		});
		canvas.addEventListener('pointermove', (event) => {
			if (!drag) return;
			view.yaw -= (event.clientX - drag.x) * 0.006;
			view.pitch = Math.min(1.35, Math.max(0.12, view.pitch + (event.clientY - drag.y) * 0.004));
			drag = { x: event.clientX, y: event.clientY };
			requestRender();
		});
		canvas.addEventListener('pointerup', () => {
			drag = null;
		});
		canvas.addEventListener(
			'wheel',
			(event) => {
				event.preventDefault();
				view.manual = true;
				view.distance = Math.min(60, Math.max(5, view.distance * (event.deltaY > 0 ? 1.1 : 0.9)));
				requestRender();
			},
			{ passive: false },
		);

		function show(index, { animate = true } = {}) {
			const current = steps[index]?.station;
			const visited = new Set(steps.slice(0, index).map((step) => step.station));
			for (const [id, zone] of zones) {
				zone.material.color.setHex(id === current ? COLOURS.active : visited.has(id) ? COLOURS.done : COLOURS.zone);
			}
			showPaths(index);
			const plan = plans[index];
			const still = !animate || reducedMotion.matches || (index !== shown + 1 && index !== 0);
			view.manual = false;
			shown = index;
			if (still) {
				playing = null;
				setGoal(plan.framing);
				if (!animate || reducedMotion.matches) {
					view.target.copy(goal.target);
					Object.assign(view, { distance: goal.distance, pitch: goal.pitch, yaw: goal.yaw });
				}
			} else {
				playing = { plan, started: performance.now() };
			}
			pulseUntil = performance.now() + (plan.seconds + 3) * 1000;
			requestRender();
		}

		function resetView() {
			view.manual = false;
			if (!playing) setGoal(plans[shown]?.framing ?? plans[0].framing);
			requestRender();
		}

		// What a viewer sees of each step's station label, with the camera where the step leaves it.
		function measureLabels(width, height) {
			const probe = new THREE.PerspectiveCamera(45, width / height, 0.1, 300);
			const v = { target: new THREE.Vector3() };
			const rect = (sprite) => {
				const centre = sprite.position.clone().project(probe);
				const unit = (probe.projectionMatrix.elements[5] * height) / 2;
				const x = ((centre.x + 1) / 2) * width;
				const y = ((1 - centre.y) / 2) * height;
				const w = (sprite.scale.x * unit) / 2;
				const h = (sprite.scale.y * unit) / 2;
				return { left: x - w, right: x + w, top: y - h, bottom: y + h, behind: centre.z > 1 };
			};
			return plans.map((plan, index) => {
				setGoal(plan.framing, null, v);
				placeCamera(probe, v);
				probe.updateMatrixWorld();
				const id = steps[index].station;
				const sprite = labels.get(id);
				if (!sprite) return { index, id, missing: true };
				const own = rect(sprite);
				const onScreen = !own.behind && own.left >= 0 && own.top >= 0 && own.right <= width && own.bottom <= height;
				const overlaps = [];
				for (const [otherId, other] of labels) {
					if (otherId === id) continue;
					const r = rect(other);
					if (r.behind) continue;
					const w = Math.min(own.right, r.right) - Math.max(own.left, r.left);
					const h = Math.min(own.bottom, r.bottom) - Math.max(own.top, r.top);
					const smaller = Math.min(
						(own.right - own.left) * (own.bottom - own.top),
						(r.right - r.left) * (r.bottom - r.top),
					);
					if (w > 0 && h > 0 && (w * h) / smaller > 0.15) overlaps.push(otherId);
				}
				return { index, id, onScreen, pixels: (own.bottom - own.top) * LABEL_TEXT_SHARE, overlaps };
			});
		}

		const squeezed = [...labels.entries()].filter(([, sprite]) => sprite.userData.squeezed).map(([id]) => id);

		resize();
		return {
			available: true,
			show,
			resize,
			resetView,
			canvas,
			measureLabels,
			squeezed,
			unknownActions: steps
				.map((step, index) => ({ index, action: step.action }))
				.filter((entry) => entry.action && !ACTIONS.includes(entry.action)),
			movementSeconds: plans.map((plan) => plan.seconds),
		};
	}

	window.SpaceView = { create, ACTIONS };
})();
