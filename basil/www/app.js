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
	const VERSION = '0.4.2';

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

	// Google's Material Icons (Apache 2.0), the ones Basil for Android uses, plus its own Stock
	// icon. A name ending in O is the outlined form, for tabs that aren't selected.
	const ICONS = {
		scan: '<path d="M9.5,6.5v3h-3v-3H9.5 M11,5H5v6h6V5L11,5z M9.5,14.5v3h-3v-3H9.5 M11,13H5v6h6V13L11,13z M17.5,6.5v3h-3v-3H17.5 M19,5h-6v6 h6V5L19,5z M13,13h1.5v1.5H13V13z M14.5,14.5H16V16h-1.5V14.5z M16,13h1.5v1.5H16V13z M13,16h1.5v1.5H13V16z M14.5,17.5H16V19h-1.5 V17.5z M16,16h1.5v1.5H16V16z M17.5,14.5H19V16h-1.5V14.5z M17.5,17.5H19V19h-1.5V17.5z M22,7h-2V4h-3V2h5V7z M22,22v-5h-2v3h-3v2 H22z M2,22h5v-2H4v-3H2V22z M2,2v5h2V4h3V2H2z"/>',
		scanO: '<path d="M9.5,6.5v3h-3v-3H9.5 M11,5H5v6h6V5L11,5z M9.5,14.5v3h-3v-3H9.5 M11,13H5v6h6V13L11,13z M17.5,6.5v3h-3v-3H17.5 M19,5h-6v6 h6V5L19,5z M13,13h1.5v1.5H13V13z M14.5,14.5H16V16h-1.5V14.5z M16,13h1.5v1.5H16V13z M13,16h1.5v1.5H13V16z M14.5,17.5H16V19h-1.5 V17.5z M16,16h1.5v1.5H16V16z M17.5,14.5H19V16h-1.5V14.5z M17.5,17.5H19V19h-1.5V17.5z M22,7h-2V4h-3V2h5V7z M22,22v-5h-2v3h-3v2 H22z M2,22h5v-2H4v-3H2V22z M2,2v5h2V4h3V2H2z"/>',
		stock: '<path fill-rule="evenodd" d="M3.8 4.5H9.4A1.2 1.2 0 0 1 10.6 5.7V19.5A1.2 1.2 0 0 1 9.4 20.7H3.8A1.2 1.2 0 0 1 2.6 19.5V5.7A1.2 1.2 0 0 1 3.8 4.5ZM4.5 10.4A2.1 2.1 0 0 1 8.7 10.4A2.1 2.1 0 0 1 4.5 10.4Z"/><path d="M13 10.9A3.8 1.3 0 0 1 20.6 10.9A3.8 1.3 0 0 1 13 10.9Z"/><path d="M13 12.8A3.8 1.3 0 0 0 20.6 12.8L20.6 19.4A3.8 1.3 0 0 1 13 19.4Z"/>',
		stockO: '<path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" d="M4.4 5.3H8.8A1 1 0 0 1 9.8 6.3V18.9A1 1 0 0 1 8.8 19.9H4.4A1 1 0 0 1 3.4 18.9V6.3A1 1 0 0 1 4.4 5.3ZM4.9 10.3A1.7 1.7 0 0 1 8.3 10.3A1.7 1.7 0 0 1 4.9 10.3ZM13.4 11.3A3.4 1.2 0 0 1 20.2 11.3A3.4 1.2 0 0 1 13.4 11.3ZM13.4 11.3L13.4 18.9A3.4 1.2 0 0 0 20.2 18.9L20.2 11.3M13.4 15.1A3.4 1.2 0 0 0 20.2 15.1"/>',
		utensils: '<path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/>',
		utensilsO: '<path d="M16 6v8h3v8h2V2c-2.76 0-5 2.24-5 4zm-5 3H9V2H7v7H5V2H3v7c0 2.21 1.79 4 4 4v9h2v-9c2.21 0 4-1.79 4-4V2h-2v7z"/>',
		cart: '<path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z"/>',
		cartO: '<path d="M15.55 13c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.37-.66-.11-1.48-.87-1.48H5.21l-.94-2H1v2h2l3.6 7.59-1.35 2.44C4.52 15.37 5.48 17 7 17h12v-2H7l1.1-2h7.45zM6.16 6h12.15l-2.76 5H8.53L6.16 6zM7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zm10 0c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z"/>',
		grid: '<path d="M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z"/>',
		box: '<g></g><g><path d="M20,2H4C3,2,2,2.9,2,4v3.01C2,7.73,2.43,8.35,3,8.7V20c0,1.1,1.1,2,2,2h14c0.9,0,2-0.9,2-2V8.7c0.57-0.35,1-0.97,1-1.69V4 C22,2.9,21,2,20,2z M15,14H9v-2h6V14z M20,7H4V4h16V7z"/></g>',
		archive: '<g></g><g><path d="M20,2H4C3,2,2,2.9,2,4v3.01C2,7.73,2.43,8.35,3,8.7V20c0,1.1,1.1,2,2,2h14c0.9,0,2-0.9,2-2V8.7c0.57-0.35,1-0.97,1-1.69V4 C22,2.9,21,2,20,2z M15,14H9v-2h6V14z M20,7H4V4h16V7z"/></g>',
		search: '<path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>',
		x: '<path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>',
		pin: '<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>',
		check: '<path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>',
		checkCircle: '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/>',
		alert: '<g></g><g><g><g><path d="M12,5.99L19.53,19H4.47L12,5.99 M12,2L1,21h22L12,2L12,2z"/><polygon points="13,16 11,16 11,18 13,18"/><polygon points="13,10 11,10 11,15 13,15"/></g></g></g>',
		error: '<path d="M11 15h2v2h-2zm0-8h2v6h-2zm.99-5C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z"/>',
		clock: '<path d="M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z"/>',
		timer: '<g></g><g><g><rect height="2" width="6" x="9" y="1"/><path d="M19.03,7.39l1.42-1.42c-0.43-0.51-0.9-0.99-1.41-1.41l-1.42,1.42C16.07,4.74,14.12,4,12,4c-4.97,0-9,4.03-9,9 c0,4.97,4.02,9,9,9s9-4.03,9-9C21,10.88,20.26,8.93,19.03,7.39z M13,14h-2V8h2V14z"/></g></g>',
		swap: '<path d="M6.99 11L3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z"/>',
		sort: '<path d="M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z"/>',
		plus: '<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>',
		minus: '<path d="M19 13H5v-2h14v2z"/>',
		trash: '<path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>',
		refresh: '<path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/>',
		moon: '<path d="M12,3c-4.97,0-9,4.03-9,9s4.03,9,9,9s9-4.03,9-9c0-0.46-0.04-0.92-0.1-1.36c-0.98,1.37-2.58,2.26-4.4,2.26 c-2.98,0-5.4-2.42-5.4-5.4c0-1.81,0.89-3.42,2.26-4.4C12.92,3.04,12.46,3,12,3L12,3z"/>',
		sun: '<path d="M12,7c-2.76,0-5,2.24-5,5s2.24,5,5,5s5-2.24,5-5S14.76,7,12,7L12,7z M2,13l2,0c0.55,0,1-0.45,1-1s-0.45-1-1-1l-2,0 c-0.55,0-1,0.45-1,1S1.45,13,2,13z M20,13l2,0c0.55,0,1-0.45,1-1s-0.45-1-1-1l-2,0c-0.55,0-1,0.45-1,1S19.45,13,20,13z M11,2v2 c0,0.55,0.45,1,1,1s1-0.45,1-1V2c0-0.55-0.45-1-1-1S11,1.45,11,2z M11,20v2c0,0.55,0.45,1,1,1s1-0.45,1-1v-2c0-0.55-0.45-1-1-1 C11.45,19,11,19.45,11,20z M5.99,4.58c-0.39-0.39-1.03-0.39-1.41,0c-0.39,0.39-0.39,1.03,0,1.41l1.06,1.06 c0.39,0.39,1.03,0.39,1.41,0s0.39-1.03,0-1.41L5.99,4.58z M18.36,16.95c-0.39-0.39-1.03-0.39-1.41,0c-0.39,0.39-0.39,1.03,0,1.41 l1.06,1.06c0.39,0.39,1.03,0.39,1.41,0c0.39-0.39,0.39-1.03,0-1.41L18.36,16.95z M19.42,5.99c0.39-0.39,0.39-1.03,0-1.41 c-0.39-0.39-1.03-0.39-1.41,0l-1.06,1.06c-0.39,0.39-0.39,1.03,0,1.41s1.03,0.39,1.41,0L19.42,5.99z M7.05,18.36 c0.39-0.39,0.39-1.03,0-1.41c-0.39-0.39-1.03-0.39-1.41,0l-1.06,1.06c-0.39,0.39-0.39,1.03,0,1.41s1.03,0.39,1.41,0L7.05,18.36z"/>',
		open: '<g></g><g><g><g><path d="M20.55,5.22l-1.39-1.68C18.88,3.21,18.47,3,18,3H6C5.53,3,5.12,3.21,4.85,3.55L3.46,5.22C3.17,5.57,3,6.01,3,6.5V19 c0,1.1,0.89,2,2,2h14c1.1,0,2-0.9,2-2V6.5C21,6.01,20.83,5.57,20.55,5.22z M12,9.5l5.5,5.5H14v2h-4v-2H6.5L12,9.5z M5.12,5 l0.82-1h12l0.93,1H5.12z"/></g></g></g>',
		qr: '<g></g><g><g><path d="M3,11h8V3H3V11z M5,5h4v4H5V5z"/><path d="M3,21h8v-8H3V21z M5,15h4v4H5V15z"/><path d="M13,3v8h8V3H13z M19,9h-4V5h4V9z"/><rect height="2" width="2" x="19" y="19"/><rect height="2" width="2" x="13" y="13"/><rect height="2" width="2" x="15" y="15"/><rect height="2" width="2" x="13" y="17"/><rect height="2" width="2" x="15" y="19"/><rect height="2" width="2" x="17" y="17"/><rect height="2" width="2" x="17" y="13"/><rect height="2" width="2" x="19" y="15"/></g></g>',
		pencil: '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>',
		listPlus: '<g></g><g><path d="M14,10H3v2h11V10z M14,6H3v2h11V6z M18,14v-4h-2v4h-4v2h4v4h2v-4h4v-2H18z M3,16h7v-2H3V16z"/></g>',
		checks: '<path d="M18 7l-1.41-1.41-6.34 6.34 1.41 1.41L18 7zm4.24-1.41L11.66 16.17 7.48 12l-1.41 1.41L11.66 19l12-12-1.42-1.41zM.41 13.41L6 19l1.41-1.41L1.83 12 .41 13.41z"/>',
		chevL: '<path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/>',
		chevR: '<path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>',
		chevD: '<path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z"/>',
		chevU: '<path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z"/>',
		sparkle: '<path d="M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z"/>',
		external: '<path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>',
		book: '<g></g><g><g/><g><path d="M21,5c-1.11-0.35-2.33-0.5-3.5-0.5c-1.95,0-4.05,0.4-5.5,1.5c-1.45-1.1-3.55-1.5-5.5-1.5S2.45,4.9,1,6v14.65 c0,0.25,0.25,0.5,0.5,0.5c0.1,0,0.15-0.05,0.25-0.05C3.1,20.45,5.05,20,6.5,20c1.95,0,4.05,0.4,5.5,1.5c1.35-0.85,3.8-1.5,5.5-1.5 c1.65,0,3.35,0.3,4.75,1.05c0.1,0.05,0.15,0.05,0.25,0.05c0.25,0,0.5-0.25,0.5-0.5V6C22.4,5.55,21.75,5.25,21,5z M21,18.5 c-1.1-0.35-2.3-0.5-3.5-0.5c-1.7,0-4.15,0.65-5.5,1.5V8c1.35-0.85,3.8-1.5,5.5-1.5c1.2,0,2.4,0.15,3.5,0.5V18.5z"/><g><path d="M17.5,10.5c0.88,0,1.73,0.09,2.5,0.26V9.24C19.21,9.09,18.36,9,17.5,9c-1.7,0-3.24,0.29-4.5,0.83v1.66 C14.13,10.85,15.7,10.5,17.5,10.5z"/><path d="M13,12.49v1.66c1.13-0.64,2.7-0.99,4.5-0.99c0.88,0,1.73,0.09,2.5,0.26V11.9c-0.79-0.15-1.64-0.24-2.5-0.24 C15.8,11.66,14.26,11.96,13,12.49z"/><path d="M17.5,14.33c-1.7,0-3.24,0.29-4.5,0.83v1.66c1.13-0.64,2.7-0.99,4.5-0.99c0.88,0,1.73,0.09,2.5,0.26v-1.52 C19.21,14.41,18.36,14.33,17.5,14.33z"/></g></g></g>',
		home: '<path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/>',
		tasks: '<path d="M22,5.18L10.59,16.6l-4.24-4.24l1.41-1.41l2.83,2.83l10-10L22,5.18z M19.79,10.22C19.92,10.79,20,11.39,20,12 c0,4.42-3.58,8-8,8s-8-3.58-8-8c0-4.42,3.58-8,8-8c1.58,0,3.04,0.46,4.28,1.25l1.44-1.44C16.1,2.67,14.13,2,12,2C6.48,2,2,6.48,2,12 c0,5.52,4.48,10,10,10s10-4.48,10-10c0-1.19-0.22-2.33-0.6-3.39L19.79,10.22z"/>',
		battery: '<path d="M15.67 4H14V2h-4v2H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4z"/>',
		calendar: '<path d="M16.53 11.06L15.47 10l-4.88 4.88-2.12-2.12-1.06 1.06L10.59 17l5.94-5.94zM19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11z"/>',
		editDate: '<path d="M12,22H5c-1.11,0-2-0.9-2-2L3.01,6c0-1.1,0.88-2,1.99-2h1V2h2v2h8V2h2v2h1c1.1,0,2,0.9,2,2v6h-2v-2H5v10h7V22z M22.13,16.99 l0.71-0.71c0.39-0.39,0.39-1.02,0-1.41l-0.71-0.71c-0.39-0.39-1.02-0.39-1.41,0l-0.71,0.71L22.13,16.99z M21.42,17.7l-5.3,5.3H14 v-2.12l5.3-5.3L21.42,17.7z"/>',
		journal: '<g><path d="M19.5,3.5L18,2l-1.5,1.5L15,2l-1.5,1.5L12,2l-1.5,1.5L9,2L7.5,3.5L6,2v14H3v3c0,1.66,1.34,3,3,3h12c1.66,0,3-1.34,3-3V2 L19.5,3.5z M19,19c0,0.55-0.45,1-1,1s-1-0.45-1-1v-3H8V5h11V19z"/><rect height="2" width="6" x="9" y="7"/><rect height="2" width="2" x="16" y="7"/><rect height="2" width="6" x="9" y="10"/><rect height="2" width="2" x="16" y="10"/></g>',
		settings: '<path d="M19.43 12.98c.04-.32.07-.64.07-.98 0-.34-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.09-.16-.26-.25-.44-.25-.06 0-.12.01-.17.03l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.06-.02-.12-.03-.18-.03-.17 0-.34.09-.43.25l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98 0 .33.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.09.16.26.25.44.25.06 0 .12-.01.17-.03l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.06.02.12.03.18.03.17 0 .34-.09.43-.25l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65zm-1.98-1.71c.04.31.05.52.05.73 0 .21-.02.43-.05.73l-.14 1.13.89.7 1.08.84-.7 1.21-1.27-.51-1.04-.42-.9.68c-.43.32-.84.56-1.25.73l-1.06.43-.16 1.13-.2 1.35h-1.4l-.19-1.35-.16-1.13-1.06-.43c-.43-.18-.83-.41-1.23-.71l-.91-.7-1.06.43-1.27.51-.7-1.21 1.08-.84.89-.7-.14-1.13c-.03-.31-.05-.54-.05-.74s.02-.43.05-.73l.14-1.13-.89-.7-1.08-.84.7-1.21 1.27.51 1.04.42.9-.68c.43-.32.84-.56 1.25-.73l1.06-.43.16-1.13.2-1.35h1.39l.19 1.35.16 1.13 1.06.43c.43.18.83.41 1.23.71l.91.7 1.06-.43 1.27-.51.7 1.21-1.07.85-.89.7.14 1.13zM12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm0 6c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"/>',
		db: '<path d="M2 20h20v-4H2v4zm2-3h2v2H4v-2zM2 4v4h20V4H2zm4 3H4V5h2v2zm-4 7h20v-4H2v4zm2-3h2v2H4v-2z"/>',
		user: '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>',
		logout: '<path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"/>',
		undo: '<path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/>',
		camera: '<circle cx="12" cy="12" r="3.2"/><path d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/>',
		snow: '<path d="M22 11h-4.17l3.24-3.24-1.41-1.42L15 11h-2V9l4.66-4.66-1.42-1.41L13 6.17V2h-2v4.17L7.76 2.93 6.34 4.34 11 9v2H9L4.34 6.34 2.93 7.76 6.17 11H2v2h4.17l-3.24 3.24 1.41 1.42L9 13h2v2l-4.66 4.66 1.42 1.41L11 17.83V22h2v-4.17l3.24 3.24 1.42-1.41L13 15v-2h2l4.66 4.66 1.41-1.42L17.83 13H22z"/>',
		cards: '<path d="M2.53 19.65l1.34.56v-9.03l-2.43 5.86c-.41 1.02.08 2.19 1.09 2.61zm19.5-3.7L17.07 3.98c-.31-.75-1.04-1.21-1.81-1.23-.26 0-.53.04-.79.15L7.1 5.95c-.75.31-1.21 1.03-1.23 1.8-.01.27.04.54.15.8l4.96 11.97c.31.76 1.05 1.22 1.83 1.23.26 0 .52-.05.77-.15l7.36-3.05c1.02-.42 1.51-1.59 1.09-2.6zm-9.2 3.8L7.87 7.79l7.35-3.04h.01l4.95 11.95-7.35 3.05z"/><circle cx="11" cy="9" r="1"/><path d="M5.88 19.75c0 1.1.9 2 2 2h1.45l-3.45-8.34v6.34z"/>',
		takeout: '<g></g><g><g><g><path d="M7.79,18l-0.51-7h9.46l-0.51,7H7.79z M9.83,5h4.33l2.8,2.73L16.87,9H7.12L7.03,7.73L9.83,5z M22,7.46l-1.41-1.41L19,7.63 l0.03-0.56L14.98,3H9.02L4.97,7.07L5,7.57L3.41,6.01L2,7.44l3.23,3.11L5.93,20h12.14l0.7-9.44L22,7.46z"/></g></g></g>',
		moveDown: '<g></g><g><g><path d="M3,11c0,2.45,1.76,4.47,4.08,4.91l-1.49-1.49L7,13l4,4.01L7,21l-1.41-1.41l1.58-1.58l0-0.06C3.7,17.54,1,14.58,1,11 c0-3.87,3.13-7,7-7h3v2H8C5.24,6,3,8.24,3,11z"/><path d="M22,11V4h-9v7H22z M20,9h-5V6h5V9z"/><rect height="7" width="9" x="13" y="13"/></g></g>',
		printer: '<path d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z"/>',
		link: '<path d="M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"/>',
		addLink: '<path d="M8 11h8v2H8zm12.1 1H22c0-2.76-2.24-5-5-5h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1zM3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM19 12h-2v3h-3v2h3v3h2v-3h3v-2h-3z"/>',
		ban: '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zM4 12c0-4.42 3.58-8 8-8 1.85 0 3.55.63 4.9 1.69L5.69 16.9C4.63 15.55 4 13.85 4 12zm8 8c-1.85 0-3.55-.63-4.9-1.69L18.31 7.1C19.37 8.45 20 10.15 20 12c0 4.42-3.58 8-8 8z"/>',
		image: '<path d="M20 4v12H8V4h12m0-2H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-8.5 9.67l1.69 2.26 2.48-3.1L19 15H9zM2 6v14c0 1.1.9 2 2 2h14v-2H4V6H2z"/>',
		dots: '<path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/>',
		note: '<path d="M19,3H4.99C3.89,3,3,3.9,3,5l0.01,14c0,1.1,0.89,2,1.99,2h10l6-6V5C21,3.9,20.1,3,19,3z M7,8h10v2H7V8z M12,14H7v-2h5V14z M14,19.5V14h5.5L14,19.5z"/>',
		editNote: '<path d="M3,10h11v2H3V10z M3,8h11V6H3V8z M3,16h7v-2H3V16z M18.01,12.87l0.71-0.71c0.39-0.39,1.02-0.39,1.41,0l0.71,0.71 c0.39,0.39,0.39,1.02,0,1.41l-0.71,0.71L18.01,12.87z M17.3,13.58l-5.3,5.3V21h2.12l5.3-5.3L17.3,13.58z"/>',
		back: '<path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>',
		zap: '<g></g><g><g><rect height="3" width="12" x="6" y="2"/><path d="M6,7v1l2,3v11h8V11l2-3V7H6z M12,15.5c-0.83,0-1.5-0.67-1.5-1.5s0.67-1.5,1.5-1.5s1.5,0.67,1.5,1.5S12.83,15.5,12,15.5z"/></g></g>',
		group: '<path d="M12 2l-5.5 9h11z"/><circle cx="17.5" cy="17.5" r="4.5"/><path d="M3 13.5h8v8H3z"/>',
		volume: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>',
		vibrate: '<path d="M0 15h2V9H0v6zm3 2h2V7H3v10zm19-8v6h2V9h-2zm-3 8h2V7h-2v10zM16.5 3h-9C6.67 3 6 3.67 6 4.5v15c0 .83.67 1.5 1.5 1.5h9c.83 0 1.5-.67 1.5-1.5v-15c0-.83-.67-1.5-1.5-1.5zM16 19H8V5h8v14z"/>',
		info: '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>',
		dining: '<path d="M8.1 13.34l2.83-2.83L3.91 3.5c-1.56 1.56-1.56 4.09 0 5.66l4.19 4.18zm6.78-1.81c1.53.71 3.68.21 5.27-1.38 1.91-1.91 2.28-4.65.81-6.12-1.46-1.46-4.2-1.1-6.12.81-1.59 1.59-2.09 3.74-1.38 5.27L3.7 19.87l1.41 1.41L12 14.41l6.88 6.88 1.41-1.41L13.41 13l1.47-1.47z"/>'
	};
	// The produce icon is Android's: a pepper emoji tinted like the icons around it
	const icon = (name, cls) => (name === 'pepper'
		? `<span class="i glyph ${cls || ''}" aria-hidden="true"></span>`
		: `<svg class="i ${cls || ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`);
	// A tab's icon: filled when it's the open tab, outlined otherwise
	const navIcon = (name, on) => icon(!on && ICONS[name + 'O'] ? name + 'O' : name);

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
		{ id: 'stock', label: 'Stock', icon: 'stock', on: flag('STOCK') },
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
			${NAV.map((n) => `<a class="nav-item ${S.route === n.id ? 'active' : ''}" href="#/${n.id}">${navIcon(n.icon, S.route === n.id)}<span>${n.label}</span>${n.id === 'shop' && badge ? `<span class="count">${badge}</span>` : ''}${n.id === 'plan' && S.ui.planNews ? NEWS : ''}</a>`).join('')}
			${LINKS ? `<div class="nav-label">In Grocy</div>
			${CLASSIC.slice(0, -1).map((n) => `<a class="nav-item" href="${U(n.href)}">${icon(n.icon)}<span>${n.label}</span></a>`).join('')}
			<div class="spacer"></div>
			<a class="nav-item" href="${U(CLASSIC[CLASSIC.length - 1].href)}">${icon('external')}<span>Open Grocy</span></a>` : ''}`;
		bar.style.gridTemplateColumns = `repeat(${NAV.length}, 1fr)`;
		bar.innerHTML = NAV.map((n) => `
			<a class="tab ${S.route === n.id ? 'active' : ''}" href="#/${n.id}">
				<span class="pill ${n.id === 'plan' && S.ui.planNews ? 'news' : ''}">${navIcon(n.icon, S.route === n.id)}${n.id === 'shop' && badge ? `<span class="badge">${badge}</span>` : ''}${n.id === 'plan' && S.ui.planNews ? NEWS : ''}</span>${n.label}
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
		el.innerHTML = `${icon(opts.error ? 'error' : 'checkCircle')}<span>${esc(msg)}</span>${opts.action ? `<button>${esc(opts.action)}</button>` : ''}`;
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
