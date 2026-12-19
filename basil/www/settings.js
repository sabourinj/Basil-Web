/* Basil Web: Settings (this browser's options and some of Grocy's own lists) and the More
 * tab. Loaded after app.js (the shared core, Basil). */
(function (B)
{
	'use strict';
	const { C, S, PROXIED, STANDALONE, LOGIN, LINKS, U, get, post, put, del, esc, $, icon, groupIcon, topbar, renderView, renderNav, openSheet, closeSheet, toast, actions,
		prefs, setPref, aiReady, loc, sound, buzz, dialog, confirmDialog, pickDialog, loadStock, refresh, ufv } = B;

	const LOOKUPS = [
		{ id: 'off', label: 'Disabled', sub: 'No: a barcode Grocy doesn’t know is added by hand' },
		{ id: 'grocy', label: 'Grocy', sub: 'Use Grocy’s internal lookup logic (Open Food Facts only)' },
		{ id: 'basil', label: 'Basil', sub: 'Use Open Food Facts, Open Products Facts and UPCitemdb' }
	];
	const SORTS = { smart: 'Needs attention', due: 'Due date', purchased: 'Purchase date', name: 'Name' };
	const STRATEGIES = { ai_estimate: 'AI Estimate', user_entry: 'User Entry', not_required: 'Not Required' };
	// The sections a page's gear opens on, before Show all settings. Recipes has no settings of its own,
	// so it gets the meals that Plan it offers. A page not listed shows every section rather than Scan's
	const FIRST = { scan: ['scanning'], stock: ['stock'], shop: ['shop'], plan: ['plan'], more: ['scanning'], entities: ['entities'],
		recipes: ['plan'], chores: ['chores'] };
	const firstFor = (route) => FIRST[route] || ((B.pageOf(route) || {}).entity ? ['entities'] : null);
	const CHORE_VIEWS = { when: 'By when', person: 'By person' };

	// ---------------------------------------------------------------- the sheet

	function openSettings()
	{
		S.ui.settingsAll = !firstFor(S.route);
		const sheet = openSheet('');
		sheet.classList.add('settings');
		draw();
		if (!S.data.sections.length && B.loadPlan) B.loadPlan().then(draw).catch(() => {});
	}

	const row = (o) => `
		<button class="set-row" ${o.act ? `data-act="${o.act}"` : ''} ${o.id ? `data-id="${esc(o.id)}"` : ''}>
			${o.icon || o.iconHtml ? `<span class="ico">${o.iconHtml || icon(o.icon)}</span>` : ''}
			<span><b>${esc(o.label)}</b>${o.sub ? `<small class="${o.subCls || ''}">${esc(o.sub)}</small>` : ''}</span>
			${o.value != null ? `<em>${esc(o.value)}</em>` : ''}
			${o.toggle != null ? `<span class="toggle ${o.toggle ? 'on' : ''}"></span>` : ''}
			${o.arrows ? o.arrows : ''}
		</button>`;

	function sections()
	{
		const dl = prefs.deviceLocation;
		const dlRow = dl && !loc(dl) ? { value: 'Item defaults', sub: 'No longer in Grocy; using item defaults', subCls: 'red' } : { value: dl ? loc(dl).name : 'Item defaults', sub: 'Purchases go here, and consumes take from here first. Best for fixed location devices.' };
		const out = {};
		out.scanning = `
			<div class="section-label">Scanning</div>
			${row(Object.assign({ act: 'set-device-loc', icon: 'pin', label: 'Device location' }, dlRow))}
			${row({ act: 'set-lookup', icon: 'search', label: 'Look up unknown barcodes', value: LOOKUPS.find((l) => l.id === prefs.lookup).label, sub: LOOKUPS.find((l) => l.id === prefs.lookup).sub })}
			<div class="set-row static"><span class="ico">${icon('timer')}</span><span><b>Scan result stays on screen</b><small>${prefs.resultSeconds ? 'You can always scan before the result clears.' : 'Until you tap X or scan something else'}</small>
				<input type="range" min="2" max="11" step="1" value="${prefs.resultSeconds || 11}" data-pref-range="resultSeconds"></span><em>${prefs.resultSeconds ? prefs.resultSeconds + ' s' : 'Forever'}</em></div>
			${row({ act: 'set-toggle', id: 'sounds', icon: 'volume', label: 'Sounds', sub: 'Errors, labels printing and undo', toggle: prefs.sounds })}
			${navigator.vibrate ? row({ act: 'set-toggle', id: 'vibration', icon: 'vibrate', label: 'Vibration', toggle: prefs.vibration }) : ''}
			${row({ act: 'set-toggle', id: 'produce', icon: 'pepper', label: 'Produce without barcodes', sub: 'A button on Scan: pick fruit and vegetables by name or the code on their sticker.', toggle: prefs.produce })}
			${row({ act: 'set-toggle', id: 'scanOnly', icon: 'scan', label: 'Scan only', sub: 'For a dedicated scanner: just the Scan screen, with no tabs.', toggle: prefs.scanOnly })}`;
		out.stock = `
			<div class="section-label">Stock</div>
			${row({ act: 'set-sort', icon: 'sort', label: 'Sort order', value: SORTS[prefs.sort] || SORTS.smart })}
			${row({ act: 'theme', icon: S.theme === 'dark' ? 'moon' : 'sun', label: 'Theme', value: B.THEMES[S.themePref].label })}
			<div class="set-sub">Locations in Grocy</div>
			${S.data.locations.map((l) => row({ act: 'set-loc', id: l.id, icon: l.is_freezer == 1 ? 'snow' : 'pin', label: l.name, sub: l.is_freezer == 1 ? 'Freezer' : '' })).join('')}
			${row({ act: 'set-loc', id: '', icon: 'plus', label: 'Add location' })}
			<div class="set-sub">Product groups in Grocy</div>
			${S.data.groups.map((g) => row({ act: 'set-group', id: g.id, iconHtml: groupIcon(g.name), label: g.name, sub: 'Due dates: ' + (STRATEGIES[ufv(g, 'expiration_strategy') || 'ai_estimate'] || ufv(g, 'expiration_strategy')) })).join('')}
			${row({ act: 'set-group', id: '', icon: 'plus', label: 'Add product group' })}`;
		out.shop = `
			<div class="section-label">Shop</div>
			${row({ act: 'set-due-soon', icon: 'timer', label: 'Due soon', value: `${C.dueSoonDays} day${C.dueSoonDays == 1 ? '' : 's'}`, sub: 'What Shop, Stock and meal ideas count as due soon. Shared with Grocy.' })}`;
		const choreSoon = parseInt(C.userSettings.chores_due_soon_days || 5, 10);
		out.chores = `
			<div class="section-label">Chores</div>
			${row({ act: 'set-chores-soon', icon: 'timer', label: 'Due soon', value: `${choreSoon} day${choreSoon == 1 ? '' : 's'}`, sub: 'How far ahead Chores shows what’s coming up. Shared with Grocy.' })}
			${row({ act: 'set-chores-view', icon: 'home', label: 'Show chores', value: CHORE_VIEWS[prefs.choresView] || CHORE_VIEWS.when, sub: 'By person needs chores with someone assigned' })}`;
		const ents = S.data.entities || [];
		out.entities = `
			<div class="section-label">Custom entities</div>
			${ents.map((e) => row({ act: 'entity-edit', id: e.id, icon: 'note', label: e.caption || e.name, sub: 'Change its name and fields' })).join('')}
			${row({ act: 'entity-edit', id: '', icon: 'plus', label: 'Add custom entity', sub: 'A list of your own, like warranties or books, with the fields you choose' })}`;
		const secs = S.data.sections.filter((s) => s.id != -1);
		out.plan = `
			<div class="section-label">Meal planner</div>
			${secs.map((s, i) => row({ act: 'set-section', id: s.id, icon: 'utensils', label: s.name || '(no name)', sub: s.time_info || '',
				arrows: `<span class="arrows"><i data-act="set-section-move" data-id="${s.id}" data-n="-1" class="${i ? '' : 'off'}">${icon('chevU')}</i><i data-act="set-section-move" data-id="${s.id}" data-n="1" class="${i < secs.length - 1 ? '' : 'off'}">${icon('chevD')}</i></span>` })).join('')}
			${row({ act: 'set-section', id: '', icon: 'plus', label: 'Add meal' })}
			${row({ act: 'set-plan-days', icon: 'calendar', label: 'Days to show', value: `${prefs.planDays || 3} day${prefs.planDays == 1 ? '' : 's'}`, sub: 'How many days Plan shows at a time' })}`;
		out.ai = `
			<div class="section-label">Intelligence</div>
			${row({ act: 'set-ai', icon: 'sparkle', label: 'Gemini AI', sub: 'Fills in new products, estimates prices and due dates, and suggests meals', toggle: aiReady() })}
			${prefs.ai ? row({ act: 'set-model', icon: 'sparkle', label: 'Gemini model', value: prefs.geminiModel === 'gemini-flash-latest' ? 'Latest Flash (auto)' : prefs.geminiModel }) : ''}
			${prefs.geminiKey ? row({ act: 'set-ai-remove', icon: 'trash', label: 'Remove Gemini key', sub: '••••' + prefs.geminiKey.slice(-4) }) : C.gemini ? '<p class="faint">The Basil add-on holds the Gemini key.</p>' : ''}`;
		out.grocy = `
			<div class="section-label">Grocy</div>
			${row({ icon: 'db', label: STANDALONE ? (C.serverUrl || 'This server’s Grocy') : PROXIED || LOGIN ? 'Grocy add-on' : 'This Grocy', sub: `User: ${C.userName || '?'}${STANDALONE && C.apiKey ? ' | API key: ••••' + C.apiKey.slice(-4) : ''}` })}
			${row({ act: 'set-sync', icon: 'refresh', label: 'Sync now' })}
			${STANDALONE ? row({ act: 'set-disconnect', icon: 'logout', label: 'Disconnect' }) : ''}
			${LOGIN ? row({ act: 'signout', icon: 'logout', label: 'Sign out' }) : ''}
			<div class="section-label">About</div>
			${row({ icon: 'info', label: 'Basil Web', sub: `Version ${B.VERSION} · sounds by Kenney (CC0) · barcode reading by zxing-wasm (MIT) · PLU codes from IFPS` })}`;
		return out;
	}

	function draw()
	{
		const sheet = $('.sheet.settings');
		if (!sheet) return;
		const keep = sheet.scrollTop;
		const all = sections();
		const first = firstFor(S.route) || ['scanning'];
		const order = ['scanning', 'stock', 'shop', 'plan', 'chores', 'entities', 'ai', 'grocy']
			.filter((k) => k !== 'chores' || B.flag('CHORES'));
		const shown = S.ui.settingsAll ? first.concat(order.filter((k) => !first.includes(k))) : first;
		sheet.innerHTML = `<div class="grab"></div><h2>Settings</h2>${shown.map((k) => all[k]).join('')}
			${S.ui.settingsAll ? '' : `<button class="btn block" data-act="set-all" style="margin-top:16px">Show all settings</button>`}`;
		sheet.scrollTop = keep;
	}

	// ---------------------------------------------------------------- Grocy lists

	async function editLocation(id)
	{
		const l = id ? loc(id) : null;
		let freezer = l ? l.is_freezer == 1 : false;
		const r = await dialog(`
			<h3>${l ? 'Edit location' : 'Add location'}</h3>
			<div class="field"><label>Name</label><input data-name value="${esc(l ? l.name : '')}" maxlength="100"></div>
			<label class="switch"><input type="checkbox" data-freezer ${freezer ? 'checked' : ''}><span>Freezer<small>Stock put here uses the product's frozen shelf life</small></span></label>
			${l ? `<button class="btn ghost danger" data-dlg="delete">${icon('trash')}Delete location</button><p class="faint">Grocy won't delete a location that still holds stock or is a product's default.</p>` : ''}
			<div class="dlg-btns"><button class="btn" data-dlg="cancel">Cancel</button><button class="btn primary" data-dlg="ok">Save</button></div>`, (box) =>
		{
			box.querySelector('[data-freezer]').addEventListener('change', (e) => { freezer = e.target.checked; });
			box._name = () => box.querySelector('[data-name]').value.trim();
			setTimeout(() => box.querySelector('[data-name]').focus(), 50);
			S.ui.dlgBox = box;
		});
		const name = S.ui.dlgBox._name();
		await saveRow(r, 'locations', id, { name, is_freezer: freezer ? 1 : 0 }, name || (l && l.name));
	}

	async function editGroup(id)
	{
		const g = id ? S.data.groups.find((x) => x.id == id) : null;
		let strategy = (g && ufv(g, 'expiration_strategy')) || 'ai_estimate';
		const r = await dialog(`
			<h3>${g ? 'Edit product group' : 'Add product group'}</h3>
			<div class="field"><label>Name</label><input data-name value="${esc(g ? g.name : '')}" maxlength="100"></div>
			${S.userfields.has('product_groups.expiration_strategy') ? `<label class="dlg-label">Due dates when scanned in</label>
			<div class="chips">${Object.entries(STRATEGIES).map(([k, v]) => `<button class="chip ${k === strategy ? 'on' : ''}" data-s="${k}">${v}</button>`).join('')}</div>
			<p class="faint">AI Estimate uses the product's shelf life (or Gemini's guess); User Entry asks each time; Not Required books without a date.</p>` : ''}
			${g ? `<button class="btn ghost danger" data-dlg="delete">${icon('trash')}Delete group</button><p class="faint">Its products are left without a group.</p>` : ''}
			<div class="dlg-btns"><button class="btn" data-dlg="cancel">Cancel</button><button class="btn primary" data-dlg="ok">Save</button></div>`, (box) =>
		{
			box.addEventListener('click', (e) =>
			{
				const c = e.target.closest('[data-s]');
				if (!c) return;
				strategy = c.dataset.s;
				box.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === c));
			});
			box._name = () => box.querySelector('[data-name]').value.trim();
			setTimeout(() => box.querySelector('[data-name]').focus(), 50);
			S.ui.dlgBox = box;
		});
		const name = S.ui.dlgBox._name();
		const newId = await saveRow(r, 'product_groups', id, { name }, name || (g && g.name));
		if (r === 'ok' && newId && S.userfields.has('product_groups.expiration_strategy'))
		{
			await put(`/userfields/product_groups/${newId}`, { expiration_strategy: strategy }).catch(() => {});
			await loadStock().catch(() => {});
			draw();
		}
	}

	async function editSection(id)
	{
		const s = id ? S.data.sections.find((x) => x.id == id) : null;
		const r = await dialog(`
			<h3>${s ? 'Edit meal' : 'Add meal'}</h3>
			<div class="field"><label>Name</label><input data-name value="${esc(s ? s.name : '')}" maxlength="100" placeholder="Dinner"></div>
			<div class="field"><label>Time</label><input data-time value="${esc(s ? s.time_info || '' : '')}" placeholder="e.g. 18:00"><small class="faint">Meal ideas and leftovers use it to know when a meal has passed</small></div>
			${s ? `<button class="btn ghost danger" data-dlg="delete">${icon('trash')}Delete meal</button><p class="faint">Meals planned in it lose their section.</p>` : ''}
			<div class="dlg-btns"><button class="btn" data-dlg="cancel">Cancel</button><button class="btn primary" data-dlg="ok">Save</button></div>`, (box) =>
		{
			box._vals = () => ({ name: box.querySelector('[data-name]').value.trim(), time: box.querySelector('[data-time]').value.trim() });
			setTimeout(() => box.querySelector('[data-name]').focus(), 50);
			S.ui.dlgBox = box;
		});
		const v = S.ui.dlgBox._vals();
		const body = { name: v.name, time_info: v.time || null };
		if (!s) body.sort_number = (S.data.sections.filter((x) => x.id != -1).length + 1) * 10;
		await saveRow(r, 'meal_plan_sections', id, body, v.name || (s && s.name));
	}

	async function moveSection(id, n)
	{
		const secs = S.data.sections.filter((s) => s.id != -1);
		const i = secs.findIndex((s) => s.id == id);
		const j = i + n;
		if (i < 0 || j < 0 || j >= secs.length) return;
		[secs[i], secs[j]] = [secs[j], secs[i]];
		secs.forEach((s, k) => { s.sort_number = (k + 1) * 10; });
		S.data.sections = S.data.sections.filter((s) => s.id == -1).concat(secs);
		draw();
		try
		{
			for (const s of secs) await put(`/objects/meal_plan_sections/${s.id}`, { sort_number: s.sort_number });
		}
		catch (e) { toast('Grocy refused the change: ' + e.message, { error: true }); }
		await B.loadPlan().catch(() => {});
		draw();
		if (S.route === 'plan') renderView();
	}

	// Saves, adds or deletes a row of one of Grocy's lists; resolves the row's id
	async function saveRow(r, entity, id, body, name)
	{
		if (r !== 'ok' && r !== 'delete') return null;
		if (r === 'ok' && !body.name) { toast('Give it a name.', { error: true }); return null; }
		let out = id;
		try
		{
			if (r === 'delete')
			{
				if (!await confirmDialog({ title: `Delete ${name}?`, ok: 'Delete', danger: true })) return null;
				await del(`/objects/${entity}/${id}`);
				toast(`Deleted ${name}`);
			}
			else if (id)
			{
				await put(`/objects/${entity}/${id}`, body);
				toast(`Saved ${name}`);
			}
			else
			{
				const res = await post(`/objects/${entity}`, body);
				out = res && res.created_object_id;
				toast(`Added ${name}`);
			}
		}
		catch (e)
		{
			toast(e.message || 'Grocy refused the change', { error: true });
			return null;
		}
		await Promise.all([loadStock().catch(() => {}), B.loadPlan ? B.loadPlan().catch(() => {}) : null]);
		draw();
		renderView();
		return out;
	}

	// ---------------------------------------------------------------- Gemini

	async function aiSetup()
	{
		if (prefs.ai) { setPref('ai', false); return draw(); }
		if (prefs.geminiKey || C.gemini) { setPref('ai', true); return draw(); }
		const r = await dialog(`
			<div class="dlg-icon">${icon('sparkle')}</div>
			<h3>Gemini AI</h3>
			<p>Add a Gemini API key to turn it on. It estimates prices and due dates, fills in new products and suggests meals. Get a free key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com</a>.</p>
			<div class="field"><label>Gemini API key</label><input data-key autocomplete="off" spellcheck="false" placeholder="AIza…"></div>
			<p class="faint">Kept in this browser only. Gemini is called straight from it.</p>
			<div class="dlg-btns"><button class="btn" data-dlg="cancel">Not now</button><button class="btn primary" data-dlg="ok">Turn on Gemini</button></div>`, (box) =>
		{
			box._key = () => box.querySelector('[data-key]').value.trim();
			setTimeout(() => box.querySelector('[data-key]').focus(), 50);
			S.ui.dlgBox = box;
		});
		const key = S.ui.dlgBox._key();
		if (r !== 'ok' || !key) return;
		setPref('geminiKey', key);
		setPref('ai', true);
		draw();
		renderView();
	}

	async function pickModel()
	{
		let models = [];
		toast('Loading models…');
		try { models = B.ai.textModels(await B.ai.listModels()); }
		catch (e) { toast("Couldn't load the model list. Check your connection or Gemini key.", { error: true }); }
		const items = [{ value: 'gemini-flash-latest', label: 'Latest Flash (auto)', sub: 'Follows Google’s newest Flash, so it can change without notice' }]
			.concat(models.map((m) => ({ value: m.id, label: m.name, sub: m.id })));
		if (!items.some((i) => i.value === prefs.geminiModel)) items.push({ value: prefs.geminiModel, label: prefs.geminiModel });
		const v = await pickDialog({ title: 'Gemini model', body: 'Used for every Gemini call in Basil.', items: items.map((i) => Object.assign(i, { right: i.value === prefs.geminiModel ? '✓' : '' })) });
		if (v) { setPref('geminiModel', v); draw(); }
	}

	// ---------------------------------------------------------------- More tab

	function renderMore(v)
	{
		const CLASSIC = B.classic();
		const pages = B.pageList();
		v.innerHTML = `
			${topbar('More')}
			${pages.length ? `<div class="more-grid" style="margin-bottom:28px">
				${pages.map((p) => `<a class="card clickable" href="#/${esc(p.id)}"><span class="ico">${icon(p.icon)}</span><span>${esc(p.label)}<small>${esc(typeof p.sub === 'function' ? p.sub() : p.sub || '')}</small></span></a>`).join('')}
			</div>` : ''}
			<div class="more-grid" style="margin-bottom:28px">
				<button class="card clickable" data-act="settings"><span class="ico">${icon('settings')}</span><span>Settings<small>This device, meals, locations, Gemini</small></span></button>
			</div>
			${LINKS ? `<div class="section-label">In Grocy</div><div class="more-grid">
				${CLASSIC.map((n) => `<a class="card clickable" href="${U(n.href)}"><span class="ico">${icon(n.icon)}</span><span>${esc(n.label)}<small>${esc(n.sub)}</small></span></a>`).join('')}
			</div>` : `<div class="card more-note">${icon('external')}<span>Recipes, chores, master data and Grocy's settings are in Grocy itself: open it from Home Assistant's sidebar.<small>To link to Grocy from here, give the Basil add-on Grocy's direct address (its "Link to Grocy" option).</small></span></div>`}
			<div class="section-label" style="margin-top:28px">Account</div>
			<div class="more-grid">
				${LINKS
					? `<a class="card clickable" href="${U('/usersettings')}"><span class="ico">${icon('user')}</span><span>${esc(C.userName || 'User')}<small>User settings</small></span></a>`
					: `<div class="card more-user"><span class="ico">${icon('user')}</span><span>${esc(C.userName || 'User')}<small>Signed in to Grocy</small></span></div>`}
				${STANDALONE
					? `<button class="card clickable" data-act="set-disconnect"><span class="ico">${icon('logout')}</span><span>Disconnect<small>${esc(C.serverUrl || 'Forget the API key')}</small></span></button>`
					: LOGIN ? `<button class="card clickable" data-act="signout"><span class="ico">${icon('logout')}</span><span>Sign out<small>End this session</small></span></button>`
					: PROXIED ? '' : `<a class="card clickable" href="${U('/logout')}"><span class="ico">${icon('logout')}</span><span>Log out<small>End this session</small></span></a>`}
			</div>`;
	}

	B.views.more = renderMore;

	Object.assign(actions, {
		settings: () => openSettings(),
		'set-all': () => { S.ui.settingsAll = true; draw(); },
		'set-toggle': (el) =>
		{
			const k = el.dataset.id;
			setPref(k, !prefs[k]);
			if (k === 'sounds' && prefs.sounds) sound('printed');
			if (k === 'vibration' && prefs.vibration) buzz(200);
			if (k === 'scanOnly') { closeSheet(true); history.replaceState(null, '', '#/scan'); B.restart(); toast(prefs.scanOnly ? 'Scan only: the gear brings Settings back' : 'All tabs are back'); return; }
			draw();
			renderView();
		},
		'set-device-loc': async () =>
		{
			const v = await pickDialog({ title: 'Device location', body: 'Purchases go here, and consumes take from here first.', items: [{ value: '-', label: 'Item defaults', right: prefs.deviceLocation ? '' : '✓' }]
				.concat(S.data.locations.map((l) => ({ value: String(l.id), label: (l.is_freezer == 1 ? '❄ ' : '') + l.name, right: String(l.id) === String(prefs.deviceLocation) ? '✓' : '' }))) });
			if (v) { setPref('deviceLocation', v === '-' ? '' : v); draw(); renderView(); }
		},
		'set-lookup': async () =>
		{
			const v = await pickDialog({ title: 'Look up unknown barcodes', items: LOOKUPS.map((l) => ({ value: l.id, label: l.label, sub: l.sub, right: l.id === prefs.lookup ? '✓' : '' })) });
			if (v) { setPref('lookup', v); draw(); }
		},
		'set-sort': async () =>
		{
			const v = await pickDialog({ title: 'Sort order', items: Object.entries(SORTS).map(([k, l]) => ({ value: k, label: l, right: k === prefs.sort ? '✓' : '' })) });
			if (v) { setPref('sort', v); draw(); renderView(); }
		},
		'set-due-soon': async () =>
		{
			const opts = [...new Set([1, 2, 3, 5, 7, 10, 14, 30, C.dueSoonDays])].sort((a, b) => a - b);
			const v = await pickDialog({ title: 'Due soon', items: opts.map((n) => ({ value: String(n), label: n === 1 ? 'Within 1 day' : `Within ${n} days`, right: n == C.dueSoonDays ? '✓' : '' })) });
			if (!v) return;
			try { await put('/user/settings/stock_due_soon_days', { value: v }); }
			catch (e) { toast('Couldn’t save it in Grocy'); return; }
			C.userSettings.stock_due_soon_days = v;
			C.dueSoonDays = parseInt(v, 10);
			draw();
			renderView();
		},
		'set-chores-soon': async () =>
		{
			const now = parseInt(C.userSettings.chores_due_soon_days || 5, 10);
			const opts = [...new Set([1, 2, 3, 5, 7, 14, now])].sort((a, b) => a - b);
			const v = await pickDialog({ title: 'Chores due soon', items: opts.map((n) => ({ value: String(n), label: n === 1 ? 'Within 1 day' : `Within ${n} days`, right: n == now ? '✓' : '' })) });
			if (!v) return;
			try { await put('/user/settings/chores_due_soon_days', { value: v }); }
			catch (e) { toast('Couldn’t save it in Grocy'); return; }
			C.userSettings.chores_due_soon_days = v;
			draw();
			renderView();
		},
		'set-chores-view': async () =>
		{
			const now = prefs.choresView === 'person' ? 'person' : 'when';
			const v = await pickDialog({ title: 'Show chores', items: Object.entries(CHORE_VIEWS).map(([k, l]) => ({ value: k, label: l, right: k === now ? '✓' : '' })) });
			if (!v) return;
			setPref('choresView', v);
			draw();
			renderView();
		},
		'set-plan-days': async () =>
		{
			const v = await pickDialog({ title: 'Days to show', items: [1, 3, 5, 7].map((n) => ({ value: String(n), label: n === 1 ? '1 day' : `${n} days`, right: n == (prefs.planDays || 3) ? '✓' : '' })) });
			if (!v) return;
			setPref('planDays', parseInt(v, 10));
			S.ui.weekOffset = 0;
			draw();
			if (S.route === 'plan') B.loadPlan().then(renderView).catch(() => {});
		},
		'set-loc': (el) => editLocation(el.dataset.id),
		'set-group': (el) => editGroup(el.dataset.id),
		'set-section': (el) => editSection(el.dataset.id),
		'set-section-move': (el) => moveSection(el.dataset.id, parseInt(el.dataset.n, 10)),
		'set-ai': () => aiSetup(),
		'set-model': () => pickModel(),
		'set-ai-remove': async () =>
		{
			if (!await confirmDialog({ title: 'Disconnect Gemini', ok: 'Remove', danger: true, body: 'Basil forgets your Gemini API key and turns Gemini AI off. To use it again, you’ll enter a key again.' })) return;
			setPref('geminiKey', '');
			setPref('ai', false);
			draw();
		},
		'set-sync': async () => { await refresh(); toast('Synced with Grocy'); draw(); },
		'set-disconnect': async () =>
		{
			if (!await confirmDialog({ title: 'Disconnect from Grocy?', ok: 'Disconnect', danger: true, body: "Basil forgets this server and its API key in this browser. Your Grocy data isn't touched." })) return;
			localStorage.removeItem(B.STORE_KEY);
			location.reload();
		}
	});

	// The theme row lives here now; redraw it after switching
	const theme = actions.theme;
	actions.theme = async () => { await theme(); draw(); };

	document.addEventListener('input', (e) =>
	{
		const k = e.target.dataset.prefRange;
		if (!k) return;
		const v = parseInt(e.target.value, 10);
		setPref(k, v > 10 ? 0 : v);
		const em = e.target.closest('.set-row').querySelector('em');
		if (em) em.textContent = v > 10 ? 'Forever' : v + ' s';
	});

	Object.assign(B, { openSettings, renderMore });
})(window.Basil);
