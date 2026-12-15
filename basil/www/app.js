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
	let DUE_SOON_DAYS = parseInt(C.userSettings.stock_due_soon_days || 5, 10);
	const NEVER = '2999-12-31';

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
			throw new Error((json && json.error_message) || res.statusText || 'Request failed');
		}
		return json;
	}

	const api = window.BasilMockApi || serverApi;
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
			stockLocations: [], missing: [], missingById: new Map(),
			lists: [], shopping: [], mealplan: [], recipes: [], sections: [], fulfillment: []
		},
		ui: {
			q: '', loc: 'all', showAll: false, onlyLow: false, onlyDue: false, group: 'all',
			listId: 1, lowOpen: true, dueOpen: false,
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

	// ---------------------------------------------------------------- loading

	async function loadStock()
	{
		const due = DUE_SOON_DAYS;
		const [products, locations, groups, qus, stock, stockLocations, volatile] = await Promise.all([
			get('/objects/products?query[]=active=1&order=name:asc'),
			get('/objects/locations?query[]=active=1&order=name:asc'),
			get('/objects/product_groups?query[]=active=1&order=name:asc'),
			get('/objects/quantity_units'),
			get('/stock'),
			get('/objects/stock_current_locations'),
			get('/stock/volatile?due_soon_days=' + due)
		]);
		const d = S.data;
		d.products = products.sort(byName);
		d.productsById = new Map(products.map((p) => [String(p.id), p]));
		d.locations = locations.sort(byName);
		d.groups = groups.sort(byName);
		d.qus = qus;
		d.stock = stock;
		d.stockById = new Map(stock.map((s) => [String(s.product_id), s]));
		d.stockLocations = stockLocations;
		d.missing = volatile.missing_products || [];
		d.missingById = new Map(d.missing.map((m) => [String(m.id), m]));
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

	function weekRange(offset)
	{
		const t = today();
		const first = C.calendarFirstDayOfWeek !== '' ? parseInt(C.calendarFirstDayOfWeek, 10) : 1;
		const start = addDays(t, -((t.getDay() - first + 7) % 7) + offset * 7);
		return { start, end: addDays(start, 6) };
	}

	async function loadPlan()
	{
		const { start, end } = weekRange(S.ui.weekOffset);
		const [plan, recipes, sections, fulfillment] = await Promise.all([
			get(`/objects/meal_plan?query[]=day>=${iso(start)}&query[]=day<=${iso(end)}`),
			get('/objects/recipes?query[]=type=normal'),
			get('/objects/meal_plan_sections'),
			get('/recipes/fulfillment').catch(() => [])
		]);
		S.data.mealplan = plan;
		S.data.recipes = recipes;
		S.data.sections = sections.sort((a, b) => (a.sort_number || 0) - (b.sort_number || 0));
		S.data.fulfillment = fulfillment;
	}

	async function refresh(silent)
	{
		const btn = $('[data-act="refresh"]');
		if (btn) btn.classList.add('spin');
		try
		{
			const jobs = [loadStock()];
			if (flag('SHOPPINGLIST')) jobs.push(loadShop());
			if (S.route === 'plan') jobs.push(loadPlan());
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

	function dueInfo(row, product)
	{
		if (!row || !row.best_before_date || row.best_before_date.startsWith(NEVER) || !(row.amount > 0)) return null;
		const days = daysUntil(row.best_before_date);
		const expires = product && product.due_type == 2;
		let level = 'ok', label;
		if (days < 0)
		{
			level = 'red';
			label = expires ? `Expired ${-days}d ago` : `Overdue ${-days}d`;
		}
		else if (days === 0)
		{
			level = 'red';
			label = expires ? 'Expires today' : 'Due today';
		}
		else
		{
			if (days <= DUE_SOON_DAYS) level = 'warn';
			label = `Due in ${days} day${days === 1 ? '' : 's'}`;
		}
		const span = Math.max(parseInt(product && product.default_best_before_days, 10) || 0, 14);
		const frac = Math.max(0.03, Math.min(1, days / span));
		return { days, level, label, frac, expires };
	}

	function productRows()
	{
		const d = S.data;
		const rows = [];
		const seen = new Set();
		for (const s of d.stock)
		{
			const p = s.product || d.productsById.get(String(s.product_id));
			if (!p) continue;
			seen.add(String(p.id));
			rows.push(makeRow(p, s));
		}
		for (const p of d.products)
		{
			if (seen.has(String(p.id))) continue;
			rows.push(makeRow(p, null));
		}
		return rows;
	}

	function makeRow(p, s)
	{
		const agg = s && s.is_aggregated_amount == 1;
		const amount = s ? parseFloat(agg ? s.amount_aggregated : s.amount) || 0 : 0;
		const opened = s ? parseFloat(agg ? s.amount_opened_aggregated : s.amount_opened) || 0 : 0;
		const locIds = S.data.stockLocations.filter((x) => x.product_id == p.id && x.amount > 0).map((x) => String(x.location_id));
		const low = S.data.missingById.has(String(p.id));
		const due = dueInfo(s, p);
		let rank = 5;
		if (due && due.level === 'red') rank = 0;
		else if (due && due.level === 'warn') rank = 1;
		else if (low && amount > 0) rank = 2;
		else if (amount > 0) rank = 3;
		return { p, s, amount, opened, locIds: locIds.length ? locIds : (amount > 0 ? [String(p.location_id)] : []), low, due, rank };
	}

	function matchesQuery(row, q)
	{
		if (!q) return true;
		const hay = (row.p.name + ' ' + (grp(row.p.product_group_id) || {}).name + ' ' + (row.p.description || '')).toLowerCase();
		return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
	}

	// ---------------------------------------------------------------- shell

	let NAV = [], CLASSIC = [];
	function buildNav()
	{
	NAV = [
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
		$('#app').innerHTML = `
			<div class="shell">
				<nav class="sidenav" aria-label="Main"></nav>
				<main class="main"><div class="page" id="view"></div></main>
			</div>
			<nav class="tabbar" aria-label="Main"></nav>
			<div class="toasts" aria-live="polite"></div>`;
		renderNav();
	}

	function renderNav()
	{
		const badge = shopBadge();
		const side = $('.sidenav');
		const bar = $('.tabbar');
		if (!side) return;
		side.innerHTML = `
			<a class="brand" href="#/stock" aria-label="Basil">${brandMark()}</a>
			${NAV.map((n) => `<a class="nav-item ${S.route === n.id ? 'active' : ''}" href="#/${n.id}">${icon(n.icon)}<span>${n.label}</span>${n.id === 'shop' && badge ? `<span class="count">${badge}</span>` : ''}</a>`).join('')}
			${LINKS ? `<div class="nav-label">In Grocy</div>
			${CLASSIC.slice(0, -1).map((n) => `<a class="nav-item" href="${U(n.href)}">${icon(n.icon)}<span>${n.label}</span></a>`).join('')}
			<div class="spacer"></div>
			<a class="nav-item" href="${U(CLASSIC[CLASSIC.length - 1].href)}">${icon('external')}<span>Open Grocy</span></a>` : ''}`;
		bar.style.gridTemplateColumns = `repeat(${NAV.length}, 1fr)`;
		bar.innerHTML = NAV.map((n) => `
			<a class="tab ${S.route === n.id ? 'active' : ''}" href="#/${n.id}">
				<span class="pill">${icon(n.icon)}${n.id === 'shop' && badge ? `<span class="badge">${badge}</span>` : ''}</span>${n.label}
			</a>`).join('');
	}

	function topbar(title, extra)
	{
		return `
			<header class="topbar">
				<a class="brand" href="#/stock" aria-label="Basil">${brandMark()}</a>
				<h1 class="page-title">${esc(title || '')}</h1>
				${extra || ''}
				<button class="icon-btn" data-act="theme" title="Toggle theme">${icon(S.theme === 'dark' ? 'sun' : 'moon')}</button>
				<button class="icon-btn" data-act="refresh" title="Refresh">${icon('refresh')}</button>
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
		if (r === 'stock') renderStock(v);
		else if (r === 'shop') renderShop(v);
		else if (r === 'plan') renderPlan(v);
		else if (r === 'scan') renderScan(v);
		else renderMore(v);
	}

	// ---------------------------------------------------------------- Stock view

	function renderStock(v)
	{
		v.innerHTML = `
			${topbar('Stock')}
			<div class="stock-controls">
				<label class="search">
					${icon('search')}
					<input id="stock-q" type="search" placeholder="Search products or scan a barcode" autocomplete="off" value="${esc(S.ui.q)}">
					${S.ui.q ? `<button class="icon-btn" data-act="clear-q" title="Clear">${icon('x')}</button>`
						: cameraUnavailable() ? `<span class="hint">${icon('qr')}</span>`
						: `<button class="icon-btn hint" data-act="cam-search" title="Scan a barcode with the camera">${icon('camera')}</button>`}
				</label>
				<div id="stock-dyn"></div>
			</div>
			<div id="stock-list"></div>
			<a class="fab" href="#/scan" title="Scan in">${icon('plus')}</a>`;
		renderStockDynamic();
	}

	function renderStockDynamic()
	{
		const dyn = $('#stock-dyn');
		if (!dyn) return;
		const keepScroll = [...dyn.querySelectorAll('.scroller')].map((s) => s.scrollLeft);
		const all = productRows().filter((r) => matchesQuery(r, S.ui.q));
		const visibleBase = all.filter((r) => S.ui.showAll || S.ui.q || r.amount > 0 || r.low);

		const tiles = [{ id: 'all', name: 'All', icon: 'archive', rows: visibleBase }]
			.concat(S.data.locations.map((l) => ({ id: String(l.id), name: l.name, icon: 'pin', rows: visibleBase.filter((r) => r.locIds.includes(String(l.id))) })));

		const lowCount = all.filter((r) => r.low).length;
		const dueCount = all.filter((r) => r.due && r.due.level !== 'ok').length;
		const usedGroups = S.data.groups.filter((g) => visibleBase.some((r) => r.p.product_group_id == g.id));

		dyn.innerHTML = `
			<div class="scroller">
				${tiles.map((t) =>
				{
					const low = t.rows.filter((r) => r.low).length;
					return `<button class="loc-tile ${S.ui.loc === t.id ? 'active' : ''}" data-act="loc" data-id="${t.id}">
						<div class="name">${icon(t.icon)}${esc(t.name)}</div>
						<div class="num">${t.rows.length}${low ? `<span class="low">${low} low</span>` : ''}</div>
					</button>`;
				}).join('')}
			</div>
			<div class="scroller">
				<button class="chip" data-act="toggle-all">${icon(S.ui.showAll ? 'archive' : 'checkCircle')}${S.ui.showAll ? 'All products' : 'In stock'} ${icon('swap')}</button>
				<button class="chip ${S.ui.onlyDue ? 'on' : ''}" data-act="only-due">${icon('clock')}Due soon (${dueCount})</button>
				<button class="chip ${S.ui.onlyLow ? 'on' : ''}" data-act="only-low">${icon('alert')}Low stock (${lowCount})</button>
				<button class="chip ${S.ui.group === 'all' ? 'on' : ''}" data-act="group" data-id="all">All groups</button>
				${usedGroups.map((g) => `<button class="chip ${S.ui.group == g.id ? 'on' : ''}" data-act="group" data-id="${g.id}">${esc(g.name)}</button>`).join('')}
			</div>`;
		dyn.querySelectorAll('.scroller').forEach((s, i) => { s.scrollLeft = keepScroll[i] || 0; });

		let rows = visibleBase;
		if (S.ui.loc !== 'all') rows = rows.filter((r) => r.locIds.includes(S.ui.loc));
		if (S.ui.onlyLow) rows = rows.filter((r) => r.low);
		if (S.ui.onlyDue) rows = rows.filter((r) => r.due && r.due.level !== 'ok');
		if (S.ui.group !== 'all') rows = rows.filter((r) => r.p.product_group_id == S.ui.group);
		rows.sort((a, b) => a.rank - b.rank || (a.due && b.due ? a.due.days - b.due.days : 0) || byName(a.p, b.p));

		const list = $('#stock-list');
		if (!rows.length)
		{
			list.innerHTML = `<div class="empty">${icon('box')}<div>${S.ui.q ? `Nothing matches “${esc(S.ui.q)}”` : 'Nothing here yet'}</div></div>`;
			return;
		}
		list.innerHTML = `<div class="grid">${rows.map(productCard).join('')}</div>`;
	}

	function productCard(r)
	{
		const p = r.p;
		const locNames = r.locIds.map((id) => (loc(id) || {}).name).filter(Boolean);
		const meta = [locNames.join(', ') || (loc(p.location_id) || {}).name, (grp(p.product_group_id) || {}).name].filter(Boolean).join(' • ');
		const tags = [];
		if (r.opened > 0) tags.push(`<span class="tag green">Opened${r.opened !== r.amount ? ' ' + nf.format(r.opened) : ''}</span>`);
		if (r.low) tags.push('<span class="tag">Low stock</span>');
		if (r.due && r.due.level === 'red') tags.push(`<span class="tag red">${esc(r.due.label)}</span>`);
		const cls = r.due && r.due.level === 'red' ? 'bad' : (r.due && r.due.level === 'warn') || r.low ? 'warn' : '';
		return `
			<button class="card product-card ${cls} ${r.amount > 0 ? '' : 'out'}" data-act="product" data-id="${p.id}">
				${thumb(p)}
				<div class="body">
					<div class="title">${esc(p.name)}</div>
					<div class="meta">${esc(meta)}</div>
					<div class="row"><span class="amount">${r.amount > 0 ? esc(amountText(r.amount, p.qu_id_stock)) : 'Out of stock'}</span>${tags.join('')}</div>
					${r.due && r.due.level !== 'red' ? `
					<div class="duebar">
						<div class="track"><div class="fill ${r.due.level === 'warn' ? 'warn' : ''}" style="width:${(r.due.frac * 100).toFixed(1)}%"></div></div>
						<span class="lbl ${r.due.level === 'warn' ? 'warn' : ''}">${esc(r.due.label)}</span>
					</div>` : ''}
				</div>
			</button>`;
	}

	// ---------------------------------------------------------------- Product sheet

	async function openProduct(id)
	{
		const p = S.data.productsById.get(String(id));
		if (!p) return;
		const sheet = openSheet(`<h2>${esc(p.name)}</h2><div class="skeleton"></div>`);
		try
		{
			const [details, entries] = await Promise.all([
				get(`/stock/products/${id}`),
				get(`/stock/products/${id}/entries`)
			]);
			if (!sheet.isConnected) return;
			sheet.innerHTML = productSheetHtml(p, details, entries);
		}
		catch (e)
		{
			sheet.innerHTML = `<h2>${esc(p.name)}</h2><div class="empty">${esc(e.message)}</div>`;
		}
	}

	function productSheetHtml(p, details, entries)
	{
		const amount = parseFloat(details.stock_amount) || 0;
		const opened = parseFloat(details.stock_amount_opened) || 0;
		const inList = S.data.shopping.some((i) => i.product_id == p.id && i.shopping_list_id == S.ui.listId && i.done != 1);
		const location = details.location ? details.location.name : (loc(p.location_id) || {}).name || '';
		const batches = (entries || []).slice().sort((a, b) => a.best_before_date.localeCompare(b.best_before_date));
		const batchHtml = batches.slice(0, 8).map((e) =>
		{
			const never = e.best_before_date.startsWith(NEVER);
			const sealed = e.open == 1 ? 'opened' : 'sealed';
			return `<div class="batch"><b>${never ? 'No due date' : 'Due ' + esc(fmtDay(parseDay(e.best_before_date)))}</b><span>${nf.format(e.amount)} ${sealed}${e.location_id != p.location_id && loc(e.location_id) ? ' · ' + esc(loc(e.location_id).name) : ''}</span></div>`;
		}).join('');

		return `
			<div class="grab"></div>
			<h2>${esc(p.name)}</h2>
			<div class="sheet-head">
				${thumb(p, 240, 'lg')}
				<div class="action-grid">
					<button class="btn" data-act="p-open" data-id="${p.id}" ${amount - opened > 0 ? '' : 'disabled'}>${icon('open')}Open</button>
					<button class="btn ${inList ? 'primary' : ''}" data-act="p-shop" data-id="${p.id}">${icon(inList ? 'check' : 'cart')}${inList ? 'On list' : 'Shop'}</button>
					${LINKS || window.BasilMockApi ? `<button class="btn" data-act="p-code" data-id="${p.id}">${icon('qr')}Code</button>` : ''}
					<button class="btn" data-act="p-spoil" data-id="${p.id}" ${amount > 0 ? '' : 'disabled'}>${icon('trash')}Spoiled</button>
				</div>
			</div>
			${batchHtml ? `<div class="batches">${batchHtml}</div>` : ''}
			${batches.length > 8 ? `<div class="faint" style="margin:6px 4px">+${batches.length - 8} more batches</div>` : ''}
			<div class="stepper">
				<div class="what">
					<div class="big">${esc(amountText(amount, p.qu_id_stock)) || nf.format(amount)}</div>
					<div class="muted">${esc(location)}${details.last_price ? ` · last ${esc(new Intl.NumberFormat(C.locale, { style: 'currency', currency: C.currency || 'USD' }).format(details.last_price))}` : ''}</div>
				</div>
				<button class="round" data-act="p-consume" data-id="${p.id}" title="Consume 1" ${amount > 0 ? '' : 'disabled'}>${icon('minus')}</button>
				<button class="round" data-act="p-add" data-id="${p.id}" title="Add 1">${icon('plus')}</button>
			</div>
			${LINKS ? `<div class="action-grid" style="margin-top:14px">
				<a class="btn" href="${U('/product/' + p.id + (STANDALONE || PROXIED ? '' : '?returnto=' + encodeURIComponent('/basil')))}">${icon('pencil')}Edit product</a>
				<a class="btn" href="${U('/stockentries?product=' + p.id)}">${icon('journal')}Stock entries</a>
			</div>` : ''}`;
	}

	async function stockAction(kind, id)
	{
		const p = S.data.productsById.get(String(id));
		const paths = { 'p-add': 'add', 'p-consume': 'consume', 'p-open': 'open', 'p-spoil': 'consume' };
		const body = { amount: 1 };
		if (kind === 'p-spoil') body.spoiled = true;
		if (kind === 'p-add' && p && p.default_best_before_days > 0)
		{
			body.best_before_date = iso(addDays(today(), parseInt(p.default_best_before_days, 10)));
		}
		try
		{
			const log = await post(`/stock/products/${id}/${paths[kind]}`, body);
			const tid = Array.isArray(log) && log.length ? log[0].transaction_id : null;
			const verb = { 'p-add': 'Added 1', 'p-consume': 'Used 1', 'p-open': 'Opened 1', 'p-spoil': 'Marked 1 spoiled' }[kind];
			toast(`${verb} · ${p ? p.name : ''}`, tid ? { action: 'Undo', onAction: () => undoTransaction(tid, id) } : {});
			await loadStock();
			renderView();
			reopenProductIfOpen(id);
		}
		catch (e)
		{
			toast(e.message, { error: true });
		}
	}

	async function undoTransaction(tid, productId)
	{
		try
		{
			await post(`/stock/transactions/${tid}/undo`);
			toast('Undone');
			await loadStock();
			renderView();
			if (productId) reopenProductIfOpen(productId);
		}
		catch (e)
		{
			toast(e.message, { error: true });
		}
	}

	function reopenProductIfOpen(id)
	{
		const sheet = $('.sheet.open');
		if (sheet && sheet.dataset.product == id)
		{
			Promise.all([get(`/stock/products/${id}`), get(`/stock/products/${id}/entries`)]).then(([d, e]) =>
			{
				if (sheet.isConnected) sheet.innerHTML = productSheetHtml(S.data.productsById.get(String(id)), d, e);
			});
		}
	}

	function showCode(id)
	{
		const p = S.data.productsById.get(String(id));
		const src = window.BasilMockApi
			? 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" shape-rendering="crispEdges"><rect width="21" height="21" fill="#fff"/>${Array.from({ length: 160 }, (_, i) => (hue(p.name + i) % 2 ? `<rect x="${i % 13 + 4}" y="${Math.floor(i / 13) + 4}" width="1" height="1"/>` : '')).join('')}<path d="M1 1h7v7H1zM13 1h7v7h-7zM1 13h7v7H1z" fill="none" stroke="#000"/></svg>`)
			: U(`/product/${id}/grocycode?size=200`);
		openSheet(`
			<div class="grab"></div>
			<h2>${esc(p.name)}</h2>
			<div style="display:grid;place-items:center;gap:12px">
				<img src="${src}" alt="Grocycode" style="width:220px;height:220px;background:#fff;border-radius:16px;padding:10px;image-rendering:pixelated">
				<code class="muted">grcy:p:${p.id}</code>
			</div>`);
	}

	// ---------------------------------------------------------------- Shop view

	function renderShop(v)
	{
		const d = S.data;
		const items = d.shopping.filter((i) => i.shopping_list_id == S.ui.listId);
		const open = items.filter((i) => i.done != 1);
		const done = items.filter((i) => i.done == 1);

		const groups = new Map();
		for (const it of open.concat(done))
		{
			const p = it.product_id ? d.productsById.get(String(it.product_id)) : null;
			const g = p && grp(p.product_group_id);
			const key = g ? g.name : (p ? 'Other' : 'Notes');
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key).push(it);
		}
		const sortedGroups = [...groups.entries()].sort((a, b) => a[0] === 'Notes' ? 1 : b[0] === 'Notes' ? -1 : a[0].localeCompare(b[0]));

		const listPicker = d.lists.length > 1
			? `<select class="chip" data-act-change="list" aria-label="Shopping list">${d.lists.map((l) => `<option value="${l.id}" ${l.id == S.ui.listId ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`
			: '';

		const lowRows = d.missing.map((m) => ({ m, p: d.productsById.get(String(m.id)) })).filter((x) => x.p);
		const dueRows = productRows().filter((r) => r.due && r.due.level !== 'ok').sort((a, b) => a.due.days - b.due.days);
		const listed = new Set(open.map((i) => String(i.product_id)));

		v.innerHTML = `
			${topbar('Shop')}
			<div class="list-head">
				${icon('cart')}<h2>${esc((d.lists.find((l) => l.id == S.ui.listId) || {}).name || 'Shopping list')}</h2>
				<span class="count-pill">${open.length}</span>
				${listPicker}
			</div>
			<div class="scroller" style="margin-bottom:6px">
				<button class="chip" data-act="shop-add">${icon('plus')}Add item</button>
				<button class="chip" data-act="shop-low" ${lowRows.length ? '' : 'disabled'}>${icon('listPlus')}Add low stock</button>
				<button class="chip" data-act="shop-clear" ${done.length ? '' : 'disabled'}>${icon('checks')}Clear done</button>
				${LINKS ? `<a class="chip" href="${U('/shoppinglist?list=' + S.ui.listId)}">${icon('external')}Open in Grocy</a>` : ''}
			</div>
			${items.length ? sortedGroups.map(([name, its]) => `
				<div class="section-label">${esc(name)}</div>
				<div class="grid">${its.map(shopItem).join('')}</div>`).join('') : `<div class="empty">${icon('cart')}<div>The list is empty</div></div>`}

			<button class="collapsible-head" data-act="toggle-low">${icon('alert')}Low stock <span class="count-pill">${lowRows.length}</span><span class="act">${S.ui.lowOpen ? 'Collapse' : 'Expand'} ${icon(S.ui.lowOpen ? 'chevU' : 'chevD')}</span></button>
			${S.ui.lowOpen ? `<div class="grid">${lowRows.map(({ m, p }) => `
				<div class="card shop-item">
					${thumb(p, 104, 'sm')}
					<div class="body"><div class="title">${esc(p.name)}</div><div class="meta">${nf.format(Math.max(m.amount_missing, 0))} missing · ${m.is_partly_in_stock == 1 ? 'some in stock' : 'none in stock'}</div></div>
					${listed.has(String(p.id)) ? `<span class="tag green">On list</span>` : `<button class="btn" data-act="shop-add-product" data-id="${p.id}" data-amount="${Math.max(1, Math.ceil(m.amount_missing))}">${icon('plus')}Add</button>`}
				</div>`).join('') || '<div class="faint" style="padding:0 6px">Nothing is below its minimum stock.</div>'}</div>` : ''}

			<button class="collapsible-head" data-act="toggle-due">${icon('clock')}Expiring soon <span class="count-pill">${dueRows.length}</span><span class="act">${S.ui.dueOpen ? 'Collapse' : 'Expand'} ${icon(S.ui.dueOpen ? 'chevU' : 'chevD')}</span></button>
			${S.ui.dueOpen ? `<div class="grid">${dueRows.map((r) => `
				<div class="card shop-item">
					${thumb(r.p, 104, 'sm')}
					<div class="body"><div class="title">${esc(r.p.name)}</div><div class="meta">${esc(r.due.label)} · ${esc(amountText(r.amount, r.p.qu_id_stock))}</div></div>
					${listed.has(String(r.p.id)) ? `<span class="tag green">On list</span>` : `<button class="btn" data-act="shop-add-product" data-id="${r.p.id}" data-amount="1">${icon('plus')}Add</button>`}
				</div>`).join('') || '<div class="faint" style="padding:0 6px">Nothing is due soon.</div>'}</div>` : ''}`;
	}

	function shopItem(it)
	{
		const p = it.product_id ? S.data.productsById.get(String(it.product_id)) : null;
		const s = p ? S.data.stockById.get(String(p.id)) : null;
		const inStock = s ? parseFloat(s.amount) || 0 : 0;
		const meta = p
			? [amountText(it.amount, it.qu_id || p.qu_id_purchase), `In stock: ${nf.format(inStock)}`, (loc(p.location_id) || {}).name].filter(Boolean).join(' • ')
			: '';
		const title = p ? p.name : (it.note || 'Note');
		return `
			<div class="card shop-item ${it.done == 1 ? 'done' : ''}">
				<button class="check ${it.done == 1 ? 'on' : ''}" data-act="shop-done" data-id="${it.id}" aria-label="Done">${icon('check')}</button>
				${p ? thumb(p, 104, 'sm') : ''}
				<div class="body">
					<div class="title">${esc(title)}</div>
					<div class="meta">${esc(meta)}${p && it.note ? ` · <i>${esc(it.note)}</i>` : ''}</div>
				</div>
				<button class="icon-btn" data-act="shop-del" data-id="${it.id}" title="Remove">${icon('trash')}</button>
			</div>`;
	}

	async function shopToggleDone(id)
	{
		const it = S.data.shopping.find((i) => i.id == id);
		if (!it) return;
		it.done = it.done == 1 ? 0 : 1;
		renderView();
		renderNav();
		try
		{
			await put(`/objects/shopping_list/${id}`, { done: it.done });
		}
		catch (e)
		{
			it.done = it.done == 1 ? 0 : 1;
			renderView();
			toast(e.message, { error: true });
		}
	}

	async function shopDelete(id)
	{
		const idx = S.data.shopping.findIndex((i) => i.id == id);
		if (idx < 0) return;
		const [it] = S.data.shopping.splice(idx, 1);
		renderView();
		renderNav();
		try
		{
			await del(`/objects/shopping_list/${id}`);
			const restore = Object.assign({}, it);
			delete restore.id;
			delete restore.row_created_timestamp;
			delete restore.userfields;
			toast('Removed from list', { action: 'Undo', onAction: async () => { await post('/objects/shopping_list', restore); await loadShop(); renderView(); renderNav(); } });
		}
		catch (e)
		{
			S.data.shopping.splice(idx, 0, it);
			renderView();
			toast(e.message, { error: true });
		}
	}

	async function shopAddProduct(productId, amount)
	{
		try
		{
			await post('/stock/shoppinglist/add-product', { product_id: parseInt(productId, 10), list_id: parseInt(S.ui.listId, 10), product_amount: parseFloat(amount) || 1 });
			const p = S.data.productsById.get(String(productId));
			toast(`Added ${p ? p.name : 'item'} to the list`);
			await loadShop();
			renderView();
			renderNav();
			reopenProductIfOpen(productId);
		}
		catch (e)
		{
			toast(e.message, { error: true });
		}
	}

	async function shopBulk(kind)
	{
		try
		{
			if (kind === 'low') await post('/stock/shoppinglist/add-missing-products', { list_id: parseInt(S.ui.listId, 10) });
			else await post('/stock/shoppinglist/clear', { list_id: parseInt(S.ui.listId, 10), done_only: true });
			toast(kind === 'low' ? 'Added everything below minimum stock' : 'Cleared done items');
			await loadShop();
			renderView();
			renderNav();
		}
		catch (e)
		{
			toast(e.message, { error: true });
		}
	}

	function openAddItem()
	{
		const sheet = openSheet(`
			<div class="grab"></div>
			<h2>Add to list</h2>
			<div class="field">
				<label for="add-q">Product or note</label>
				<input id="add-q" autocomplete="off" placeholder="Start typing…">
			</div>
			<div class="suggest" id="add-suggest"></div>
			<div class="field">
				<label for="add-amount">Amount</label>
				<input id="add-amount" type="number" min="0" step="any" value="1" inputmode="decimal">
			</div>
			<button class="btn primary block" data-act="add-note">${icon('plus')}Add as a note</button>`);
		const q = $('#add-q', sheet);
		const draw = () =>
		{
			const term = q.value.trim().toLowerCase();
			const hits = term ? S.data.products.filter((p) => p.name.toLowerCase().includes(term)).slice(0, 8) : [];
			$('#add-suggest', sheet).innerHTML = hits.map((p, i) =>
			{
				const s = S.data.stockById.get(String(p.id));
				return `<button class="${i === 0 ? 'sel' : ''}" data-act="add-pick" data-id="${p.id}">${thumb(p, 104, 'sm')}<div><b>${esc(p.name)}</b><div class="muted">In stock: ${nf.format(s ? s.amount : 0)}</div></div></button>`;
			}).join('');
			$('[data-act="add-note"]', sheet).innerHTML = `${icon('plus')}${term && !hits.length ? `Add “${esc(q.value.trim())}” as a note` : 'Add as a note'}`;
		};
		q.addEventListener('input', draw);
		q.addEventListener('keydown', (e) =>
		{
			if (e.key !== 'Enter') return;
			const first = $('[data-act="add-pick"]', sheet);
			if (first) first.click();
			else $('[data-act="add-note"]', sheet).click();
		});
		setTimeout(() => q.focus(), 50);
	}

	// ---------------------------------------------------------------- Plan view

	function renderPlan(v)
	{
		const { start, end } = weekRange(S.ui.weekOffset);
		const t = today();
		const d = S.data;
		const recipe = (id) => d.recipes.find((r) => r.id == id);
		const label = S.ui.weekOffset === 0 ? 'This week' : S.ui.weekOffset === 1 ? 'Next week' : S.ui.weekOffset === -1 ? 'Last week' : `Week of ${fmtDay(start)}`;

		const cookable = d.fulfillment
			.filter((f) => f.need_fulfilled == 1 && recipe(f.recipe_id))
			.sort((a, b) => (b.due_score || 0) - (a.due_score || 0))
			.slice(0, 6);

		const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
		const sectionOf = (id) => d.sections.find((s) => s.id == id);
		const sections = [{ id: -1, name: '', time_info: '' }].concat(d.sections.filter((s) => s.id != -1));

		const dayHtml = days.map((day) =>
		{
			const key = iso(day);
			const entries = d.mealplan.filter((m) => m.day.slice(0, 10) === key);
			const diff = Math.round((day - t) / 86400000);
			const name = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : day.toLocaleDateString(C.locale, { weekday: 'long' });
			const sub = diff >= -1 && diff <= 1 ? day.toLocaleDateString(C.locale, { weekday: 'short', month: 'short', day: 'numeric' }) : fmtDay(day);
			let body = '';
			for (const sec of sections)
			{
				const es = entries.filter((m) => (m.section_id == null ? -1 : m.section_id) == sec.id);
				if (!es.length) continue;
				const s = sectionOf(sec.id);
				if (s && (s.name || s.time_info)) body += `<div class="section-time">${esc([s.name, s.time_info].filter(Boolean).join(' · '))}</div>`;
				body += es.map((m) => mealCard(m, recipe(m.recipe_id))).join('');
			}
			return `
				<div class="daycol ${diff === 0 ? 'today' : ''}">
					<div class="day ${entries.length ? '' : 'empty-day'} ${diff === 0 ? 'today' : ''}"><b>${esc(name)}</b><span>${esc(sub)}${entries.length ? '' : ' · Nothing planned'}</span></div>
					<div class="stack">${body}</div>
				</div>`;
		}).join('');

		v.innerHTML = `
			${topbar('Plan', LINKS ? `<a class="icon-btn" href="${U('/mealplan')}" title="Edit the meal plan in Grocy">${icon('pencil')}</a>` : '')}
			<div class="week-nav">
				<button class="icon-btn" data-act="week" data-id="-1" title="Previous week">${icon('chevL')}</button>
				<div class="label"><b>${esc(label)}</b><span>${esc(fmtDay(start))} – ${esc(fmtDay(end))}</span></div>
				<button class="icon-btn" data-act="week" data-id="1" title="Next week">${icon('chevR')}</button>
			</div>
			<div class="card warn" style="display:flex;align-items:center;gap:14px;margin-bottom:6px">
				${icon('sparkle')}
				<div style="flex:1"><b style="font-size:17px">What can I make?</b><div class="muted">${cookable.length ? `${cookable.length} recipe${cookable.length === 1 ? '' : 's'} you can cook from stock, most urgent first` : 'No recipe is fully in stock right now'}</div></div>
				${cookable.length ? `<button class="btn" data-act="make">${S.ui.makeOpen ? 'Hide' : 'Show'}</button>` : ''}
			</div>
			${S.ui.makeOpen ? `<div class="grid" style="margin:10px 0">${cookable.map((f) =>
			{
				const r = recipe(f.recipe_id);
				const inner = `${recipeThumb(r, 'sm')}<div><div class="title">${esc(r.name)}</div><div class="muted">${f.due_score > 0 ? 'Uses things due soon' : 'All ingredients in stock'}</div></div>`;
				return LINKS
					? `<a class="card meal clickable" style="text-decoration:none" href="${U('/recipes?recipe=' + r.id)}">${inner}</a>`
					: `<div class="card meal">${inner}</div>`;
			}).join('')}</div>` : ''}
			<div class="week-grid">${dayHtml}</div>`;
	}

	function mealCard(m, r)
	{
		let title, sub = '', th;
		if (m.type === 'recipe' && r)
		{
			title = r.name;
			sub = `${m.recipe_servings || 1} serving${m.recipe_servings == 1 ? '' : 's'}`;
			th = recipeThumb(r, 'sm');
		}
		else if (m.type === 'product')
		{
			const p = S.data.productsById.get(String(m.product_id));
			title = p ? p.name : 'Product';
			sub = p ? amountText(m.product_amount, m.product_qu_id || p.qu_id_stock) : '';
			th = thumb(p, 104, 'sm');
		}
		else
		{
			title = m.note || 'Note';
			th = `<div class="thumb sm">${icon('pencil')}</div>`;
		}
		return `
			<div class="card meal ${m.done == 1 ? 'done' : ''}">
				${th}
				<div style="flex:1;min-width:0">
					<div class="title">${esc(title)}</div>
					<div class="muted" style="display:flex;gap:6px;align-items:center">${esc(sub)} ${m.done == 1 ? '<span class="tag">Done</span>' : ''}</div>
				</div>
				<button class="check ${m.done == 1 ? 'on' : ''}" data-act="meal-done" data-id="${m.id}" aria-label="Done">${icon('check')}</button>
			</div>`;
	}

	async function mealToggle(id)
	{
		const m = S.data.mealplan.find((x) => x.id == id);
		if (!m) return;
		m.done = m.done == 1 ? 0 : 1;
		renderView();
		try
		{
			await put(`/objects/meal_plan/${id}`, { done: m.done });
		}
		catch (e)
		{
			m.done = m.done == 1 ? 0 : 1;
			renderView();
			toast(e.message, { error: true });
		}
	}

	// ---------------------------------------------------------------- camera scanning
	// Reads barcodes from the camera the way the Android app's camera does: 2-D codes count
	// at once, 1-D codes once two frames in a row agree (to rule out a misread), and the same
	// code counts again only after a short wait. The browser's own BarcodeDetector reads them
	// where there is one (Chrome on Android); elsewhere zxing-wasm, shipped with Basil in
	// assets/, does, loaded the first time the camera opens.

	const CAM_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'qr_code', 'data_matrix'];
	const CAM_2D = ['qr_code', 'data_matrix'];
	const ZXING = ASSETS + 'zxing-3.1.9/';
	const ZXING_FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128', 'Code39', 'Code93', 'ITF', 'QRCode', 'DataMatrix'];
	// From when the last scan finished: several of one product can be scanned in a row
	const SAME_CODE_REPEAT_MS = 2000;
	const POPUP_TIMEOUT_MS = 30000;
	// Set while the Scan tab's camera is on, so it comes back on with the tab
	const CAM_PREF = 'basil.camera';
	let liveCam = null;
	let popupCam = null;
	let detectorPromise = null;

	// Why the camera can't scan in this browser at all, or '' if it can
	function cameraUnavailable()
	{
		if (!window.isSecureContext) return 'Scanning with the camera needs Basil opened over https.';
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'This browser can’t use a camera.';
		if (!('BarcodeDetector' in window) && typeof WebAssembly !== 'object') return 'This browser can’t read barcodes from a camera.';
		return '';
	}

	function getDetector()
	{
		if (!detectorPromise)
		{
			detectorPromise = (async () =>
			{
				if ('BarcodeDetector' in window)
				{
					const supported = await window.BarcodeDetector.getSupportedFormats().catch(() => []);
					const formats = CAM_FORMATS.filter((f) => supported.includes(f));
					if (formats.length) return new window.BarcodeDetector({ formats });
				}
				return zxingDetector();
			})();
			detectorPromise.catch(() => { detectorPromise = null; });
		}
		return detectorPromise;
	}

	function loadScript(src)
	{
		return new Promise((resolve, reject) =>
		{
			const el = document.createElement('script');
			el.src = src;
			el.onload = resolve;
			el.onerror = () => reject(new Error('Basil’s barcode reader couldn’t load.'));
			document.head.append(el);
		});
	}

	// zxing-wasm behind the same detect(video) as BarcodeDetector
	async function zxingDetector()
	{
		if (!window.ZXingWASM) await loadScript(ZXING + 'zxing-reader.js');
		const Z = window.ZXingWASM;
		// Basil's own copy of the WebAssembly, not the library's default CDN
		await Z.prepareZXingModule({
			overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? ZXING + path : prefix + path) },
			fireImmediately: true
		});
		const canvas = document.createElement('canvas');
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		return {
			async detect(video)
			{
				// Frames past 1280 pixels wide only slow the reader down
				const scale = Math.min(1, 1280 / video.videoWidth);
				const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale);
				if (canvas.width !== w || canvas.height !== h)
				{
					canvas.width = w;
					canvas.height = h;
				}
				ctx.drawImage(video, 0, 0, w, h);
				const results = await Z.readBarcodes(ctx.getImageData(0, 0, w, h), { formats: ZXING_FORMATS, maxNumberOfSymbols: 4 });
				return results.filter((r) => r.isValid && r.text).map((r) =>
				{
					const pts = r.position ? [r.position.topLeft, r.position.topRight, r.position.bottomRight, r.position.bottomLeft] : [];
					const xs = pts.map((pt) => pt.x / scale), ys = pts.map((pt) => pt.y / scale);
					return {
						rawValue: r.text,
						format: /QRCode/.test(r.format) ? 'qr_code' : /DataMatrix/.test(r.format) ? 'data_matrix' : r.format,
						boundingBox: pts.length ? { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) } : null
					};
				});
			}
		};
	}

	function cameraErrorText(e)
	{
		const name = e && e.name;
		if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow the camera for this site in the browser’s settings, then try again.';
		if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found.';
		if (name === 'NotReadableError' || name === 'AbortError') return 'The camera is busy in another app.';
		return (e && e.message) || 'The camera couldn’t start.';
	}

	// The code nearest the middle of the picture, when there are several
	function middleCode(codes, video)
	{
		const cx = video.videoWidth / 2, cy = video.videoHeight / 2;
		const dist = (c) => (c.boundingBox ? Math.hypot(c.boundingBox.x + c.boundingBox.width / 2 - cx, c.boundingBox.y + c.boundingBox.height / 2 - cy) : 0);
		return codes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
	}

	// Starts a camera in a new element (cam.el). onCode gets each code read; while the
	// promise it returns is pending, nothing more is delivered. opts.onStop(why) runs once
	// when it stops: 'user' (its X), 'timeout', { error }, or the reason given to cam.stop().
	function startCamera(onCode, opts)
	{
		opts = opts || {};
		const el = document.createElement('div');
		el.className = 'cam';
		el.innerHTML = `
			<video playsinline muted autoplay></video>
			<div class="cam-frame"></div>
			<button class="cam-btn cam-close" type="button" title="Stop camera" aria-label="Stop camera">${icon('x')}</button>
			<button class="cam-btn cam-torch" type="button" title="Light" aria-label="Light" hidden>${icon('zap')}</button>
			<div class="cam-msg" hidden></div>`;
		const video = el.querySelector('video');
		const cam = { el, video, stream: null, stopped: false, busy: false };
		let detector = null, track = null, torch = false, timer = 0, timeout = 0;
		let lastCandidate = null, lastDelivered = null, lastAt = 0;

		const release = () =>
		{
			clearTimeout(timer);
			clearTimeout(timeout);
			if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop());
			video.srcObject = null;
		};
		cam.stop = (why) =>
		{
			if (cam.stopped) return;
			cam.stopped = true;
			release();
			if (opts.onStop) opts.onStop(why);
		};
		const fail = (e) =>
		{
			if (cam.stopped) return;
			const error = cameraErrorText(e);
			const msg = el.querySelector('.cam-msg');
			msg.textContent = error;
			msg.hidden = false;
			cam.stop({ error });
		};

		const deliver = (value) =>
		{
			cam.busy = true;
			el.classList.add('hit');
			setTimeout(() => el.classList.remove('hit'), 400);
			Promise.resolve()
				.then(() => onCode(value))
				.catch(() => {})
				.finally(() => { cam.busy = false; lastAt = Date.now(); });
		};

		const tick = async () =>
		{
			if (cam.stopped) return;
			try
			{
				if (video.readyState >= 2 && video.videoWidth)
				{
					const codes = (await detector.detect(video)).filter((c) => c.rawValue);
					const now = Date.now();
					if (cam.stopped) return;
					if (cam.busy)
					{
						// The repeat wait starts once the last scan is done
						if (lastDelivered) lastAt = now;
					}
					else if (!codes.length) lastCandidate = null;
					else
					{
						const best = middleCode(codes, video);
						const value = best.rawValue;
						const confirmed = CAM_2D.includes(best.format) || value === lastCandidate;
						lastCandidate = value;
						const tooSoon = value === lastDelivered && now - lastAt < SAME_CODE_REPEAT_MS;
						if (confirmed && !tooSoon)
						{
							lastDelivered = value;
							lastAt = now;
							deliver(value);
						}
					}
				}
			}
			catch (e)
			{
				// A frame that couldn't be read; the next one may be fine
			}
			if (!cam.stopped) timer = setTimeout(tick, 80);
		};

		el.querySelector('.cam-close').addEventListener('click', () => cam.stop('user'));
		el.querySelector('.cam-torch').addEventListener('click', (e) =>
		{
			torch = !torch;
			e.currentTarget.classList.toggle('on', torch);
			track.applyConstraints({ advanced: [{ torch }] }).catch(() => {});
		});
		video.addEventListener('playing', () => el.classList.add('live'));
		if (opts.timeout) timeout = setTimeout(() => cam.stop('timeout'), opts.timeout);

		(async () =>
		{
			try
			{
				detector = await getDetector();
				const stream = await navigator.mediaDevices.getUserMedia({
					audio: false,
					// 1-D barcodes need more pixels than a camera's smallest size
					video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
				});
				if (cam.stopped)
				{
					stream.getTracks().forEach((t) => t.stop());
					return;
				}
				cam.stream = stream;
				track = stream.getVideoTracks()[0];
				const caps = track.getCapabilities ? track.getCapabilities() : {};
				if (caps.focusMode && caps.focusMode.includes('continuous'))
				{
					track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
				}
				if (caps.torch) el.querySelector('.cam-torch').hidden = false;
				track.addEventListener('ended', () => fail(new Error('The camera stopped.')));
				video.srcObject = stream;
				video.play().catch(() => {});
				tick();
			}
			catch (e)
			{
				fail(e);
			}
		})();
		return cam;
	}

	// The Scan tab's camera: reads continuously, each code booked like a typed one
	function startLiveCam()
	{
		if (liveCam || cameraUnavailable()) return;
		S.ui.camError = '';
		localStorage.setItem(CAM_PREF, '1');
		const cam = startCamera((code) => doScan(code), {
			onStop: (why) =>
			{
				if (liveCam === cam) liveCam = null;
				if (why === 'user') localStorage.removeItem(CAM_PREF);
				if (why && why.error)
				{
					localStorage.removeItem(CAM_PREF);
					S.ui.camError = why.error;
				}
				cam.el.remove();
				updateScanHero();
			}
		});
		liveCam = cam;
		updateScanHero();
	}

	function placeLiveCam()
	{
		const slot = $('#cam-slot');
		if (!liveCam || !slot) return;
		slot.replaceWith(liveCam.el);
		// Taking the video out of the page paused it
		liveCam.video.play().catch(() => {});
	}

	// Turns the Scan tab's camera back on if it was on when the tab was left
	function resumeLiveCam()
	{
		if (S.route === 'scan' && !liveCam && document.visibilityState === 'visible' && localStorage.getItem(CAM_PREF) && !cameraUnavailable())
		{
			startLiveCam();
		}
	}

	// A pop-up camera that reads one code, for the stock search
	function openCameraSheet(onCode)
	{
		const sheet = openSheet(`
			<div class="grab"></div>
			<h2>Scan a barcode</h2>
			<div id="cam-slot"></div>
			<p class="muted" style="text-align:center;margin:12px 0 4px">Point the camera at a product’s barcode or Grocycode</p>`);
		const cam = startCamera((code) =>
		{
			if (navigator.vibrate) navigator.vibrate(30);
			closeSheet();
			return onCode(code);
		}, {
			timeout: POPUP_TIMEOUT_MS,
			onStop: (why) =>
			{
				if (popupCam === cam) popupCam = null;
				if (why === 'user' || why === 'timeout') closeSheet();
			}
		});
		popupCam = cam;
		const slot = sheet.querySelector('#cam-slot');
		if (slot) slot.replaceWith(cam.el);
	}

	// Opens the product with this barcode or Grocycode
	async function findByBarcode(code)
	{
		code = code.trim();
		if (!code) return;
		try
		{
			const r = (await productByBarcode(code)).info;
			openProduct(r.product.id);
		}
		catch (e)
		{
			toast(/not.*found|no product/i.test(e.message) ? `No product has the barcode ${code}` : e.message, { error: true });
		}
	}

	// ---------------------------------------------------------------- Scan view

	const SCAN_MODES = [
		{ id: 'purchase', label: 'Purchase', icon: 'plus', path: 'add', verb: 'Added' },
		{ id: 'consume', label: 'Consume', icon: 'minus', path: 'consume', verb: 'Used' },
		{ id: 'open', label: 'Open', icon: 'open', path: 'open', verb: 'Opened' }
	];

	function renderScan(v)
	{
		const mode = SCAN_MODES.find((m) => m.id === S.ui.scanMode);
		v.innerHTML = `
			${topbar('Scan')}
			<div class="mode-switch" role="tablist">
				${SCAN_MODES.map((m) => `<button class="${m.id === S.ui.scanMode ? 'on' : ''}" data-act="scan-mode" data-id="${m.id}" role="tab">${icon(m.icon)}${m.label}</button>`).join('')}
			</div>
			<div id="scan-hero">${scanHeroHtml(mode)}</div>
			<label class="search" style="margin-bottom:18px">
				${icon('qr')}
				<input id="scan-input" placeholder="Barcode…" autocomplete="off" inputmode="numeric">
			</label>
			<div class="stack" id="scan-log">${S.ui.scans.map(scanResult).join('')}</div>`;
		placeLiveCam();
		// On a phone, focusing the field would pop the keyboard up over the camera
		if (matchMedia('(pointer: fine)').matches) setTimeout(() => { const i = $('#scan-input'); if (i) i.focus(); }, 30);
	}

	function scanHeroHtml(mode)
	{
		if (liveCam) return '<div id="cam-slot"></div>';
		const why = cameraUnavailable();
		const verb = mode.label.toLowerCase();
		if (why)
		{
			return `
				<div class="scan-hero">
					${icon('scan')}
					<b>Ready to ${verb}</b>
					Scan with a USB or Bluetooth scanner, or type a barcode or Grocycode and press Enter.
					<small class="scan-note">${esc(why)}</small>
				</div>`;
		}
		return `
			<button class="scan-hero tap" type="button" data-act="cam-start">
				${icon('camera')}
				<b>Tap to scan</b>
				Point the camera at barcodes to ${verb} them. A USB or Bluetooth scanner works too, or type a code below.
				${S.ui.camError ? `<small class="scan-note err">${esc(S.ui.camError)}</small>` : ''}
			</button>`;
	}

	function updateScanHero()
	{
		const host = $('#scan-hero');
		if (!host) return;
		host.innerHTML = scanHeroHtml(SCAN_MODES.find((m) => m.id === S.ui.scanMode));
		placeLiveCam();
	}

	function scanResult(r)
	{
		if (r.error)
		{
			return `
				<div class="card result err">
					<div class="thumb">${icon('alert')}</div>
					<div class="body">
						<div class="kicker">${esc(r.code)}</div>
						<div class="title">${esc(r.error)}</div>
						${r.unknown && LINKS ? `<a class="muted" href="${U('/purchase?barcode=' + encodeURIComponent(r.code))}">Create it in Grocy →</a>` : r.unknown ? '<span class="muted">Add this barcode to a product in Grocy</span>' : ''}
					</div>
				</div>`;
		}
		const p = r.product;
		return `
			<div class="card result ok">
				${thumb(p)}
				<div class="body">
					<div class="kicker">${esc(r.verb)} 1 · ${esc(r.time)}</div>
					<div class="title">${esc(p.name)}</div>
					<div class="muted">Now ${esc(amountText(r.stock, p.qu_id_stock))} in stock</div>
				</div>
				${r.tid && !r.undone ? `<button class="btn" data-act="scan-undo" data-id="${esc(r.tid)}">${icon('undo')}Undo</button>` : r.undone ? '<span class="tag">Undone</span>' : ''}
			</div>`;
	}

	// Looks a barcode up. A UPC-A code reads as 12 digits but is often stored as its 13-digit
	// EAN form (a leading 0), or the other way round, so the other form is tried too.
	async function productByBarcode(code)
	{
		const at = (c) => get(`/stock/products/by-barcode/${encodeURIComponent(c)}`).then((r) => ({ code: c, info: r }));
		try
		{
			return await at(code);
		}
		catch (e)
		{
			const other = /^\d{12}$/.test(code) ? '0' + code : /^0\d{12}$/.test(code) ? code.slice(1) : null;
			if (!other || !/not.*found|no product/i.test(e.message)) throw e;
			return at(other).catch(() => { throw e; });
		}
	}

	async function doScan(code)
	{
		code = code.trim();
		if (!code) return;
		const mode = SCAN_MODES.find((m) => m.id === S.ui.scanMode);
		const entry = { code, time: new Date().toLocaleTimeString(C.locale, { hour: '2-digit', minute: '2-digit' }), verb: mode.verb };
		try
		{
			const found = await productByBarcode(code);
			const before = found.info;
			code = found.code;
			const body = { amount: 1 };
			const p = before.product;
			if (mode.id === 'purchase' && p.default_best_before_days > 0)
			{
				body.best_before_date = iso(addDays(today(), parseInt(p.default_best_before_days, 10)));
			}
			const log = await post(`/stock/products/by-barcode/${encodeURIComponent(code)}/${mode.path}`, body);
			const after = await get(`/stock/products/${p.id}`);
			entry.product = S.data.productsById.get(String(p.id)) || p;
			entry.stock = parseFloat(after.stock_amount) || 0;
			entry.tid = Array.isArray(log) && log.length ? log[0].transaction_id : null;
			if (navigator.vibrate) navigator.vibrate(30);
			flutter();
			loadStock().then(() => renderNav());
		}
		catch (e)
		{
			entry.error = e.message;
			entry.unknown = /not.*found|no product/i.test(e.message);
			if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
		}
		S.ui.scans.unshift(entry);
		S.ui.scans = S.ui.scans.slice(0, 12);
		const log = $('#scan-log');
		if (log) log.innerHTML = S.ui.scans.map(scanResult).join('');
	}

	// ---------------------------------------------------------------- More view

	function renderMore(v)
	{
		v.innerHTML = `
			${topbar('More')}
			${LINKS ? `<div class="more-grid">
				${CLASSIC.map((n) => `<a class="card clickable" href="${U(n.href)}"><span class="ico">${icon(n.icon)}</span><span>${esc(n.label)}<small>${esc(n.sub)}</small></span></a>`).join('')}
			</div>` : `<div class="card more-note">${icon('external')}<span>Recipes, chores, master data and Grocy's settings are in Grocy itself: open it from Home Assistant's sidebar.<small>To link to Grocy from here, give the Basil add-on Grocy's direct address (its "Link to Grocy" option).</small></span></div>`}
			<div class="section-label" style="margin-top:28px">Account</div>
			<div class="more-grid">
				${LINKS
					? `<a class="card clickable" href="${U('/usersettings')}"><span class="ico">${icon('user')}</span><span>${esc(C.userName || 'User')}<small>User settings</small></span></a>`
					: `<div class="card more-user"><span class="ico">${icon('user')}</span><span>${esc(C.userName || 'User')}<small>Signed in to Grocy</small></span></div>`}
				${STANDALONE
					? `<button class="card clickable" data-act="disconnect" style="display:flex;align-items:center;gap:14px;font-weight:600"><span class="ico">${icon('logout')}</span><span>Disconnect<small>${esc(C.serverUrl || 'Forget the API key')}</small></span></button>`
					: PROXIED ? '' : `<a class="card clickable" href="${U('/logout')}"><span class="ico">${icon('logout')}</span><span>Log out<small>End this session</small></span></a>`}
			</div>
			<p class="faint" style="margin:28px 6px">Basil Web is a prototype.${LINKS ? ' Anything not here yet opens in Grocy.' : ''}</p>`;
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
		if (popupCam) popupCam.stop('closed');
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
		el.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button>${esc(opts.action)}</button>` : ''}`;
		if (opts.action) el.querySelector('button').addEventListener('click', () => { el.remove(); opts.onAction(); });
		host.append(el);
		setTimeout(() => el.remove(), opts.action ? 6000 : 3000);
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
		loc: (el) => { S.ui.loc = el.dataset.id; renderStockDynamic(); },
		group: (el) => { S.ui.group = el.dataset.id; renderStockDynamic(); },
		'toggle-all': () => { S.ui.showAll = !S.ui.showAll; renderStockDynamic(); },
		'only-low': () => { S.ui.onlyLow = !S.ui.onlyLow; renderStockDynamic(); },
		'only-due': () => { S.ui.onlyDue = !S.ui.onlyDue; renderStockDynamic(); },
		'clear-q': () => { S.ui.q = ''; renderView(); $('#stock-q').focus(); },
		product: (el) =>
		{
			openProduct(el.dataset.id);
			const s = $('.sheet');
			if (s) s.dataset.product = el.dataset.id;
		},
		'p-add': (el) => stockAction('p-add', el.dataset.id),
		'p-consume': (el) => stockAction('p-consume', el.dataset.id),
		'p-open': (el) => stockAction('p-open', el.dataset.id),
		'p-spoil': (el) => stockAction('p-spoil', el.dataset.id),
		'p-shop': (el) => shopAddProduct(el.dataset.id, 1),
		'p-code': (el) => showCode(el.dataset.id),
		'shop-done': (el) => shopToggleDone(el.dataset.id),
		'shop-del': (el) => shopDelete(el.dataset.id),
		'shop-add': () => openAddItem(),
		'shop-low': () => shopBulk('low'),
		'shop-clear': () => shopBulk('clear'),
		'shop-add-product': (el) => shopAddProduct(el.dataset.id, el.dataset.amount),
		'toggle-low': () => { S.ui.lowOpen = !S.ui.lowOpen; renderView(); },
		'toggle-due': () => { S.ui.dueOpen = !S.ui.dueOpen; renderView(); },
		'add-pick': (el) => { shopAddProduct(el.dataset.id, $('#add-amount').value); closeSheet(); },
		'add-note': async () =>
		{
			const note = $('#add-q').value.trim();
			if (!note) return;
			closeSheet();
			try
			{
				await post('/objects/shopping_list', { shopping_list_id: parseInt(S.ui.listId, 10), note, amount: parseFloat($('#add-amount').value) || 1 });
				await loadShop();
				renderView();
				renderNav();
			}
			catch (e) { toast(e.message, { error: true }); }
		},
		week: async (el) =>
		{
			S.ui.weekOffset += parseInt(el.dataset.id, 10);
			await loadPlan().catch((e) => toast(e.message, { error: true }));
			renderView();
		},
		make: () => { S.ui.makeOpen = !S.ui.makeOpen; renderView(); },
		'meal-done': (el) => mealToggle(el.dataset.id),
		flutter: () => flutter(),
		disconnect: () =>
		{
			localStorage.removeItem(STORE_KEY);
			location.reload();
		},
		connect: () => connect(),
		'scan-mode': (el) => { S.ui.scanMode = el.dataset.id; renderView(); },
		'cam-start': () => startLiveCam(),
		'cam-search': () => openCameraSheet(findByBarcode),
		'scan-undo': async (el) =>
		{
			const r = S.ui.scans.find((x) => String(x.tid) === el.dataset.id);
			await undoTransaction(el.dataset.id);
			if (r) r.undone = true;
			const log = $('#scan-log');
			if (log) log.innerHTML = S.ui.scans.map(scanResult).join('');
		}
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

	document.addEventListener('change', (e) =>
	{
		if (e.target.dataset.actChange === 'list')
		{
			S.ui.listId = e.target.value;
			renderView();
			renderNav();
		}
	});

	const onStockSearch = debounce(() => renderStockDynamic(), 120);
	document.addEventListener('input', (e) =>
	{
		if (e.target.id === 'stock-q')
		{
			const hadQ = !!S.ui.q;
			S.ui.q = e.target.value;
			if (hadQ !== !!S.ui.q)
			{
				// swap the clear button in/out without losing focus
				const pos = e.target.selectionStart;
				renderView();
				const i = $('#stock-q');
				i.focus();
				i.setSelectionRange(pos, pos);
			}
			else onStockSearch();
		}
	});

	document.addEventListener('keydown', (e) =>
	{
		if (e.key === 'Escape') closeSheet();
		if (e.target.id === 'scan-input' && e.key === 'Enter')
		{
			const code = e.target.value;
			e.target.value = '';
			doScan(code);
		}
		// A barcode or Grocycode in the stock search opens that product
		if (e.target.id === 'stock-q' && e.key === 'Enter' && /^(\d{6,}|grcy:\S+)$/i.test(e.target.value.trim()))
		{
			findByBarcode(e.target.value);
		}
		// "/" jumps to search, like most modern web apps
		if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && S.route === 'stock')
		{
			e.preventDefault();
			$('#stock-q').focus();
		}
	});

	// Keep a hardware (keyboard wedge) scanner's input landing in the scan field
	document.addEventListener('keydown', (e) =>
	{
		if (S.route !== 'scan' || $('.sheet.open')) return;
		const input = $('#scan-input');
		if (input && document.activeElement !== input && /^[\w-]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey)
		{
			input.focus();
		}
	}, true);

	function route()
	{
		const r = (location.hash.replace(/^#\/?/, '') || 'stock').split('?')[0];
		const prev = S.route;
		S.route = NAV.some((n) => n.id === r) ? r : 'stock';
		if (S.route !== 'scan' && liveCam) liveCam.stop('left');
		closeSheet(true);
		renderNav();
		renderView();
		resumeLiveCam();
		if (S.route === 'plan' && S.loaded && prev !== 'plan')
		{
			loadPlan().then(renderView).catch((e) => toast(e.message, { error: true }));
		}
		window.scrollTo(0, 0);
	}

	window.addEventListener('hashchange', route);

	// Refresh quietly when the tab comes back into view
	document.addEventListener('visibilitychange', () =>
	{
		// Let the camera go while Basil is out of sight, and take it back after
		if (document.visibilityState === 'hidden')
		{
			if (liveCam) liveCam.stop('hidden');
			if (popupCam) closeSheet(true);
		}
		else resumeLiveCam();
		if (document.visibilityState === 'visible' && S.loaded) refresh(true);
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
		DUE_SOON_DAYS = parseInt(C.userSettings.stock_due_soon_days || 5, 10);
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
					<p class="muted" style="margin:0 0 20px">Connect to your Grocy server. Create an API key in Grocy under <i>Manage API keys</i>.</p>
					${askUrl ? `<div class="field"><label for="c-url">Grocy URL</label><input id="c-url" inputmode="url" autocomplete="url" placeholder="http://homeassistant.local:9192" value="${esc(C.serverUrl || '')}"></div>` : ''}
					<div class="field"><label for="c-key">API key</label><input id="c-key" autocomplete="off" spellcheck="false" value="${esc(C.apiKey || '')}"></div>
					${askUrl ? `<p class="faint" style="margin:-4px 0 16px;font-size:13px">Or paste the text behind an API key's QR code (<code>URL|key</code>) into the URL field.</p>` : ''}
					${error ? `<p style="color:var(--danger);margin:0 0 14px">${esc(error)}</p>` : ''}
					<button class="btn primary block" data-act="connect">Connect</button>
					<p class="faint" style="margin:14px 0 0;font-size:13px">The key is stored in this browser only.</p>
				</form>
			</div>`;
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
			start();
		}
		catch (e)
		{
			renderConnect(e instanceof TypeError
				? `Couldn't reach Grocy at ${C.serverUrl || API}. Check the address, that Grocy's port is open, and that both use http or both https.`
				: `Grocy answered but refused: ${e.message}. Check the API key.`);
		}
	}

	function start()
	{
		buildNav();
		renderShell();
		route();
		refresh();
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

	if (PROXIED)
	{
		const boot = () => loadRemoteConfig().then(start, renderProxyError);
		actions.retry = boot;
		boot();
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
})();
