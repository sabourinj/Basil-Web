/* Basil Web
 *
 * A dependency-free single page front end for Grocy that only talks to Grocy's REST API.
 * Views: Scan, Stock, Plan, Shop, More (links into Grocy's own pages).
 *
 * BasilConfig (from config.js, written by the container at start) picks how it reaches Grocy:
 *  - proxied: true: the Home Assistant add-on. Its nginx passes ./api to Grocy and adds the
 *    API key itself, and HA's login guards the page, so the browser holds no key.
 *  - standalone: true: the browser holds an API key from the connect screen. With apiBase set
 *    (the plain container's /api pass-through) only the key is asked for; without it, the
 *    Grocy URL too, and the browser calls Grocy directly (Grocy sends CORS headers on /api).
 *  - neither: served by a Grocy fork (extras/grocy-fork); Grocy's session cookie is used.
 *  - demo.html: window.BasilMockApi stands in for the server.
 */
(function ()
{
	'use strict';

	// Shared by the area files (stock.js, shop.js, ...), which load after this one
	const B = window.Basil = { views: {}, loaders: [], hooks: {} };
	const on = (evt, fn) => (B.hooks[evt] = B.hooks[evt] || []).push(fn);
	const emit = (evt, ...a) => (B.hooks[evt] || []).forEach((fn) => { try { fn(...a); } catch (e) { console.error(e); } });

	const C = Object.assign({
		baseUrl: '/',
		classicUrl: '/stockoverview',
		currency: 'USD',
		locale: navigator.language || 'en-US',
		userName: '',
		userSettings: {},
		featureFlags: {},
		calendarFirstDayOfWeek: ''
	}, window.BasilConfig || {});

	// Logo, fonts and icons sit next to app.js, wherever it is served from
	const ASSETS = (document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^/]*(\?.*)?$/, '') : '') + 'assets/';
	const PROXIED = !!C.proxied;
	const STANDALONE = !PROXIED && !!C.standalone;
	const STORE_KEY = 'basil.connection';
	if (STANDALONE)
	{
		// Server URL and API key come from the connect screen, kept in this browser only
		const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
		if (saved) Object.assign(C, saved);
	}

	// BASE is where Grocy's own pages live (for links); API is the REST API root
	let BASE, API;
	const trim = (u) => String(u || '').replace(/\/+$/, '');
	function setServer()
	{
		if (PROXIED || (STANDALONE && C.apiBase))
		{
			API = trim(new URL(C.apiBase || 'api', location.href).href);
			// Only a full address can be linked to: in Home Assistant, Grocy's panel can't be
			BASE = /^https?:\/\//i.test(C.grocyUrl || '') ? trim(C.grocyUrl) : '';
		}
		else if (STANDALONE)
		{
			BASE = trim(C.serverUrl);
			API = BASE + '/api';
		}
		else
		{
			BASE = trim(C.baseUrl);
			API = BASE + '/api';
		}
	}
	setServer();
	const U = (path) => BASE + path;
	// Whether Basil can link to Grocy's own pages. Behind Home Assistant ingress it can only
	// when the add-on was given Grocy's direct address; those links open in a new tab.
	const LINKS = PROXIED || (STANDALONE && C.apiBase) ? !!BASE : true;
	const flag = (name) => C.featureFlags['GROCY_FEATURE_FLAG_' + name] !== false;
	C.dueSoonDays = parseInt(C.userSettings.stock_due_soon_days || 5, 10);
	const NEVER = '2999-12-31';
	const VERSION = '0.4.1';

	// ---------------------------------------------------------------- this device's settings
	// Kept in this browser, like the Android app keeps them on the device
	const PREFS_KEY = 'basil.prefs';
	const PREF_DEFAULTS = {
		deviceLocation: '', lookup: 'grocy', resultSeconds: 8, sounds: true, vibration: true,
		sort: 'smart', produce: true, scanOnly: false, ai: false, geminiKey: '', geminiModel: 'gemini-flash-latest'
	};
	const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
	const prefs = Object.assign({}, PREF_DEFAULTS, readJson(PREFS_KEY) || {});
	function setPref(key, value)
	{
		prefs[key] = value;
		localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
		emit('prefs', key, value);
	}
	// Gemini runs with a key saved in this browser, or through the add-on, which adds its own
	const aiReady = () => prefs.ai && !!(prefs.geminiKey || C.gemini);

	// ---------------------------------------------------------------- API

	async function serverApi(method, path, body)
	{
		const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
		if (STANDALONE) headers['GROCY-API-KEY'] = C.apiKey;
		const res = await fetch(API + path, {
			method,
			credentials: STANDALONE ? 'omit' : 'same-origin',
			headers,
			body: body === undefined ? undefined : JSON.stringify(body)
		});
		if (res.status === 204) return null;
		const text = await res.text();
		let json = null;
		try { json = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
		if (!res.ok)
		{
			if (res.status === 401 && !STANDALONE && !PROXIED) location.href = U('/login');
			throw httpError(res.status, (json && json.error_message) || res.statusText || 'Request failed');
		}
		return json;
	}

	// Bytes rather than JSON (picture uploads)
	async function serverRaw(method, path, body)
	{
		const headers = { 'Content-Type': 'application/octet-stream' };
		if (STANDALONE) headers['GROCY-API-KEY'] = C.apiKey;
		const res = await fetch(API + path, { method, credentials: STANDALONE ? 'omit' : 'same-origin', headers, body });
		if (!res.ok)
		{
			let msg = res.statusText;
			try { msg = (await res.json()).error_message || msg; } catch (e) { /* not JSON */ }
			throw httpError(res.status, msg);
		}
		return null;
	}

	function httpError(status, message)
	{
		const e = new Error(message || 'Request failed');
		e.status = status;
		return e;
	}

	const api = window.BasilMockApi || serverApi;
	const raw = window.BasilMockApi ? (m, p, b) => window.BasilMockApi(m, p, b, true) : serverRaw;
	const get = (p) => api('GET', p);
	const post = (p, b) => api('POST', p, b || {});
	const put = (p, b) => api('PUT', p, b || {});
	const del = (p) => api('DELETE', p);

	// ---------------------------------------------------------------- helpers

	const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
	const $ = (sel, root) => (root || document).querySelector(sel);
	const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
	const nf = new Intl.NumberFormat(C.locale, { maximumFractionDigits: 2 });
	const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
	const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

	const ICONS = {
		leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
		scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8"/><path d="M11 8v8"/><path d="M15 8v8"/><path d="M18 8v8"/>',
		box: '<path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
		utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
		cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
		grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
		search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
		x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
		pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
		archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
		check: '<path d="M20 6 9 17l-5-5"/>',
		checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
		alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
		clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
		swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
		plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
		minus: '<path d="M5 12h14"/>',
		trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
		refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
		moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
		sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
		open: '<path d="M7 10V6a5 5 0 0 1 9.9-1"/><rect x="3" y="10" width="18" height="12" rx="2"/>',
		qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3"/><path d="M21 14v.01"/><path d="M14 21h.01"/><path d="M17 21h4v-4"/>',
		pencil: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
		listPlus: '<path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>',
		checks: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
		chevL: '<path d="m15 18-6-6 6-6"/>',
		chevR: '<path d="m9 18 6-6-6-6"/>',
		chevD: '<path d="m6 9 6 6 6-6"/>',
		chevU: '<path d="m18 15-6-6-6 6"/>',
		sparkle: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.13-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.13a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.13 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.13a.5.5 0 0 1-.96 0Z"/>',
		external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
		book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
		home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
		tasks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
		battery: '<rect x="2" y="7" width="16" height="10" rx="2"/><path d="M22 11v2"/>',
		calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
		journal: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
		settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
		db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
		user: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
		logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
		undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
		camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
		snow: '<path d="M2 12h20"/><path d="M12 2v20"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>',
		cards: '<rect x="7" y="3" width="13" height="16" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h10"/>',
		takeout: '<path d="M4 9h16l-2 11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
		moveDown: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
		printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
		link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
		ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
		image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
		dots: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
		note: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6"/>',
		pepper: '<path d="M14 8c3 0 6 2 6 5 0 5-6 9-12 9-2 0-4-1-4-3 0-1 1-2 2-2 4 0 4-9 8-9Z"/><path d="M14 8c0-3 1-5 3-6"/>',
		back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
		eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
		zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>'
	};
	const icon = (name, cls) => `<svg class="i ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

	// ---------------------------------------------------------------- Basil's mark

	// The sprig is the logo cut into leaves so each can move alone (from Basil's BasilHeader.kt):
	// where it joins the stem, its lean in the wind, how far and fast it swings, how late the gust
	// reaches it. Back to front, as the logo stacks them; the wind comes from the left.
	const LEAVES = [
		{ img: 'top-left', origin: [0.373, 0.585], lean: 6, sway: 9, cycles: 6.5, phase: 0, delay: 0 },
		{ img: 'top', origin: [0.417, 0.626], lean: 5, sway: 11, cycles: 8, phase: 1.3, delay: 0.08 },
		{ img: 'right', origin: [0.442, 0.715], lean: -1, sway: 7, cycles: 5.5, phase: 2.1, delay: 0.12 },
		{ img: 'bottom-left', origin: [0.373, 0.667], lean: -5, sway: 10, cycles: 7.2, phase: 0.7, delay: 0.03 }
	];
	const FLUTTER_MS = 3200;

	function sprig()
	{
		return `<span class="sprig" data-act="flutter" aria-hidden="true">${LEAVES.map((l) =>
			`<img src="${ASSETS}leaf/${l.img}.png" alt="" style="transform-origin:${l.origin[0] * 100}% ${l.origin[1] * 100}%">`).join('')}<img src="${ASSETS}leaf/core.png" alt=""></span>`;
	}

	const brandMark = () => `<span class="wordmark">Basil</span>${sprig()}`;

	// A tap, or a scan that worked, sets every sprig on the page fluttering
	let flutterStart = 0;
	function flutter()
	{
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const running = flutterStart && performance.now() - flutterStart < FLUTTER_MS;
		flutterStart = performance.now();
		if (running) return;
		const frame = (now) =>
		{
			const t = Math.min(1, (now - flutterStart) / FLUTTER_MS);
			document.querySelectorAll('.sprig').forEach((el) =>
			{
				const imgs = el.querySelectorAll('img');
				LEAVES.forEach((l, i) =>
				{
					const local = Math.min(1, Math.max(0, (t - l.delay) / (1 - l.delay)));
					const gust = Math.sin(Math.PI * local) * (1 - local * 0.35);
					const swing = Math.sin(2 * Math.PI * l.cycles * t + l.phase);
					const z = (l.lean + l.sway * swing) * gust;
					const y = 22 * Math.sin(2 * Math.PI * l.cycles * 1.6 * t + l.phase * 2) * gust;
					imgs[i].style.transform = t < 1 ? `rotateZ(${z.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)` : '';
				});
			});
			if (t < 1) requestAnimationFrame(frame);
			else flutterStart = 0;
		};
		requestAnimationFrame(frame);
	}

	function hue(str)
	{
		let h = 0;
		for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) % 360;
		return h;
	}

	// In standalone mode pictures are fetched with the API key and shown as blob URLs
	const blobCache = new Map();
	function imgTag(apiPath)
	{
		if (!STANDALONE) return `<img loading="lazy" alt="" src="${API + apiPath}">`;
		return `<img alt="" data-auth-src="${esc(apiPath)}">`;
	}

	function hydrateImages(root)
	{
		if (!STANDALONE) return;
		(root || document).querySelectorAll('img[data-auth-src]').forEach((img) =>
		{
			const path = img.dataset.authSrc;
			img.removeAttribute('data-auth-src');
			if (!blobCache.has(path))
			{
				blobCache.set(path, fetch(API + path, { headers: { 'GROCY-API-KEY': C.apiKey } })
					.then((r) => (r.ok ? r.blob() : Promise.reject()))
					.then((b) => URL.createObjectURL(b))
					.catch(() => null));
			}
			blobCache.get(path).then((url) => { if (url) img.src = url; else img.remove(); });
		});
	}

	function thumb(product, size, cls)
	{
		const name = product ? product.name : '?';
		const file = product && product.picture_file_name;
		const px = size || 132;
		if (file && !window.BasilMockApi)
		{
			return `<div class="thumb ${cls || ''}">${imgTag('/files/productpictures/' + b64(file) + '?force_serve_as=picture&best_fit_width=' + px + '&best_fit_height=' + px)}</div>`;
		}
		if (product && product._emoji)
		{
			return `<div class="thumb emoji ${cls || ''}">${product._emoji}</div>`;
		}
		const h = hue(name);
		const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
		return `<div class="thumb ${cls || ''}" style="background:hsl(${h} 45% 50% / .22);color:hsl(${h} 60% 78%)">${esc(initials)}</div>`;
	}

	function recipeThumb(recipe, cls)
	{
		if (recipe && recipe.picture_file_name && !window.BasilMockApi)
		{
			return `<div class="thumb ${cls || ''}">${imgTag('/files/recipepictures/' + b64(recipe.picture_file_name) + '?force_serve_as=picture&best_fit_width=240&best_fit_height=240')}</div>`;
		}
		return thumb(recipe || { name: '?' }, 120, cls);
	}

	const productPictureUrl = (file, px) => '/files/productpictures/' + b64(file) + '?force_serve_as=picture&best_fit_width=' + px + '&best_fit_height=' + px;

	// ---------------------------------------------------------------- pictures into Grocy

	// A picture shrunk so its long side is at most max px, as a JPEG
	async function shrinkImage(src, max, quality)
	{
		let bmp;
		try { bmp = await createImageBitmap(src, { imageOrientation: 'from-image' }); }
		catch (e) { bmp = await createImageBitmap(src); }
		const scale = Math.min(1, (max || 1024) / Math.max(bmp.width, bmp.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(bmp.width * scale);
		canvas.height = Math.round(bmp.height * scale);
		const ctx = canvas.getContext('2d');
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
		if (bmp.close) bmp.close();
		return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The picture couldn’t be read.'))), 'image/jpeg', quality || 0.85));
	}

	// "basil-<12 hex>.jpg", picked so its base64 (Grocy's file path) has no / or +
	function newPictureName()
	{
		for (;;)
		{
			const hex = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('');
			const name = `basil-${hex}.jpg`;
			if (!/[/+]/.test(btoa(name))) return name;
		}
	}

	// Uploads a picture (a File, Blob or image) as the product's picture in Grocy
	async function setProductPicture(productId, src)
	{
		const jpeg = await shrinkImage(src, 1024, 0.85);
		const name = newPictureName();
		await raw('PUT', '/files/productpictures/' + btoa(name), jpeg);
		await put(`/objects/products/${productId}`, { picture_file_name: name });
		const p = S.data.productsById.get(String(productId));
		if (p) p.picture_file_name = name;
		blobCache.clear();
		return name;
	}

	// Uploads a JPEG to Grocy's user files; the value an image userfield takes
	async function uploadUserfile(jpeg, title)
	{
		const name = newPictureName();
		await raw('PUT', '/files/userfiles/' + btoa(name), jpeg);
		const original = (String(title || 'picture').replace(/[^A-Za-z0-9 ._-]/g, '').trim() || 'picture') + '.jpg';
		return btoa(name) + '_' + b64(original);
	}

	// Lets the user take or choose a photo; resolves with the file, or null
	function choosePhoto(capture)
	{
		return new Promise((resolve) =>
		{
			const input = document.createElement('input');
			input.type = 'file';
			input.accept = 'image/*';
			if (capture) input.capture = 'environment';
			input.addEventListener('change', () => resolve(input.files[0] || null));
			input.addEventListener('cancel', () => resolve(null));
			input.click();
		});
	}

	// Full-size view of a picture; tap anywhere to close
	function viewPhoto(apiPath)
	{
		const el = document.createElement('div');
		el.className = 'photo-view';
		el.innerHTML = imgTag(apiPath.replace(/best_fit_(width|height)=\d+/g, 'best_fit_$1=1080'));
		el.addEventListener('click', () => { el.classList.remove('open'); setTimeout(() => el.remove(), 200); });
		document.body.append(el);
		hydrateImages(el);
		requestAnimationFrame(() => el.classList.add('open'));
	}

	// ---------------------------------------------------------------- labels, sounds, vibration

	const labels = () => flag('LABEL_PRINTER');
	const printEntry = (entryId) => get(`/stock/entry/${entryId}/printlabel`);
	const printProduct = (productId) => get(`/stock/products/${productId}/printlabel`);

	// Kenney's Interface Sounds (CC0), as Basil for Android plays them. Browsers that can't
	// play Ogg (Safari) get a short tone instead.
	const SOUNDS = { error: [330, 0.18, 'square'], server: [200, 0.3, 'sawtooth'], printed: [880, 0.12, 'sine'], undone: [520, 0.14, 'triangle'] };
	const soundFiles = { error: 'scan_error', server: 'scan_server_error', printed: 'scan_printed', undone: 'scan_undone' };
	let audioCtx = null;
	function sound(name)
	{
		if (!prefs.sounds || !SOUNDS[name]) return;
		const a = new Audio();
		if (a.canPlayType('audio/ogg; codecs=vorbis'))
		{
			a.src = `${ASSETS}sounds/${soundFiles[name]}.ogg`;
			a.play().catch(() => {});
			return;
		}
		try
		{
			audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
			const [freq, len, type] = SOUNDS[name];
			const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
			osc.type = type;
			osc.frequency.value = freq;
			gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
			gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + len);
			osc.connect(gain).connect(audioCtx.destination);
			osc.start();
			osc.stop(audioCtx.currentTime + len);
		}
		catch (e) { /* no sound here */ }
	}

	const buzz = (pattern) => { if (prefs.vibration && navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(pattern); };

	// ---------------------------------------------------------------- dialogs
	// Small centred dialogs that sit above sheets. Each resolves when answered.

	function dialog(html, onOpen)
	{
		return new Promise((resolve) =>
		{
			const scrim = document.createElement('div');
			scrim.className = 'dlg-scrim';
			scrim.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true">${html}</div>`;
			const box = scrim.firstChild;
			const done = (value) =>
			{
				scrim.classList.remove('open');
				setTimeout(() => scrim.remove(), 180);
				document.removeEventListener('keydown', onKey, true);
				resolve(value);
			};
			const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
			scrim.addEventListener('click', (e) =>
			{
				if (e.target === scrim) return done(null);
				const b = e.target.closest('[data-dlg]');
				if (b) { e.preventDefault(); e.stopPropagation(); done(b.dataset.dlg === 'cancel' ? null : b.dataset.dlg); }
			});
			document.addEventListener('keydown', onKey, true);
			document.body.append(scrim);
			requestAnimationFrame(() => scrim.classList.add('open'));
			if (onOpen) onOpen(box, done);
		});
	}

	// Yes/no. Resolves true for the OK button.
	async function confirmDialog(o)
	{
		const r = await dialog(`
			${o.icon ? `<div class="dlg-icon ${o.danger ? 'danger' : ''}">${icon(o.icon)}</div>` : ''}
			<h3>${esc(o.title)}</h3>
			${o.body ? `<p>${esc(o.body)}</p>` : ''}
			<div class="dlg-btns">
				<button class="btn" data-dlg="cancel">${esc(o.cancel || 'Cancel')}</button>
				<button class="btn ${o.danger ? 'danger' : 'primary'}" data-dlg="ok">${esc(o.ok || 'OK')}</button>
			</div>`);
		return r === 'ok';
	}

	// One choice from a list. items: [{ value, label, sub, right }]. Resolves the value or null.
	async function pickDialog(o)
	{
		const r = await dialog(`
			<h3>${esc(o.title)}</h3>
			${o.body ? `<p>${esc(o.body)}</p>` : ''}
			<div class="dlg-list">
				${o.items.map((it, i) => `${it.divider ? '<hr>' : ''}<button class="dlg-item" data-dlg="${i}"><span><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.right ? `<em>${esc(it.right)}</em>` : ''}</button>`).join('')}
			</div>
			<div class="dlg-btns"><button class="btn" data-dlg="cancel">Cancel</button></div>`);
		return r == null ? null : o.items[parseInt(r, 10)].value;
	}

	// A whole number with − and + and preset chips. Resolves the number or null.
	function numberDialog(o)
	{
		let n = o.start || 1;
		const min = o.min == null ? 1 : o.min, max = o.max || 9999;
		return dialog(`
			<h3>${esc(o.title)}</h3>
			${o.body ? `<p>${esc(o.body)}</p>` : ''}
			${o.sub ? `<p class="faint">${esc(o.sub)}</p>` : ''}
			<div class="dlg-stepper">
				<button class="step" data-n="-1" aria-label="Less">${icon('minus')}</button>
				<output>${n}</output>
				<button class="step" data-n="1" aria-label="More">${icon('plus')}</button>
			</div>
			${o.presets ? `<div class="chips center">${o.presets.map((x) => `<button class="chip" data-set="${x}">${x}</button>`).join('')}</div>` : ''}
			<div class="dlg-btns">
				<button class="btn" data-dlg="cancel">Cancel</button>
				<button class="btn primary" data-dlg="ok">${esc(o.ok || 'Save')}</button>
			</div>`, (box) =>
		{
			const out = box.querySelector('output');
			const show = () => { out.textContent = n; box.querySelectorAll('[data-set]').forEach((c) => c.classList.toggle('on', +c.dataset.set === n)); };
			show();
			box.addEventListener('click', (e) =>
			{
				const step = e.target.closest('[data-n]'), set = e.target.closest('[data-set]');
				if (step) n = Math.max(min, Math.min(max, n + parseInt(step.dataset.n, 10)));
				if (set) n = parseInt(set.dataset.set, 10);
				show();
			});
		}).then((r) => (r === 'ok' ? n : null));
	}

	// A date with day/month/year steppers and +1 day/week/month/year. Resolves YYYY-MM-DD or null.
	function dateDialog(o)
	{
		let d = o.start ? parseDay(o.start) : today();
		return dialog(`
			<h3>${esc(o.title)}</h3>
			${o.body ? `<p>${esc(o.body)}</p>` : ''}
			<div class="dlg-date">
				${['m', 'd', 'y'].map((k) => `<div><button class="step" data-k="${k}" data-n="1">${icon('chevU')}</button><output data-out="${k}"></output><button class="step" data-k="${k}" data-n="-1">${icon('chevD')}</button></div>`).join('')}
			</div>
			<div class="chips center">
				<button class="chip" data-add="d">+1 day</button><button class="chip" data-add="w">+1 week</button>
				<button class="chip" data-add="m">+1 month</button><button class="chip" data-add="y">+1 year</button>
			</div>
			${o.none ? '<button class="btn block" data-dlg="none" style="margin-top:6px">No due date</button>' : ''}
			<div class="dlg-btns">
				<button class="btn" data-dlg="cancel">Cancel</button>
				<button class="btn primary" data-dlg="ok">${esc(o.ok || 'Save')}</button>
			</div>`, (box) =>
		{
			const show = () =>
			{
				box.querySelector('[data-out="m"]').textContent = d.toLocaleDateString(C.locale, { month: 'short' });
				box.querySelector('[data-out="d"]').textContent = d.getDate();
				box.querySelector('[data-out="y"]').textContent = d.getFullYear();
			};
			const shift = (k, n) =>
			{
				const x = new Date(d);
				if (k === 'd') x.setDate(x.getDate() + n);
				if (k === 'w') x.setDate(x.getDate() + 7 * n);
				if (k === 'm') x.setMonth(x.getMonth() + n);
				if (k === 'y') x.setFullYear(x.getFullYear() + n);
				d = x;
			};
			show();
			box.addEventListener('click', (e) =>
			{
				const step = e.target.closest('[data-k]'), add = e.target.closest('[data-add]');
				if (step) shift(step.dataset.k, parseInt(step.dataset.n, 10));
				if (add) shift(add.dataset.add, 1);
				show();
			});
		}).then((r) => (r === 'ok' ? iso(d) : r === 'none' ? NEVER : null));
	}

	// ---------------------------------------------------------------- Grocycode QR

	let writerPromise = null;
	function loadScriptOnce(src)
	{
		return new Promise((resolve, reject) =>
		{
			const el = document.createElement('script');
			el.src = src;
			el.onload = resolve;
			el.onerror = () => reject(new Error('Part of Basil couldn’t load.'));
			document.head.append(el);
		});
	}

	// An SVG QR code of text, drawn in the browser by zxing-wasm's writer
	async function qrSvg(text)
	{
		if (!writerPromise)
		{
			writerPromise = (async () =>
			{
				// The writer's script names itself ZXingWASM, like the reader's: keep both
				await (B.readerLoading || Promise.resolve()).catch(() => {});
				const reader = window.ZXingWASM;
				await loadScriptOnce(ASSETS + 'zxing-3.1.9/zxing-writer.js');
				const writer = window.ZXingWASM;
				if (reader) window.ZXingWASM = reader;
				await writer.prepareZXingModule({
					overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? ASSETS + 'zxing-3.1.9/' + path : prefix + path) },
					fireImmediately: true
				});
				return writer;
			})();
			writerPromise.catch(() => { writerPromise = null; });
		}
		const w = await writerPromise;
		const r = await w.writeBarcode(text, { format: 'QRCode', scale: 6, withQuietZones: true });
		if (r.error) throw new Error(r.error);
		return r.svg;
	}

	// Dates are handled as local calendar days (YYYY-MM-DD)
	const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	const parseDay = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
	const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
	const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
	const daysUntil = (s) => Math.round((parseDay(s) - today()) / 86400000);
	const fmtDay = (d, opts) => d.toLocaleDateString(C.locale, opts || { month: 'short', day: 'numeric' });

	// ---------------------------------------------------------------- state

	const S = {
		route: 'stock',
		loaded: false,
		data: {
			products: [], productsById: new Map(), stock: [], stockById: new Map(), locations: [], groups: [], qus: [],
			entries: [], entriesByProduct: new Map(), barcodes: [], barcodesByProduct: new Map(),
			rows: [], rowsById: new Map(), missing: [], missingById: new Map(),
			lists: [], shopping: [], mealplan: [], recipes: [], sections: [], fulfillment: []
		},
		userfields: new Set(),
		ui: {
			q: '', loc: 'all', showAll: false, onlyLow: false, onlyDue: false, group: 'all',
			listId: 1, listOpen: true, lowOpen: false, dueOpen: false,
			weekOffset: 0, makeOpen: false,
			scanMode: 'purchase', scans: []
		},
		theme: localStorage.getItem('basil.theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
	};

	const loc = (id) => S.data.locations.find((l) => l.id == id);
	const grp = (id) => S.data.groups.find((g) => g.id == id);
	const qu = (id) => S.data.qus.find((q) => q.id == id);

	function quName(quId, amount)
	{
		const q = qu(quId);
		if (!q) return '';
		return amount == 1 ? q.name : (q.name_plural || q.name);
	}

	const amountText = (amount, quId) => `${nf.format(amount)} ${quName(quId, amount)}`.trim();

	// ---------------------------------------------------------------- Grocy userfields
	// Grocy lists rows with their userfields; a checkbox is ticked as "1", true or similar.

	const truthy = (v) => v === true || (typeof v === 'number' && v !== 0) || /^(1|1\.0|true|yes|on)$/i.test(String(v == null ? '' : v).trim());
	const ufv = (row, name) => (row && row.userfields ? row.userfields[name] : undefined);
	const flagged = (row, name) => truthy(ufv(row, name));

	// The fields Basil for Android creates on connect, so both apps share them
	const BASIL_USERFIELDS = [
		{ entity: 'product_groups', name: 'expiration_strategy', caption: 'Expiration Strategy', type: 'preset-list', config: { presets: { not_required: 'Not Required', ai_estimate: 'AI Estimate', user_entry: 'User Entry' }, default_value: 'ai_estimate' } },
		{ entity: 'product_barcodes', name: 'auto_print_label', caption: 'Auto Print Label', type: 'checkbox' },
		{ entity: 'products', name: 'do_not_buy', caption: 'Do Not Buy', type: 'checkbox' },
		{ entity: 'products', name: 'parent_product', caption: 'Parent Product', type: 'checkbox' },
		{ entity: 'products', name: 'leftover', caption: 'Leftover', type: 'checkbox' },
		{ entity: 'meal_plan', name: 'instructions', caption: 'Instructions', type: 'text-multi-line' },
		{ entity: 'meal_plan', name: 'ai_generated', caption: 'AI Generated', type: 'checkbox' },
		{ entity: 'meal_plan', name: 'picture', caption: 'Picture', type: 'image' }
	];

	async function ensureUserfields()
	{
		try
		{
			const have = await get('/objects/userfields');
			S.userfields = new Set(have.map((f) => f.entity + '.' + f.name));
			for (const f of BASIL_USERFIELDS)
			{
				if (S.userfields.has(f.entity + '.' + f.name)) continue;
				const body = { entity: f.entity, name: f.name, caption: f.caption, type: f.type, show_as_column_in_tables: 0 };
				if (f.config) body.config = JSON.stringify(f.config);
				try
				{
					await post('/objects/userfields', body);
					S.userfields.add(f.entity + '.' + f.name);
				}
				catch (e) { /* this Grocy user can't change master data */ }
			}
		}
		catch (e) { /* older Grocy: carry on without */ }
	}

	// ---------------------------------------------------------------- loading

	async function loadStock()
	{
		const [products, locations, groups, qus, stock, entries, barcodes] = await Promise.all([
			get('/objects/products?query[]=active=1&order=name:asc'),
			get('/objects/locations?query[]=active=1&order=name:asc'),
			get('/objects/product_groups?query[]=active=1&order=name:asc'),
			get('/objects/quantity_units'),
			get('/stock'),
			get('/objects/stock'),
			get('/objects/product_barcodes')
		]);
		const d = S.data;
		d.products = products.sort(byName);
		d.productsById = new Map(products.map((p) => [String(p.id), p]));
		d.locations = locations.sort(byName);
		d.groups = groups.sort(byName);
		d.qus = qus;
		d.stock = stock;
		d.stockById = new Map(stock.map((s) => [String(s.product_id), s]));
		d.entries = entries;
		d.entriesByProduct = new Map();
		for (const e of entries)
		{
			const k = String(e.product_id);
			if (!d.entriesByProduct.has(k)) d.entriesByProduct.set(k, []);
			d.entriesByProduct.get(k).push(e);
		}
		d.barcodes = barcodes;
		d.barcodesByProduct = new Map();
		for (const b of barcodes)
		{
			const k = String(b.product_id);
			if (!d.barcodesByProduct.has(k)) d.barcodesByProduct.set(k, []);
			d.barcodesByProduct.get(k).push(b.barcode);
		}
		d.rows = d.products.filter((p) => !isParent(p)).map(makeRow);
		d.rowsById = new Map(d.rows.map((r) => [String(r.p.id), r]));
		d.missing = d.rows.filter((r) => r.low);
		d.missingById = new Map(d.missing.map((r) => [String(r.p.id), r]));
		cleanLeftovers();
	}

	// Generic parents (Basil's enrichment makes them) only gather their children's stock
	const isParent = (p) => flagged(p, 'parent_product');

	// A leftover that's been eaten has no reason to stay in Grocy
	function cleanLeftovers()
	{
		const old = Date.now() - 5 * 60000;
		for (const r of S.data.rows)
		{
			if (r.amount > 0 || !flagged(r.p, 'leftover')) continue;
			if (r.p.row_created_timestamp && new Date(r.p.row_created_timestamp.replace(' ', 'T')).getTime() > old) continue;
			del(`/objects/products/${r.p.id}`).catch(() => {});
		}
	}

	async function loadShop()
	{
		const [lists, items] = await Promise.all([
			get('/objects/shopping_lists'),
			get('/objects/shopping_list')
		]);
		S.data.lists = lists;
		S.data.shopping = items;
		if (!lists.some((l) => l.id == S.ui.listId) && lists.length) S.ui.listId = lists[0].id;
	}

	async function refresh(silent)
	{
		const btn = $('[data-act="refresh"]');
		if (btn) btn.classList.add('spin');
		try
		{
			const jobs = [loadStock()];
			if (flag('SHOPPINGLIST')) jobs.push(loadShop());
			for (const load of B.loaders) jobs.push(load());
			await Promise.all(jobs);
			S.loaded = true;
		}
		catch (e)
		{
			if (!silent) toast(e.message, { error: true });
		}
		finally
		{
			if (btn) btn.classList.remove('spin');
		}
		renderNav();
		renderView();
	}

	// ---------------------------------------------------------------- stock model

	// A real due date, not blank or Grocy's 2999-12-31 "never"
	const realDate = (s) => !!s && s.slice(0, 4) >= '1970' && s.slice(0, 4) < '2900';

	// How a due date reads, and how urgent it is. With a purchase date, frac is the share of
	// its shelf life that has passed, so the bar fills up over time.
	function dueInfo(due, purchased, product)
	{
		if (!realDate(due)) return null;
		const days = daysUntil(due);
		const expires = product && product.due_type == 2;
		let level = 'ok', label;
		if (days < 0)
		{
			level = 'red';
			label = expires ? `Expired ${-days}d ago` : `${-days} day${days === -1 ? '' : 's'} overdue`;
		}
		else if (days === 0)
		{
			level = 'red';
			label = expires ? 'Expires today' : 'Due today';
		}
		else
		{
			if (days <= C.dueSoonDays) level = 'warn';
			label = days === 1 ? (expires ? 'Expires tomorrow' : 'Due tomorrow') : `${expires ? 'Expires' : 'Due'} in ${days} days`;
		}
		let frac = null;
		if (realDate(purchased) && purchased.slice(0, 10) < due.slice(0, 10))
		{
			const span = (parseDay(due) - parseDay(purchased)) / 86400000;
			frac = Math.max(0.03, Math.min(1, (today() - parseDay(purchased)) / 86400000 / span));
		}
		return { days, level, label, frac, expires };
	}

	// Everything Basil shows about one product, from its stock entries
	function makeRow(p)
	{
		const ents = (S.data.entriesByProduct && S.data.entriesByProduct.get(String(p.id))) || [];
		const byLoc = new Map();
		let amount = 0, opened = 0, soonest = null;
		for (const e of ents)
		{
			const a = parseFloat(e.amount) || 0;
			amount += a;
			if (e.open == 1) opened += a;
			const k = String(e.location_id);
			if (!byLoc.has(k)) byLoc.set(k, { id: k, amount: 0, opened: 0, due: null });
			const l = byLoc.get(k);
			l.amount += a;
			if (e.open == 1) l.opened += a;
			if (realDate(e.best_before_date) && (!l.due || e.best_before_date < l.due)) l.due = e.best_before_date;
			if (realDate(e.best_before_date) && (!soonest || e.best_before_date < soonest.best_before_date)) soonest = e;
		}
		const locs = [...byLoc.values()].filter((l) => l.amount > 0).sort((a, b) => b.amount - a.amount);
		const latest = ents.reduce((m, e) => (e.purchased_date && (!m || e.purchased_date > m) ? e.purchased_date : m), null);
		const min = parseFloat(p.min_stock_amount) || 0;
		const low = min > 0 && amount <= min;
		const due = soonest ? dueInfo(soonest.best_before_date, soonest.purchased_date, p) : null;
		const locSummary = locs.length === 1 ? (loc(locs[0].id) || {}).name || ''
			: locs.length ? locs.map((l) => `${(loc(l.id) || {}).name || '?'} ${nf.format(l.amount)}`).join(' · ')
			: (loc(p.location_id) || {}).name || '';
		return {
			p, amount, opened, locs, locIds: locs.length ? locs.map((l) => l.id) : [], locSummary,
			low, min, restock: Math.max(1, Math.ceil(min - amount)), dnb: flagged(p, 'do_not_buy'),
			due, dueDate: soonest ? soonest.best_before_date : null, purchased: (soonest && soonest.purchased_date) || latest
		};
	}

	function productRows()
	{
		return S.data.rows || [];
	}

	const stripHtml = (h) => String(h || '').replace(/<[^>]*>/g, ' ');

	// Every word of the search appears in the product's name, group, locations, notes or barcodes
	function matchesQuery(row, q)
	{
		if (!q) return true;
		const p = row.p;
		const hay = [p.name, (grp(p.product_group_id) || {}).name, row.locSummary, (loc(p.location_id) || {}).name, stripHtml(p.description),
			...((S.data.barcodesByProduct && S.data.barcodesByProduct.get(String(p.id))) || [])].join(' ').toLowerCase();
		return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
	}

	// Restates a stock entry with some fields changed: Grocy replaces the whole entry
	function putEntry(e, changes)
	{
		const body = Object.assign({
			amount: parseFloat(e.amount),
			open: e.open == 1,
			best_before_date: (e.best_before_date || NEVER).slice(0, 10),
			purchased_date: e.purchased_date ? e.purchased_date.slice(0, 10) : undefined,
			price: e.price,
			location_id: e.location_id,
			shopping_location_id: e.shopping_location_id,
			note: e.note
		}, changes || {});
		Object.keys(body).forEach((k) => (body[k] == null) && delete body[k]);
		return put(`/stock/entry/${e.id}`, body);
	}

	// ---------------------------------------------------------------- shell

	let NAV = [], CLASSIC = [];
	function buildNav()
	{
	NAV = prefs.scanOnly && flag('STOCK') ? [{ id: 'scan', label: 'Scan', icon: 'scan', on: true }] : [
		{ id: 'scan', label: 'Scan', icon: 'scan', on: flag('STOCK') },
		{ id: 'stock', label: 'Stock', icon: 'box', on: flag('STOCK') },
		{ id: 'plan', label: 'Plan', icon: 'utensils', on: flag('RECIPES') },
		{ id: 'shop', label: 'Shop', icon: 'cart', on: flag('SHOPPINGLIST') },
		{ id: 'more', label: 'More', icon: 'grid', on: true }
	].filter((n) => n.on);

	CLASSIC = [
		{ href: '/recipes', label: 'Recipes', sub: 'Browse and cook', icon: 'book', on: flag('RECIPES') },
		{ href: '/choresoverview', label: 'Chores', sub: 'What needs doing', icon: 'home', on: flag('CHORES') },
		{ href: '/tasks', label: 'Tasks', sub: 'To-dos', icon: 'tasks', on: flag('TASKS') },
		{ href: '/batteriesoverview', label: 'Batteries', sub: 'Charge cycles', icon: 'battery', on: flag('BATTERIES') },
		{ href: '/calendar', label: 'Calendar', sub: 'Everything by date', icon: 'calendar', on: flag('CALENDAR') },
		{ href: '/stockjournal', label: 'Stock journal', sub: 'Every booking', icon: 'journal', on: flag('STOCK') },
		{ href: '/products', label: 'Master data', sub: 'Products, locations, units', icon: 'db', on: true },
		{ href: '/stocksettings', label: 'Settings', sub: 'Stock, shopping, recipes', icon: 'settings', on: true },
		{ href: '/stockoverview', label: 'Open Grocy', sub: 'The full Grocy interface', icon: 'external', on: true }
	].filter((n) => n.on);
	}

	function shopBadge()
	{
		return S.data.shopping.filter((i) => i.shopping_list_id == S.ui.listId && i.done != 1).length;
	}

	function renderShell()
	{
		document.documentElement.dataset.theme = S.theme;
		document.body.classList.toggle('scan-only', NAV.length === 1);
		$('#app').innerHTML = `
			<div class="shell">
				<nav class="sidenav" aria-label="Main"></nav>
				<main class="main"><div class="page" id="view"></div></main>
			</div>
			<nav class="tabbar" aria-label="Main"></nav>
			<div class="toasts" aria-live="polite"></div>`;
		renderNav();
	}

	// Three twinkling stars: meal ideas are ready
	const NEWS = '<span class="sparkles" aria-label="meal ideas ready"><i></i><i></i><i></i></span>';

	function renderNav()
	{
		const badge = shopBadge();
		const side = $('.sidenav');
		const bar = $('.tabbar');
		if (!side) return;
		side.innerHTML = `
			<a class="brand" href="#/stock" aria-label="Basil">${brandMark()}</a>
			${NAV.map((n) => `<a class="nav-item ${S.route === n.id ? 'active' : ''}" href="#/${n.id}">${icon(n.icon)}<span>${n.label}</span>${n.id === 'shop' && badge ? `<span class="count">${badge}</span>` : ''}${n.id === 'plan' && S.ui.planNews ? NEWS : ''}</a>`).join('')}
			${LINKS ? `<div class="nav-label">In Grocy</div>
			${CLASSIC.slice(0, -1).map((n) => `<a class="nav-item" href="${U(n.href)}">${icon(n.icon)}<span>${n.label}</span></a>`).join('')}
			<div class="spacer"></div>
			<a class="nav-item" href="${U(CLASSIC[CLASSIC.length - 1].href)}">${icon('external')}<span>Open Grocy</span></a>` : ''}`;
		bar.style.gridTemplateColumns = `repeat(${NAV.length}, 1fr)`;
		bar.innerHTML = NAV.map((n) => `
			<a class="tab ${S.route === n.id ? 'active' : ''}" href="#/${n.id}">
				<span class="pill ${n.id === 'plan' && S.ui.planNews ? 'news' : ''}">${icon(n.icon)}${n.id === 'shop' && badge ? `<span class="badge">${badge}</span>` : ''}${n.id === 'plan' && S.ui.planNews ? NEWS : ''}</span>${n.label}
			</a>`).join('');
	}

	function topbar(title, extra)
	{
		return `
			<header class="topbar">
				<a class="brand" href="#/stock" aria-label="Basil">${brandMark()}</a>
				<h1 class="page-title">${esc(title || '')}</h1>
				${extra || ''}
				<button class="icon-btn" data-act="refresh" title="Sync with Grocy">${icon('refresh')}</button>
				<button class="icon-btn" data-act="settings" title="Settings">${icon('settings')}</button>
			</header>`;
	}

	function renderView()
	{
		const v = $('#view');
		if (!v) return;
		const r = S.route;
		if (!S.loaded && r !== 'more')
		{
			v.innerHTML = topbar(NAV.find((n) => n.id === r)?.label) + `<div class="stack">${'<div class="skeleton"></div>'.repeat(5)}</div>`;
			return;
		}
		(B.views[r] || B.views.more)(v);
	}

	// ---------------------------------------------------------------- sheet & toast

	function openSheet(html)
	{
		closeSheet(true);
		const scrim = document.createElement('div');
		scrim.className = 'scrim';
		const sheet = document.createElement('div');
		sheet.className = 'sheet';
		sheet.setAttribute('role', 'dialog');
		sheet.setAttribute('aria-modal', 'true');
		sheet.innerHTML = html;
		scrim.addEventListener('click', () => closeSheet());
		document.body.append(scrim, sheet);
		requestAnimationFrame(() => { scrim.classList.add('open'); sheet.classList.add('open'); });
		return sheet;
	}

	function closeSheet(instant)
	{
		emit('sheet-close');
		document.querySelectorAll('.scrim, .sheet').forEach((el) =>
		{
			if (instant) return el.remove();
			el.classList.remove('open');
			setTimeout(() => el.remove(), 260);
		});
	}

	function toast(msg, opts)
	{
		opts = opts || {};
		const host = $('.toasts');
		if (!host) return;
		const el = document.createElement('div');
		el.className = 'toast' + (opts.error ? ' err' : '');
		el.innerHTML = `${icon(opts.error ? 'alert' : 'checkCircle')}<span>${esc(msg)}</span>${opts.action ? `<button>${esc(opts.action)}</button>` : ''}`;
		if (opts.action) el.querySelector('button').addEventListener('click', () => { el.remove(); opts.onAction(); });
		host.append(el);
		setTimeout(() => el.remove(), opts.action ? 6000 : opts.error ? 5000 : 3000);
	}

	// ---------------------------------------------------------------- events

	const actions = {
		refresh: () => refresh(),
		theme: () =>
		{
			S.theme = S.theme === 'dark' ? 'light' : 'dark';
			localStorage.setItem('basil.theme', S.theme);
			document.documentElement.dataset.theme = S.theme;
			renderView();
		},
		flutter: () => flutter(),
		disconnect: () =>
		{
			localStorage.removeItem(STORE_KEY);
			location.reload();
		},
		connect: () => connect(),
		'connect-qr': () => scanKeyQr()
	};

	document.addEventListener('click', (e) =>
	{
		const el = e.target.closest('[data-act]');
		if (!el || el.disabled) return;
		const fn = actions[el.dataset.act];
		if (!fn) return;
		e.preventDefault();
		fn(el);
	});

	document.addEventListener('submit', (e) => e.preventDefault());

	document.addEventListener('keydown', (e) =>
	{
		if (e.key === 'Escape') closeSheet();
	});

	function route()
	{
		const r = (location.hash.replace(/^#\/?/, '') || 'stock').split('?')[0];
		const prev = S.route;
		S.route = NAV.some((n) => n.id === r) ? r : NAV.some((n) => n.id === 'stock') ? 'stock' : NAV[0].id;
		emit('leave', prev, S.route);
		closeSheet(true);
		renderNav();
		renderView();
		emit('route', S.route, prev);
		if (S.loaded && prev !== S.route && (S.route === 'stock' || S.route === 'shop')) refresh(true);
		window.scrollTo(0, 0);
	}

	window.addEventListener('hashchange', route);

	// Refresh quietly when the tab comes back into view
	document.addEventListener('visibilitychange', () =>
	{
		// Let the camera go while Basil is out of sight, and take it back after
		emit(document.visibilityState);
		if (document.visibilityState === 'visible' && S.loaded) refresh(true);
	});

	Object.assign(B, {
		C, S, ASSETS, API: () => API, PROXIED, STANDALONE, LINKS, U, flag, NEVER, api, get, post, put, del, on, emit,
		esc, $, b64, nf, byName, debounce, icon, ICONS, brandMark, flutter, hue, imgTag, hydrateImages, thumb, recipeThumb,
		iso, parseDay, today, addDays, daysUntil, fmtDay, loc, grp, qu, quName, amountText,
		loadStock, loadShop, refresh, dueInfo, productRows, makeRow, matchesQuery, realDate, stripHtml, putEntry, isParent,
		renderNav, renderShell, topbar, renderView, openSheet, closeSheet, toast, actions, route, restart,
		prefs, setPref, aiReady, raw, httpError, truthy, ufv, flagged, ensureUserfields,
		productPictureUrl, shrinkImage, newPictureName, setProductPicture, uploadUserfile, choosePhoto, viewPhoto,
		labels, printEntry, printProduct, sound, buzz, dialog, confirmDialog, pickDialog, numberDialog, dateDialog,
		loadScriptOnce, qrSvg, STORE_KEY, VERSION, classic: () => CLASSIC
	});

	// ---------------------------------------------------------------- boot

	// Standalone: read what the Blade page would have injected from the API instead
	async function loadRemoteConfig()
	{
		const [config, settings, user] = await Promise.all([get('/system/config'), get('/user/settings'), get('/user').catch(() => null)]);
		C.featureFlags = {};
		for (const k of Object.keys(config))
		{
			if (k.startsWith('FEATURE_FLAG_')) C.featureFlags['GROCY_' + k] = !!config[k];
		}
		C.currency = config.CURRENCY || C.currency;
		C.calendarFirstDayOfWeek = config.CALENDAR_FIRST_DAY_OF_WEEK != null ? String(config.CALENDAR_FIRST_DAY_OF_WEEK) : '';
		if (config.LOCALE) C.locale = String(config.LOCALE).replace('_', '-');
		C.userSettings = settings || {};
		const u = Array.isArray(user) ? user[0] : user;
		C.userName = u ? (u.display_name || u.username) : '';
		C.dueSoonDays = parseInt(C.userSettings.stock_due_soon_days || 5, 10);
	}

	// The add-on can't fix its own settings from here, so say what to change in Home Assistant
	function renderProxyError(e)
	{
		document.documentElement.dataset.theme = S.theme;
		const refused = !(e instanceof TypeError) && /401|unauthor/i.test(e.message);
		$('#app').innerHTML = `
			<div style="min-height:100vh;display:grid;place-items:center;padding:20px">
				<div class="card" style="width:min(480px,100%);padding:28px">
					<div class="brand" style="margin-bottom:10px;--logo-h:36px">${brandMark()}</div>
					<p style="color:var(--danger);font-weight:700;margin:0 0 8px">${refused ? 'Grocy refused the API key.' : "Basil can't reach Grocy."}</p>
					<p class="muted" style="margin:0 0 16px">${refused
						? 'Check <b>Grocy API key</b> in the Basil add-on’s Configuration tab.'
						: 'Check <b>Grocy URL</b> in the Basil add-on’s Configuration tab, and that the Grocy add-on has a port set under <b>Network</b>.'}</p>
					<p class="faint" style="margin:0 0 16px;font-size:13px">${esc(e.message)}</p>
					<button class="btn primary block" data-act="retry">Try again</button>
				</div>
			</div>`;
	}

	function renderConnect(error)
	{
		document.documentElement.dataset.theme = S.theme;
		const askUrl = !C.apiBase;
		$('#app').innerHTML = `
			<div style="min-height:100vh;display:grid;place-items:center;padding:20px">
				<form class="card" id="connect" style="width:min(440px,100%);padding:28px">
					<div class="brand" style="margin-bottom:10px;--logo-h:36px">${brandMark()}</div>
					<p class="muted" style="margin:0 0 20px">Connect to your Grocy server. In Grocy, open <i>Manage API keys</i> from settings, create a key and show its QR code.</p>
					${askUrl ? `<div class="field"><label for="c-url">Grocy URL</label><input id="c-url" inputmode="url" autocomplete="url" placeholder="http://homeassistant.local:9192" value="${esc(C.serverUrl || '')}"></div>` : ''}
					<div class="field"><label for="c-key">API key</label><input id="c-key" autocomplete="off" spellcheck="false" value="${esc(C.apiKey || '')}"></div>
					<p class="warn-text" id="c-http" hidden>Unencrypted HTTP! Fine on your home network; use HTTPS for remote access.</p>
					${B.cameraUnavailable && !B.cameraUnavailable() ? `<button class="btn block" data-act="connect-qr" style="margin-bottom:14px">${icon('qr')}Scan the API key's QR code</button>` : ''}
					${askUrl ? `<p class="faint" style="margin:-4px 0 16px;font-size:13px">Or paste the text behind an API key's QR code (<code>URL|key</code>) into the URL field.</p>` : ''}
					${error ? `<p style="color:var(--danger);margin:0 0 14px">${esc(error)}</p>` : ''}
					<button class="btn primary block" data-act="connect">Connect</button>
					<p class="faint" style="margin:14px 0 0;font-size:13px">The key is stored in this browser only.</p>
				</form>
			</div>`;
		const url = $('#c-url');
		const warn = () => { $('#c-http').hidden = !/^http:\/\//i.test((url ? url.value : '') || location.href) || (!url && location.protocol === 'https:'); };
		if (url) url.addEventListener('input', warn);
		warn();
	}

	// Grocy's API key QR code: "<grocy>/api|<key>"
	function parseKeyQr(text)
	{
		text = String(text || '').trim();
		if (!text) throw new Error('Empty QR code scanned.');
		const parts = text.split('|');
		if (parts.length !== 2) throw new Error('Not a Grocy API QR code. In Grocy, open Manage API keys and tap the QR code button.');
		const [url, key] = parts.map((x) => x.trim());
		if (!key || /\s/.test(key)) throw new Error('Grocy API key in QR code looks invalid. Try regenerating the key in Grocy.');
		try { if (!/^https?:$/.test(new URL(url).protocol)) throw new Error('not http'); }
		catch (e) { throw new Error('Invalid server URL in QR code: ' + url); }
		return { url, key };
	}

	function scanKeyQr()
	{
		B.openCameraSheet((code) =>
		{
			try
			{
				const { url, key } = parseKeyQr(code);
				if ($('#c-url')) $('#c-url').value = url;
				$('#c-key').value = key;
				connect();
			}
			catch (e) { renderConnect(e.message); }
		}, { title: 'Scan the API key', hint: 'In Grocy: Manage API keys, then the QR code button' });
	}

	async function connect()
	{
		// Grocy's API key QR code holds "<grocy>/api|<key>", as Basil for Android reads it
		let url = $('#c-url') ? $('#c-url').value.trim() : '';
		let key = $('#c-key').value.trim();
		if (url.includes('|'))
		{
			[url, key] = url.split('|').map((x) => x.trim());
		}
		else if (key.includes('|'))
		{
			key = key.split('|').pop().trim();
		}
		C.serverUrl = url.replace(/\/api\/?$/, '').replace(/\/+$/, '');
		C.apiKey = key;
		if ((!C.apiBase && !C.serverUrl) || !C.apiKey) return renderConnect(C.apiBase ? 'Enter an API key.' : 'Enter the Grocy URL and an API key.');
		setServer();
		try
		{
			await loadRemoteConfig();
			localStorage.setItem(STORE_KEY, JSON.stringify({ serverUrl: C.serverUrl, apiKey: C.apiKey }));
			const [info, products, locations] = await Promise.all([get('/system/info').catch(() => null), get('/objects/products').catch(() => []), get('/objects/locations').catch(() => [])]);
			await start();
			const version = info && info.grocy_version ? info.grocy_version.Version : '';
			toast(`Found Grocy ${version} · ${products.length} products · ${locations.length} locations`.replace('  ', ' '));
		}
		catch (e)
		{
			renderConnect(e instanceof TypeError
				? `Couldn't reach Grocy at ${C.serverUrl || API}. Check the address, that Grocy's port is open, and that both use http or both https.`
				: `Grocy answered but refused: ${e.message}. Check the API key.`);
		}
	}

	async function start()
	{
		buildNav();
		renderShell();
		route();
		await ensureUserfields();
		refresh();
	}

	// Settings that change the tabs (Scan only) rebuild the shell
	function restart()
	{
		buildNav();
		renderShell();
		route();
	}

	new MutationObserver(() => hydrateImages()).observe(document.getElementById('app').parentNode, { childList: true, subtree: true });

	// Inside Home Assistant's panel frame, links to Grocy open in a new tab
	document.addEventListener('click', (e) =>
	{
		const a = e.target.closest('a[href]');
		if (a && window.top !== window && !a.getAttribute('href').startsWith('#'))
		{
			a.target = '_blank';
			a.rel = 'noopener';
		}
	}, true);

	function boot()
	{
		if (PROXIED)
		{
			const go = () => loadRemoteConfig().then(start, renderProxyError);
			actions.retry = go;
			go();
		}
		else if (STANDALONE && !((C.serverUrl || C.apiBase) && C.apiKey))
		{
			renderConnect();
		}
		else if (STANDALONE)
		{
			loadRemoteConfig().then(start, (e) => renderConnect(`Couldn't connect: ${e.message}`));
		}
		else
		{
			start();
		}
	}

	// The area files register their views and actions as they load, after this file
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
	else setTimeout(boot);
})();
