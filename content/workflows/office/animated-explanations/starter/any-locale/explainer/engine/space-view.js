// The space view: the same stations as a small 3D hall, drawn with Three.js (engine/three.min.js).
// Drag to look around, use the wheel to zoom; the next step brings the camera back.
(() => {
	const SPACING = 7;
	const COLOURS = { floor: 0xe9e6df, zone: 0xd6dbe3, active: 0x1f6fd1, done: 0x2e8b57, wood: 0xb7791f, box: 0xc8a165 };
	const MOVE_MS = 1400;

	function labelSprite(THREE, text) {
		const canvas = document.createElement('canvas');
		canvas.width = 1024;
		canvas.height = 192;
		const g = canvas.getContext('2d');
		g.fillStyle = 'rgba(255,255,255,0.92)';
		g.beginPath();
		g.roundRect(8, 8, 1008, 176, 36);
		g.fill();
		g.fillStyle = '#1d232b';
		g.font = "600 88px 'Segoe UI', system-ui, sans-serif";
		g.textAlign = 'center';
		g.textBaseline = 'middle';
		g.fillText(text, 512, 100, 960);
		const texture = new THREE.CanvasTexture(canvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
		sprite.scale.set(4.4, 0.83, 1);
		sprite.renderOrder = 10;
		return sprite;
	}

	function box(THREE, w, h, d, colour) {
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: colour }));
		mesh.castShadow = true;
		return mesh;
	}

	// The furniture each kind of station gets. "look" in content.js picks one.
	function furniture(THREE, look) {
		const group = new THREE.Group();
		if (look === 'dock') {
			const trailer = box(THREE, 2.2, 2.2, 4.2, 0xf2f2f2);
			trailer.position.set(0, 1.4, -1.2);
			const cab = box(THREE, 2.2, 1.8, 1.4, 0x3b5b7a);
			cab.position.set(0, 1.2, -4);
			for (const x of [-0.9, 0.9]) {
				for (const z of [-3.6, 0]) {
					const wheel = new THREE.Mesh(
						new THREE.CylinderGeometry(0.42, 0.42, 0.3, 20),
						new THREE.MeshStandardMaterial({ color: 0x222222 }),
					);
					wheel.rotation.z = Math.PI / 2;
					wheel.position.set(x * 1.15, 0.42, z);
					group.add(wheel);
				}
			}
			group.add(trailer, cab);
		} else if (look === 'racks') {
			for (const x of [-1.6, 1.6]) {
				for (const level of [0, 1, 2]) {
					const shelf = box(THREE, 1.4, 0.08, 3.6, 0x2f4858);
					shelf.position.set(x, 0.3 + level * 1.1, -0.6);
					group.add(shelf);
					[-1.6, 0, 1.2].forEach((z, slot) => {
						if ((level + slot) % 3 === 0) return;
						const carton = box(THREE, 1, 0.7, 0.9, COLOURS.box);
						carton.position.set(x, 0.7 + level * 1.1, z - 0.6);
						group.add(carton);
					});
				}
				for (const z of [-2.4, 1.2]) {
					const post = box(THREE, 0.1, 3.4, 0.1, 0xd97706);
					post.position.set(x + 0.7, 1.7, z);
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
			for (const x of [-0.8, 0, 0.8]) {
				const parcel = box(THREE, 0.5, 0.4, 0.5, COLOURS.box);
				parcel.position.set(x, 1.26, -1.4);
				group.add(parcel);
			}
		}
		return group;
	}

	function load(THREE) {
		const pallet = new THREE.Group();
		const base = box(THREE, 1.2, 0.15, 1, COLOURS.wood);
		base.position.y = 0.08;
		pallet.add(base);
		for (const [x, y, z] of [
			[-0.3, 0.45, -0.25],
			[0.3, 0.45, -0.25],
			[-0.3, 0.45, 0.25],
			[0.3, 0.45, 0.25],
			[0, 1.05, 0],
		]) {
			const carton = box(THREE, 0.55, 0.55, 0.48, COLOURS.box);
			carton.position.set(x, y, z);
			pallet.add(carton);
		}
		return pallet;
	}

	function create(container, content) {
		const THREE = window.THREE;
		if (!THREE) return { available: false, reason: 'engine/three.min.js did not load' };
		let renderer;
		try {
			renderer = new THREE.WebGLRenderer({ antialias: true });
		} catch {
			return { available: false, reason: 'this browser has 3D graphics (WebGL) switched off' };
		}
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		renderer.shadowMap.enabled = true;
		container.appendChild(renderer.domElement);

		const scene = new THREE.Scene();
		scene.background = new THREE.Color(0xf6f4ef);
		const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
		scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 1.6));
		const sun = new THREE.DirectionalLight(0xffffff, 2);
		sun.position.set(8, 16, 10);
		sun.castShadow = true;
		sun.shadow.mapSize.set(2048, 2048);
		Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 20, bottom: -20 });
		scene.add(sun);

		const stations = content.stations;
		const offset = ((stations.length - 1) * SPACING) / 2;
		const place = new Map();
		const zones = new Map();
		stations.forEach((station, i) => {
			const x = Array.isArray(station.place) ? station.place[0] : i * SPACING - offset;
			const z = Array.isArray(station.place) ? station.place[1] : 0;
			place.set(station.id, new THREE.Vector3(x, 0, z));
			const zone = new THREE.Mesh(
				new THREE.BoxGeometry(5.6, 0.06, 6),
				new THREE.MeshStandardMaterial({ color: COLOURS.zone }),
			);
			zone.position.set(x, 0.03, z);
			zone.receiveShadow = true;
			const things = furniture(THREE, station.look);
			things.position.set(x, 0, z);
			const label = labelSprite(THREE, station.label);
			label.position.set(x, 4.6, z);
			scene.add(zone, things, label);
			zones.set(station.id, zone);
		});
		const floor = new THREE.Mesh(
			new THREE.PlaneGeometry(stations.length * SPACING + 20, 40),
			new THREE.MeshStandardMaterial({ color: COLOURS.floor }),
		);
		floor.rotation.x = -Math.PI / 2;
		floor.receiveShadow = true;
		scene.add(floor);

		const pallet = load(THREE);
		pallet.position.set(0, 0, 1.6);
		scene.add(pallet);

		const view = { yaw: -0.35, pitch: 0.55, distance: 16, target: new THREE.Vector3() };
		let flight = null;
		let drag = null;
		let frame = 0;

		function placeCamera() {
			const r = view.distance;
			camera.position.set(
				view.target.x + r * Math.sin(view.yaw) * Math.cos(view.pitch),
				view.target.y + r * Math.sin(view.pitch),
				view.target.z + r * Math.cos(view.yaw) * Math.cos(view.pitch),
			);
			camera.lookAt(view.target);
		}

		function render() {
			frame = 0;
			if (flight) {
				const t = Math.min(1, (performance.now() - flight.start) / flight.duration);
				const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
				pallet.position.lerpVectors(flight.from, flight.to, ease);
				pallet.position.y = Math.sin(Math.PI * ease) * 0.6;
				view.target.lerpVectors(flight.lookFrom, flight.lookTo, ease);
				if (t >= 1) flight = null;
			}
			placeCamera();
			renderer.render(scene, camera);
			if (flight) frame = requestAnimationFrame(render);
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
				view.distance = Math.min(45, Math.max(6, view.distance * (event.deltaY > 0 ? 1.1 : 0.9)));
				requestRender();
			},
			{ passive: false },
		);

		function show(index, { animate = true } = {}) {
			const steps = content.steps;
			const current = steps[index]?.station;
			const visited = new Set(steps.slice(0, index).map((step) => step.station));
			for (const [id, zone] of zones) {
				zone.material.color.setHex(id === current ? COLOURS.active : visited.has(id) ? COLOURS.done : COLOURS.zone);
			}
			const spot = place.get(current) ?? new THREE.Vector3();
			const to = new THREE.Vector3(spot.x, 0, spot.z + 1.6);
			const lookTo = new THREE.Vector3(spot.x, 1, spot.z);
			view.yaw = -0.35;
			view.pitch = 0.55;
			view.distance = 16;
			const still = !animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			if (still) {
				flight = null;
				pallet.position.copy(to);
				view.target.copy(lookTo);
			} else {
				flight = {
					from: pallet.position.clone(),
					to,
					lookFrom: view.target.clone(),
					lookTo,
					start: performance.now(),
					duration: MOVE_MS,
				};
			}
			requestRender();
		}

		resize();
		return { available: true, show, resize, canvas };
	}

	window.SpaceView = { create };
})();
