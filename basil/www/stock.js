/* Basil Web: the Stock tab, the product sheet and Edit product. Loaded after app.js (the shared core, Basil). */
(function (B)
{
	'use strict';
	const { C, S, LINKS, U, NEVER, get, post, put, del, esc, $, nf, byName, debounce, icon, groupIcon, thumb, iso, parseDay, today, addDays, daysUntil, fmtDay,
		loc, grp, qu, amountText, loadStock, refresh, dueInfo, productRows, matchesQuery, realDate, stripHtml, putEntry, topbar, renderView,
		openSheet, closeSheet, toast, actions, prefs, setPref, labels, printEntry, printProduct, confirmDialog, pickDialog, dialog, dateDialog,
		productPictureUrl, viewPhoto, choosePhoto, setProductPicture, qrSvg, buzz } = B;

	const SORTS = [
		{ id: 'smart', label: 'Needs attention' },
		{ id: 'due', label: 'Due date' },
		{ id: 'purchased', label: 'Purchase date' },
		{ id: 'name', label: 'Name' }
	];
	const isFreezer = (l) => l && l.is_freezer == 1;
	const locIcon = (l) => icon(isFreezer(l) ? 'snow' : 'pin');
	const UNGROUPED = 'none';

	// ---------------------------------------------------------------- Stock view

	function renderStock(v)
	{
		v.innerHTML = `
			${topbar('Stock', `<button class="icon-btn" data-act="audit" title="Stock audit">${icon('cards')}</button>`)}
			<div class="stock-controls">
				<div class="search-wrap">
					<label class="search">
						${icon('search')}
						<input id="stock-q" type="search" placeholder="${B.cameraUnavailable() ? 'Search, or scan to look up' : 'Search or scan a barcode'}" autocomplete="off" value="${esc(S.ui.q)}">
						${S.ui.q ? `<button class="icon-btn" data-act="clear-q" title="Clear">${icon('x')}</button>`
							: B.cameraUnavailable() ? `<span class="hint">${icon('qr')}</span>`
							: `<button class="icon-btn hint" data-act="cam-search" title="Scan a barcode with the camera">${icon('camera')}</button>`}
					</label>
					<div id="stock-sugg" class="suggest" hidden></div>
				</div>
				<div id="stock-dyn"></div>
			</div>
			<div id="stock-list"></div>
			<a class="fab" href="#/scan" title="Scan in">${icon('plus')}</a>`;
		renderStockDynamic();
	}

	// Rows the location, group and toggles let through (q narrows them separately)
	function scoped(rows, skip)
	{
		return rows.filter((r) =>
		{
			if (skip !== 'loc' && S.ui.loc !== 'all' && !rowLocs(r).includes(S.ui.loc)) return false;
			if (skip !== 'group' && S.ui.group !== 'all' && (S.ui.group === UNGROUPED ? !!r.p.product_group_id : r.p.product_group_id != S.ui.group)) return false;
			if (S.ui.onlyLow && !r.low) return false;
			if (S.ui.onlyDue && !(r.amount > 0 && r.due && r.due.level !== 'ok')) return false;
			return S.ui.showAll || S.ui.onlyLow || r.amount > 0;
		});
	}

	const rowLocs = (r) => (r.locIds.length ? r.locIds : [String(r.p.location_id)]);

	function sortRows(rows)
	{
		const name = (a, b) => byName(a.p, b.p);
		const days = (r) => (r.amount > 0 && r.due ? r.due.days : Infinity);
		const bought = (r) => (r.purchased ? r.purchased.slice(0, 10) : '');
		const by = {
			smart: (a, b) =>
			{
				const tier = (r) => (r.amount > 0 && r.due && r.due.days <= C.dueSoonDays ? 0 : r.low ? 1 : 2);
				const t = tier(a) - tier(b);
				if (t) return t;
				if (tier(a) === 0) return a.due.days - b.due.days || name(a, b);
				if (tier(a) === 1) return (b.min - b.amount) - (a.min - a.amount) || name(a, b);
				return (bought(a) ? 0 : 1) - (bought(b) ? 0 : 1) || bought(b).localeCompare(bought(a)) || name(a, b);
			},
			due: (a, b) => (days(a) === days(b) ? 0 : days(a) < days(b) ? -1 : 1) || name(a, b),
			purchased: (a, b) => (bought(a) ? 0 : 1) - (bought(b) ? 0 : 1) || bought(b).localeCompare(bought(a)) || name(a, b),
			name
		};
		return rows.sort(by[prefs.sort] || by.smart);
	}

	function renderStockDynamic()
	{
		const dyn = $('#stock-dyn');
		if (!dyn) return;
		const keepScroll = [...dyn.querySelectorAll('.scroller')].map((s) => s.scrollLeft);
		const all = productRows();
		const q = S.ui.q.trim();
		const matching = all.filter((r) => matchesQuery(r, q));

		// Location tiles count what the group and search leave; group chips what the location leaves
		const forLocs = scoped(matching, 'loc');
		const locs = S.data.locations.filter((l) => S.ui.loc === String(l.id) || forLocs.some((r) => rowLocs(r).includes(String(l.id))));
		const tiles = [{ id: 'all', name: 'All', ic: icon('archive'), rows: forLocs }]
			.concat(locs.map((l) => ({ id: String(l.id), name: l.name, ic: locIcon(l), rows: forLocs.filter((r) => rowLocs(r).includes(String(l.id))) })));
		const forGroups = scoped(matching, 'group');
		const groups = S.data.groups.filter((g) => S.ui.group == g.id || forGroups.some((r) => r.p.product_group_id == g.id));
		const ungrouped = forGroups.some((r) => !r.p.product_group_id);
		// Groups get cards like the locations', each with an icon guessed from its name, as on Android
		const groupTiles = [{ act: 'group', id: 'all', name: 'All groups', ic: icon('archive'), rows: forGroups }]
			.concat(groups.map((g) => ({ act: 'group', id: String(g.id), name: g.name, ic: groupIcon(g.name), rows: forGroups.filter((r) => r.p.product_group_id == g.id) })))
			.concat(ungrouped || S.ui.group === UNGROUPED ? [{ act: 'group', id: UNGROUPED, name: 'Ungrouped', ic: groupIcon(''), rows: forGroups.filter((r) => !r.p.product_group_id) }] : []);
		const tile = (t) =>
		{
			const low = t.rows.filter((r) => r.low).length;
			const on = t.act === 'group' ? String(S.ui.group) === t.id : S.ui.loc === t.id;
			return `<button class="loc-tile ${t.act === 'group' ? 'group-tile' : ''} ${on ? 'active' : ''}" data-act="${t.act || 'loc'}" data-id="${t.id}">
				<div class="name">${t.ic}<span>${esc(t.name)}</span></div>
				<div class="num">${t.rows.length}${low ? `<span class="low">${low} low</span>` : ''}</div>
			</button>`;
		};
		const lowCount = all.filter((r) => r.low).length;
		const dueCount = all.filter((r) => r.amount > 0 && r.due && r.due.level !== 'ok').length;
		const sort = SORTS.find((x) => x.id === prefs.sort) || SORTS[0];

		dyn.innerHTML = `
			<div class="scroller">${tiles.map(tile).join('')}</div>
			<div class="scroller">
				<button class="chip" data-act="toggle-all">${icon(S.ui.showAll ? 'box' : 'checkCircle')}${S.ui.showAll ? 'All items' : 'In stock'} ${icon('swap')}</button>
				<button class="chip ${S.ui.onlyDue ? 'on' : ''}" data-act="only-due">${icon('clock')}Due soon (${dueCount})</button>
				<button class="chip ${S.ui.onlyLow ? 'on' : ''}" data-act="only-low">${icon('alert')}Low stock (${lowCount})</button>
				<button class="chip" data-act="stock-sort">${icon('sort')}${esc(sort.label)}</button>
			</div>
			${groups.length || ungrouped ? `<div class="scroller">${groupTiles.map(tile).join('')}</div>` : ''}`;
		dyn.querySelectorAll('.scroller').forEach((s, i) => { s.scrollLeft = keepScroll[i] || 0; });

		const rows = sortRows(scoped(matching));
		const list = $('#stock-list');
		if (!rows.length)
		{
			const out = all.filter((r) => r.amount <= 0).length;
			list.innerHTML = !all.length
				? `<div class="empty">${icon('box')}<b>Your Basil inventory is empty</b><div class="empty-btns"><a class="btn primary" href="#/scan">${icon('scan')}Scan</a></div></div>`
				: `<div class="empty">${icon('box')}<b>${S.ui.showAll ? 'No matching items' : 'No matching stock found'}</b>
					<div>${S.ui.showAll ? 'Try clearing your search or category filter.' : `Only in-stock items are shown by default (${out} out of stock).`}</div>
					<div class="empty-btns"><button class="btn" data-act="stock-clear">${icon('x')}Clear</button>${B.cameraUnavailable() ? '' : `<button class="btn" data-act="cam-search">${icon('camera')}Scan</button>`}</div></div>`;
			return;
		}
		list.innerHTML = `<div class="grid">${rows.map(productCard).join('')}</div>`;
	}

	function badges(r)
	{
		const out = [];
		if (r.dnb) out.push(`<span class="tag red">${icon('alert')}Do not buy</span>`);
		if (r.opened > 0) out.push(`<span class="tag green">${r.amount > 1 ? nf.format(r.opened) + ' opened' : 'Opened'}</span>`);
		if (r.amount <= 0) out.push('<span class="tag red">Out of stock</span>');
		else if (r.low) out.push('<span class="tag">Low stock</span>');
		if (r.amount > 0 && r.due && r.due.frac == null && r.due.level !== 'ok') out.push(`<span class="tag ${r.due.level === 'red' ? 'red' : 'amber'}">${esc(r.due.label)}</span>`);
		return out.join('');
	}

	function productCard(r)
	{
		const p = r.p;
		const meta = [r.amount > 0 ? r.locSummary : (loc(p.location_id) || {}).name, (grp(p.product_group_id) || {}).name || 'Ungrouped'].filter(Boolean).join(' • ');
		const cls = r.dnb || r.amount <= 0 ? 'bad' : r.low ? 'warn' : '';
		const bar = r.amount > 0 && r.due && r.due.frac != null;
		return `
			<div class="card product-card ${cls} ${r.amount > 0 ? '' : 'out'}" data-act="product" data-id="${p.id}" role="button" tabindex="0">
				${p.picture_file_name ? `<span data-act="photo" data-path="${esc(productPictureUrl(p.picture_file_name, 256))}">${thumb(p)}</span>` : thumb(p)}
				<div class="body">
					<div class="title">${esc(p.name)}</div>
					<div class="meta">${esc(meta)}</div>
					<div class="row"><span class="amount">${r.amount > 0 ? esc(amountText(r.amount, p.qu_id_stock)) : ''}</span>${badges(r)}</div>
					${bar ? `
					<div class="duebar">
						<div class="track"><div class="fill ${r.due.level}" style="width:${(r.due.frac * 100).toFixed(1)}%"></div></div>
						<span class="lbl ${r.due.level}">${esc(r.due.label)}</span>
					</div>` : ''}
				</div>
			</div>`;
	}

	// ---------------------------------------------------------------- search suggestions

	// 0 starts with q, 1 a word starts with q, 2 contains q, 3 a barcode starts with q
	function rankName(name, q)
	{
		const n = String(name || '').toLowerCase();
		const i = n.indexOf(q);
		if (i === 0) return 0;
		if (i > 0 && new RegExp('(^|[^\\p{L}\\p{N}])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u').test(n)) return 1;
		return i > 0 ? 2 : -1;
	}

	function rankProducts(q, products, limit)
	{
		const out = [];
		for (const p of products)
		{
			let t = rankName(p.name, q);
			if (t < 0 && (S.data.barcodesByProduct.get(String(p.id)) || []).some((b) => b.toLowerCase().startsWith(q))) t = 3;
			if (t >= 0) out.push({ p, t });
		}
		return out.sort((a, b) => a.t - b.t || byName(a.p, b.p)).slice(0, limit || 50).map((x) => x.p);
	}

	const mark = (name, q) =>
	{
		const i = String(name).toLowerCase().indexOf(q);
		return i < 0 ? esc(name) : esc(name.slice(0, i)) + '<b>' + esc(name.slice(i, i + q.length)) + '</b>' + esc(name.slice(i + q.length));
	};

	function renderSuggestions()
	{
		const box = $('#stock-sugg');
		const input = $('#stock-q');
		if (!box || !input) return;
		const q = S.ui.q.trim().toLowerCase();
		if (!q || document.activeElement !== input || S.ui.suggPicked === S.ui.q) { box.hidden = true; return; }
		const rows = productRows();
		const count = (pred) => rows.filter((r) => (S.ui.showAll || r.amount > 0) && pred(r)).length;
		const byRank = (list) => list.map((x) => ({ x, t: rankName(x.name, q) })).filter((y) => y.t >= 0).sort((a, b) => a.t - b.t || byName(a.x, b.x)).map((y) => y.x);
		const locs = byRank(S.data.locations);
		const groups = byRank(S.data.groups);
		const products = rankProducts(q, rows.map((r) => r.p));
		if (!locs.length && !groups.length && (!products.length || (products.length === 1 && products[0].name.toLowerCase() === q)))
		{
			box.hidden = true;
			return;
		}
		const sections = [
			locs.length && { title: 'Locations', html: locs.map((l) => { const n = count((r) => rowLocs(r).includes(String(l.id))); return `<button class="sugg" data-act="sugg-loc" data-id="${l.id}">${locIcon(l)}<span>${mark(l.name, q)}<small>${n} product${n === 1 ? '' : 's'}</small></span></button>`; }).join('') },
			groups.length && { title: 'Product groups', html: groups.map((g) => { const n = count((r) => r.p.product_group_id == g.id); return `<button class="sugg" data-act="sugg-group" data-id="${g.id}">${groupIcon(g.name)}<span>${mark(g.name, q)}<small>${n} product${n === 1 ? '' : 's'}</small></span></button>`; }).join('') },
			products.length && { title: 'Products', html: products.map((p) =>
			{
				const r = S.data.rowsById.get(String(p.id));
				return `<button class="sugg" data-act="sugg-product" data-id="${p.id}">${thumb(p, 64, 'sm')}<span>${mark(p.name, q)}<small class="${r && r.amount > 0 ? '' : 'red'}">${r && r.amount > 0 ? esc(amountText(r.amount, p.qu_id_stock) + ' · ' + r.locSummary) : 'Out of stock'}</small></span></button>`;
			}).join('') }
		].filter(Boolean);
		box.innerHTML = sections.map((s) => (sections.length > 1 ? `<div class="sugg-h">${s.title}</div>` : '') + s.html).join('');
		box.hidden = false;
	}

	// ---------------------------------------------------------------- Product sheet

	// Entries folded into batches: same due day, opened state and location
	function batchesOf(entries)
	{
		const map = new Map();
		for (const e of entries)
		{
			if (!(parseFloat(e.amount) > 0)) continue;
			const due = realDate(e.best_before_date) ? e.best_before_date.slice(0, 10) : '';
			const k = [due, e.open == 1 ? 1 : 0, e.location_id].join('|');
			if (!map.has(k)) map.set(k, { due, open: e.open == 1, locationId: e.location_id, amount: 0, entries: [] });
			const b = map.get(k);
			b.amount += parseFloat(e.amount);
			b.entries.push(e);
		}
		return [...map.values()].sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : (b.open - a.open));
	}

	function batchDueLabel(due)
	{
		if (!due) return 'No due date';
		const d = daysUntil(due);
		const day = parseDay(due);
		if (d < 0) return `Expired ${-d}d ago`;
		if (d === 0) return 'Due today';
		if (d === 1) return 'Due tomorrow';
		if (d < 7) return 'Due ' + day.toLocaleDateString(C.locale, { weekday: 'short' });
		return 'Due ' + day.toLocaleDateString(C.locale, day.getFullYear() === today().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
	}

	const md = (s) => (s ? parseDay(s).toLocaleDateString(C.locale, { month: 'numeric', day: 'numeric' }) : '');

	async function openProduct(id)
	{
		const p = S.data.productsById.get(String(id));
		if (!p) return;
		const sheet = openSheet(`<div class="grab"></div><h2>${esc(p.name)}</h2><div class="skeleton"></div>`);
		sheet.dataset.product = id;
		await fillProductSheet(sheet, p);
	}

	async function fillProductSheet(sheet, p)
	{
		try
		{
			const [details, entries] = await Promise.all([get(`/stock/products/${p.id}`), get(`/stock/products/${p.id}/entries`)]);
			let parent = null;
			if (p.parent_product_id)
			{
				parent = await get(`/stock/products/${p.parent_product_id}`).catch(() => null);
			}
			if (!sheet.isConnected) return;
			S.ui.sheetEntries = entries;
			sheet.innerHTML = productSheetHtml(S.data.productsById.get(String(p.id)) || p, details, entries, parent);
		}
		catch (e)
		{
			if (sheet.isConnected) sheet.innerHTML = `<div class="grab"></div><h2>${esc(p.name)}</h2><div class="empty">${esc(e.message)}</div>`;
		}
	}

	function productSheetHtml(p, details, entries, parent)
	{
		const row = S.data.rowsById.get(String(p.id)) || { amount: 0, dnb: B.flagged(p, 'do_not_buy') };
		const total = entries.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
		const sealed = entries.filter((e) => e.open != 1 && e.amount > 0);
		const inList = S.data.shopping.some((i) => i.product_id == p.id && i.shopping_list_id == S.ui.listId && i.done != 1);
		const batches = batchesOf(entries);

		// One stepper per location holding it, the product's own location first
		const byLoc = new Map();
		for (const e of entries) byLoc.set(String(e.location_id), (byLoc.get(String(e.location_id)) || 0) + (parseFloat(e.amount) || 0));
		if (!byLoc.has(String(p.location_id))) byLoc.set(String(p.location_id), 0);
		let steppers = [...byLoc.entries()].sort((a, b) => (a[0] == p.location_id ? -1 : b[0] == p.location_id ? 1 : b[1] - a[1]));
		if (steppers.length > 1) steppers = steppers.filter(([lid, n]) => n > 0 || lid == p.location_id);

		let parentLine = '';
		if (parent && parent.product)
		{
			const others = (parseFloat(parent.stock_amount_aggregated != null ? parent.stock_amount_aggregated : parent.stock_amount) || 0) - total;
			if (others > 0) parentLine = `<div class="parent-line">${icon('archive')}+${nf.format(others)} more in ${esc(parent.product.name)}</div>`;
		}

		return `
			<div class="grab"></div>
			<h2>${esc(p.name)}</h2>
			${row.dnb ? `<div class="banner red">${icon('alert')}Marked Do Not Buy in Grocy</div>` : ''}
			<div class="sheet-head ${p.picture_file_name || p._emoji ? '' : 'no-pic'}">
				${p.picture_file_name ? `<span data-act="photo" data-path="${esc(productPictureUrl(p.picture_file_name, 256))}">${thumb(p, 240, 'lg')}</span>` : p._emoji ? thumb(p, 240, 'lg') : ''}
				<div class="action-grid">
					${labels() ? `<button class="btn" data-act="p-print" data-id="${p.id}" ${entries.length ? '' : 'disabled'}>${icon('printer')}Print</button>` : ''}
					<button class="btn" data-act="p-open" data-id="${p.id}" ${sealed.length ? '' : 'disabled'}>${icon('open')}Open</button>
					<button class="btn ${inList ? 'primary' : ''}" data-act="p-shop" data-id="${p.id}">${icon(inList ? 'check' : 'cart')}${inList ? 'On list' : 'Shop'}</button>
					<button class="btn" data-act="p-code" data-id="${p.id}">${icon('qr')}Code</button>
					<button class="btn" data-act="p-spoil" data-id="${p.id}" ${total > 0 ? '' : 'disabled'}>${icon('trash')}Spoiled</button>
				</div>
			</div>
			<div class="scroller batches">
				${batches.length ? batches.map((b, i) =>
				{
					const d = b.due ? daysUntil(b.due) : null;
					const cls = d == null ? '' : d < 0 ? 'red' : d <= 3 ? 'amber' : '';
					return `<button class="batch ${cls}" data-act="batch" data-i="${i}">
						<b>${esc(batchDueLabel(b.due))}${icon('pencil', 'tiny')}</b>
						<span>${b.open ? icon('open', 'tiny') : ''}${nf.format(b.amount)} ${b.open ? 'opened' : 'sealed'}</span>
						<span class="faint">${icon('pin', 'tiny')}${esc((loc(b.locationId) || {}).name || '')}</span>
					</button>`;
				}).join('') : '<span class="tag red">No stock</span>'}
			</div>
			${steppers.map(([lid, n]) => `
			<div class="stepper">
				<div class="what">
					<div class="big">${esc((loc(lid) || {}).name || 'Stock')}</div>
					<div class="muted">${esc(amountText(n, p.qu_id_stock)) || nf.format(n)}</div>
				</div>
				<button class="round" data-act="p-consume" data-id="${p.id}" data-loc="${lid}" title="Consume 1" ${n > 0 ? '' : 'disabled'}>${icon('minus')}</button>
				<button class="round" data-act="p-add" data-id="${p.id}" data-loc="${lid}" title="Add 1">${icon('plus')}</button>
			</div>`).join('')}
			${details.last_price ? `<div class="faint" style="margin:8px 4px 0">Last price ${esc(new Intl.NumberFormat(C.locale, { style: 'currency', currency: C.currency || 'USD' }).format(details.last_price))}</div>` : ''}
			${parentLine}
			<div class="action-grid" style="margin-top:14px">
				<button class="btn" data-act="p-edit" data-id="${p.id}">${icon('pencil')}Edit product</button>
				${LINKS ? `<a class="btn" href="${U('/stockentries?product=' + p.id)}">${icon('journal')}Stock entries</a>` : ''}
			</div>`;
	}

	function reopenProductIfOpen(id)
	{
		const sheet = $('.sheet.open');
		const p = S.data.productsById.get(String(id));
		if (sheet && sheet.dataset.product == id && p) fillProductSheet(sheet, p);
	}

	// Tries a stock booking with fewer fields each time Grocy answers 400
	async function tryLadder(path, bodies)
	{
		let last;
		for (const body of bodies)
		{
			try { return await post(path, body); }
			catch (e)
			{
				last = e;
				if (e.status && e.status !== 400) throw e;
			}
		}
		throw last;
	}

	function dueFor(p, locationId)
	{
		const frozen = loc(locationId) && loc(locationId).is_freezer == 1 && parseInt(p.default_best_before_days_after_freezing, 10) > 0;
		const days = parseInt(frozen ? p.default_best_before_days_after_freezing : p.default_best_before_days, 10) || 0;
		return days === -1 ? NEVER : iso(addDays(today(), Math.max(0, days)));
	}

	async function stockAction(kind, id, locationId)
	{
		const p = S.data.productsById.get(String(id));
		const row = S.data.rowsById.get(String(id));
		const lid = locationId ? parseInt(locationId, 10) : null;
		try
		{
			let log;
			if (kind === 'p-add')
			{
				if (row && row.dnb && !await confirmDialog({ icon: 'alert', title: 'Do Not Buy', danger: true, ok: 'Purchase anyway',
					body: `${p.name} is marked Do Not Buy in Grocy. Purchase 1 ${B.quName(p.qu_id_stock, 1)} anyway?` })) return;
				const due = dueFor(p, lid || p.location_id);
				const base = { amount: 1, best_before_date: due, transaction_type: 'purchase', location_id: lid };
				const strip = (o, ...k) => { const x = Object.assign({}, o); k.forEach((n) => delete x[n]); return x; };
				log = await tryLadder(`/stock/products/${id}/add`, [
					base, Object.assign({}, base, { best_before_date: NEVER }), strip(base, 'location_id'),
					strip(Object.assign({}, base, { best_before_date: NEVER }), 'location_id'), strip(base, 'transaction_type'),
					strip(base, 'best_before_date'), { amount: 1 }
				].map((b) => { if (b.location_id == null) delete b.location_id; return b; }));
			}
			else if (kind === 'p-consume' || kind === 'p-spoil')
			{
				const base = { amount: 1, transaction_type: 'consume', spoiled: kind === 'p-spoil' };
				log = await tryLadder(`/stock/products/${id}/consume`, (lid ? [Object.assign({ location_id: lid }, base)] : []).concat([base, Object.assign({ allow_subproduct_substitution: true }, base)]));
			}
			const tid = Array.isArray(log) && log.length ? log[0].transaction_id : null;
			const verb = { 'p-add': 'Added 1', 'p-consume': 'Used 1', 'p-spoil': 'Marked 1 spoiled' }[kind];
			await loadStock();
			const after = S.data.rowsById.get(String(id));
			const lowNow = kind !== 'p-add' && after && after.low && !(row && row.low);
			toast(lowNow ? `Low stock alert: ${p.name} (${amountText(after.amount, p.qu_id_stock)} left)` : `${verb} · ${p ? p.name : ''}`,
				tid ? { action: 'Undo', onAction: () => undoTransaction(tid, id) } : {});
			renderView();
			reopenProductIfOpen(id);
		}
		catch (e)
		{
			toast('Failed to update quantity: ' + e.message, { error: true });
		}
	}

	async function undoTransaction(tid, productId)
	{
		try
		{
			await post(`/stock/transactions/${tid}/undo`);
			toast('Undone');
			B.sound('undone');
			await loadStock();
			renderView();
			if (productId) reopenProductIfOpen(productId);
		}
		catch (e)
		{
			toast(/undone/i.test(e.message) ? 'Already undone' : e.message, { error: true });
		}
	}

	// Labels for entries that look alike are the same label, so one choice each
	function labelChoices(entries)
	{
		const map = new Map();
		for (const e of entries)
		{
			if (!(parseFloat(e.amount) > 0)) continue;
			const due = realDate(e.best_before_date) ? e.best_before_date.slice(0, 10) : '';
			const k = [e.open == 1, (e.purchased_date || '').slice(0, 10), (e.opened_date || '').slice(0, 10), due].join('|');
			if (!map.has(k)) map.set(k, { e, amount: 0, due });
			map.get(k).amount += parseFloat(e.amount);
		}
		return [...map.values()].sort((a, b) => (b.e.open == 1) - (a.e.open == 1) || (a.due || '9').localeCompare(b.due || '9'));
	}

	const choiceText = (c) => `${c.e.open == 1 ? 'Opened ' + md(c.e.opened_date) : c.e.purchased_date ? 'Purchased ' + md(c.e.purchased_date) : 'Sealed'} · ${c.due ? 'Due ' + md(c.due) : 'No due date'}`;

	async function printLabel(id)
	{
		const entries = S.ui.sheetEntries || await get(`/stock/products/${id}/entries`);
		const choices = labelChoices(entries);
		let target;
		if (!choices.length) target = { product: true };
		else if (choices.length === 1) target = { entry: choices[0].e.id };
		else
		{
			target = await pickDialog({
				title: 'Print which label?',
				items: choices.map((c) => ({ value: { entry: c.e.id }, label: choiceText(c), right: '×' + nf.format(c.amount) }))
					.concat([{ value: { product: true }, label: 'Product label (no dates)', divider: true }])
			});
			if (!target) return;
		}
		try
		{
			if (target.entry) await printEntry(target.entry);
			else await printProduct(id);
			toast('Label printing');
		}
		catch (e)
		{
			toast('Print failed: ' + e.message, { error: true });
		}
	}

	async function openOne(id)
	{
		const p = S.data.productsById.get(String(id));
		const entries = S.ui.sheetEntries || await get(`/stock/products/${id}/entries`);
		const sealed = entries.filter((e) => e.open != 1 && e.amount > 0)
			.sort((a, b) => (a.best_before_date || '').localeCompare(b.best_before_date || '') || (a.purchased_date || '').localeCompare(b.purchased_date || ''));
		const byDay = new Map();
		for (const e of sealed)
		{
			const due = realDate(e.best_before_date) ? e.best_before_date.slice(0, 10) : '';
			if (!byDay.has(due)) byDay.set(due, { e, amount: 0, due });
			byDay.get(due).amount += parseFloat(e.amount);
		}
		let stockId = null;
		if (byDay.size > 1)
		{
			stockId = await pickDialog({ title: 'Open which one?', items: [...byDay.values()].map((c) => ({ value: c.e.stock_id, label: choiceText(c), right: '×' + nf.format(c.amount) })) });
			if (!stockId) return;
		}
		try
		{
			const log = await post(`/stock/products/${id}/open`, stockId ? { amount: 1, stock_entry_id: stockId } : { amount: 1 });
			const tid = Array.isArray(log) && log.length ? log[0].transaction_id : null;
			toast(`Opened 1 · ${p.name}`, tid ? { action: 'Undo', onAction: () => undoTransaction(tid, id) } : {});
			await loadStock();
			renderView();
			reopenProductIfOpen(id);
		}
		catch (e)
		{
			toast(e.message, { error: true });
		}
	}

	// Change a batch's due date or location
	async function editBatch(i)
	{
		const sheet = $('.sheet.open');
		const id = sheet && sheet.dataset.product;
		const entries = S.ui.sheetEntries || [];
		const b = batchesOf(entries)[i];
		if (!b) return;
		let due = b.due, lid = String(b.locationId);
		const fmt = (d) => (d ? parseDay(d).toLocaleDateString(C.locale, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'No due date');
		const r = await dialog(`
			<h3>${nf.format(b.amount)} ${b.open ? 'opened' : 'sealed'}</h3>
			<label class="dlg-label">Due date</label>
			<button class="btn block" data-due>${icon('editDate')}<span>${esc(fmt(due))}</span></button>
			<label class="dlg-label">Location</label>
			<div class="chips">${S.data.locations.map((l) => `<button class="chip ${String(l.id) === lid ? 'on' : ''}" data-loc="${l.id}">${locIcon(l)}${esc(l.name)}</button>`).join('')}</div>
			<div class="dlg-btns"><button class="btn" data-dlg="cancel">Cancel</button><button class="btn primary" data-dlg="ok" disabled>Save</button></div>`, (box) =>
		{
			const sync = () =>
			{
				box.querySelector('[data-due] span').textContent = fmt(due);
				box.querySelectorAll('[data-loc]').forEach((c) => c.classList.toggle('on', c.dataset.loc === lid));
				box.querySelector('[data-dlg="ok"]').disabled = due === b.due && lid === String(b.locationId);
			};
			box.addEventListener('click', async (e) =>
			{
				const l = e.target.closest('[data-loc]');
				if (l) { lid = l.dataset.loc; sync(); }
				if (e.target.closest('[data-due]'))
				{
					const d = await dateDialog({ title: 'Due date', start: due || iso(addDays(today(), 7)), none: !!due });
					if (d) { due = d === NEVER ? '' : d; sync(); }
				}
			});
		});
		if (r !== 'ok') return;
		try
		{
			const fresh = await get(`/stock/products/${id}/entries`);
			for (const old of b.entries)
			{
				const e = fresh.find((x) => x.id == old.id);
				if (e) await putEntry(e, { best_before_date: due || NEVER, location_id: parseInt(lid, 10) });
			}
			toast('Batch updated');
			await loadStock();
			renderView();
			reopenProductIfOpen(id);
		}
		catch (e)
		{
			toast("Couldn't change the stock entry: " + e.message, { error: true });
		}
	}

	async function showCode(id)
	{
		const p = S.data.productsById.get(String(id));
		const sheet = openSheet(`
			<div class="grab"></div>
			<h2>Grocycode</h2>
			<div style="display:grid;place-items:center;gap:12px">
				<div class="qr"><div class="skeleton"></div></div>
				<b>${esc(p.name)}</b>
				<code class="muted">grcy:p:${p.id}</code>
			</div>`);
		try
		{
			const svg = await qrSvg(`grcy:p:${p.id}`);
			const box = sheet.querySelector('.qr');
			if (box) box.innerHTML = svg;
		}
		catch (e)
		{
			const box = sheet.querySelector('.qr');
			if (box) box.innerHTML = `<div class="faint">${esc(e.message)}</div>`;
		}
	}

	// ---------------------------------------------------------------- Edit product

	// Grocy keeps notes as HTML; Basil edits them as plain text
	function htmlToText(html)
	{
		return String(html || '')
			.replace(/<br\s*\/?>\s*<\/p>/gi, '</p>').replace(/<br\s*\/?>/gi, '\n')
			.replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '• ').replace(/<[^>]*>/g, '')
			.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
			.split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();
	}

	function textToHtml(text)
	{
		text = String(text || '').trim();
		if (!text) return '';
		return text.split('\n').map((l) => (l.trim() ? `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>` : '<p><br></p>')).join('');
	}

	function openEdit(id)
	{
		const p = S.data.productsById.get(String(id));
		if (!p) return;
		const st = {
			name: p.name, location_id: String(p.location_id), product_group_id: p.product_group_id ? String(p.product_group_id) : '',
			min: parseFloat(p.min_stock_amount) || 0, due_type: p.due_type == 2 ? 2 : 1,
			days: parseInt(p.default_best_before_days, 10) || 0, open: parseInt(p.default_best_before_days_after_open, 10) || 0,
			freeze: parseInt(p.default_best_before_days_after_freezing, 10) || 0, thaw: parseInt(p.default_best_before_days_after_thawing, 10) || 0,
			noFreeze: p.should_not_be_frozen == 1, notes: htmlToText(p.description)
		};
		const dayField = (k, label) => `<div class="field"><label>${label}</label><input type="number" min="0" inputmode="numeric" data-f="${k}" value="${st[k] || ''}" placeholder="0 (off)"></div>`;
		const sheet = openSheet(`
			<div class="grab"></div>
			<div class="edit-head">
				<span data-act="edit-photo" data-id="${p.id}" title="Change picture">${thumb(p, 160, 'lg')}<i>${icon('camera')}</i></span>
				<div><h2 style="margin:0">Edit product</h2><div class="muted">${esc(p.name)}</div></div>
				<button class="icon-btn danger" data-act="edit-delete" data-id="${p.id}" title="Delete product">${icon('trash')}</button>
			</div>
			${B.flagged(p, 'do_not_buy') ? `<div class="banner red">${icon('alert')}Marked Do Not Buy in Grocy</div>` : ''}
			<div class="action-grid" style="margin-bottom:14px">
				<button class="btn" data-act="edit-photo" data-id="${p.id}" data-capture="1">${icon('camera')}Take photo</button>
				<button class="btn" data-act="edit-photo" data-id="${p.id}">${icon('image')}Choose picture</button>
			</div>
			<form id="edit-form">
				<div class="field"><label>Item name</label><input data-f="name" value="${esc(st.name)}" maxlength="120"></div>
				<label class="dlg-label">Default location</label>
				<div class="chips" data-pick="location_id">${S.data.locations.map((l) => `<button type="button" class="chip ${String(l.id) === st.location_id ? 'on' : ''}" data-v="${l.id}">${locIcon(l)}${esc(l.name)}</button>`).join('')}</div>
				<label class="dlg-label">Product group</label>
				<div class="chips" data-pick="product_group_id">${S.data.groups.map((g) => `<button type="button" class="chip ${String(g.id) === st.product_group_id ? 'on' : ''}" data-v="${g.id}">${esc(g.name)}</button>`).join('')}<button type="button" class="chip ${st.product_group_id ? '' : 'on'}" data-v="">Ungrouped</button></div>
				<label class="dlg-label">Low alert at</label>
				<div class="stepper small"><div class="what"><div class="big" data-out="min">${nf.format(st.min)}</div><div class="muted">${esc(B.quName(p.qu_id_stock, 2))}</div></div>
					<button type="button" class="round" data-step="-1">${icon('minus')}</button><button type="button" class="round" data-step="1">${icon('plus')}</button></div>
				<label class="dlg-label">Due dates</label>
				<div class="seg" data-pick="due_type"><button type="button" class="${st.due_type === 1 ? 'on' : ''}" data-v="1">Best before</button><button type="button" class="${st.due_type === 2 ? 'on' : ''}" data-v="2">Expires</button></div>
				<label class="switch"><input type="checkbox" data-f="never" ${st.days === -1 ? 'checked' : ''}><span>Never due</span></label>
				<div class="field-grid">
					${st.days === -1 ? '' : dayField('days', 'Due after (days)')}
					${dayField('open', 'After opening')}${dayField('freeze', 'After freezing')}${dayField('thaw', 'After thawing')}
				</div>
				<label class="switch"><input type="checkbox" data-f="noFreeze" ${st.noFreeze ? 'checked' : ''}><span>Don’t freeze</span></label>
				<div class="field"><label>Notes</label><textarea data-f="notes" rows="3">${esc(st.notes)}</textarea></div>
				<div class="dlg-btns"><button type="button" class="btn" data-act="close-sheet">Cancel</button><button type="button" class="btn primary" data-act="edit-save" data-id="${p.id}">Save changes</button></div>
			</form>`);
		sheet.dataset.product = id;
		sheet._edit = st;
		sheet.addEventListener('click', (e) =>
		{
			const chip = e.target.closest('[data-pick] [data-v]');
			if (chip)
			{
				const k = chip.parentNode.dataset.pick;
				st[k] = k === 'due_type' ? parseInt(chip.dataset.v, 10) : chip.dataset.v;
				chip.parentNode.querySelectorAll('[data-v]').forEach((c) => c.classList.toggle('on', c === chip));
			}
			const step = e.target.closest('[data-step]');
			if (step)
			{
				st.min = Math.max(0, st.min + parseInt(step.dataset.step, 10));
				sheet.querySelector('[data-out="min"]').textContent = nf.format(st.min);
			}
		});
		sheet.addEventListener('input', (e) =>
		{
			const f = e.target.dataset.f;
			if (!f) return;
			if (f === 'never')
			{
				st.days = e.target.checked ? -1 : 0;
				const grid = sheet.querySelector('.field-grid');
				const first = grid.querySelector('[data-f="days"]');
				if (e.target.checked && first) first.closest('.field').remove();
				if (!e.target.checked && !first) grid.insertAdjacentHTML('afterbegin', dayField('days', 'Due after (days)'));
			}
			else if (f === 'noFreeze') st.noFreeze = e.target.checked;
			else if (['days', 'open', 'freeze', 'thaw'].includes(f)) st[f] = parseInt(e.target.value, 10) || 0;
			else st[f] = e.target.value;
		});
	}

	async function saveEdit(id)
	{
		const sheet = $('.sheet.open');
		const st = sheet && sheet._edit;
		const p = S.data.productsById.get(String(id));
		if (!st || !p) return;
		if (!st.name.trim()) return toast('Give it a name.', { error: true });
		const body = {
			name: st.name.trim(), description: textToHtml(st.notes), location_id: parseInt(st.location_id, 10), min_stock_amount: st.min,
			product_group_id: st.product_group_id ? parseInt(st.product_group_id, 10) : null,
			default_best_before_days: st.days, default_best_before_days_after_open: st.open, default_best_before_days_after_freezing: st.freeze,
			default_best_before_days_after_thawing: st.thaw, due_type: st.due_type, should_not_be_frozen: st.noFreeze ? 1 : 0
		};
		// Untouched notes keep Grocy's own formatting
		if (st.notes.trim() === htmlToText(p.description)) delete body.description;
		try
		{
			try { await put(`/objects/products/${id}`, body); }
			catch (e)
			{
				if (e.status !== 400 || body.product_group_id !== null) throw e;
				await put(`/objects/products/${id}`, Object.assign(body, { product_group_id: '' }));
			}
			closeSheet();
			toast(`Saved ${body.name}`);
			await loadStock();
			renderView();
		}
		catch (e)
		{
			toast("Couldn't save: " + e.message, { error: true });
		}
	}

	async function deleteProduct(id)
	{
		const p = S.data.productsById.get(String(id));
		if (!await confirmDialog({ icon: 'trash', danger: true, title: `Delete ${p.name}?`, ok: 'Delete', body: "This removes the product and all its stock from Grocy. It can't be undone." })) return;
		try
		{
			await del(`/objects/products/${id}`);
			closeSheet();
			toast(`Deleted ${p.name}`);
			await loadStock();
			renderView();
		}
		catch (e)
		{
			toast(e.message, { error: true });
		}
	}

	async function editPhoto(id, capture)
	{
		const p = S.data.productsById.get(String(id));
		const file = await choosePhoto(capture);
		if (!file) return;
		toast(`Adding the photo to ${p.name}`);
		try
		{
			await setProductPicture(id, file);
			await loadStock();
			renderView();
			const sheet = $('.sheet.open');
			if (sheet && sheet._edit) sheet.querySelector('.edit-head .thumb').outerHTML = thumb(S.data.productsById.get(String(id)), 160, 'lg');
		}
		catch (e)
		{
			toast("Couldn't add the photo: " + e.message, { error: true });
		}
	}

	// ---------------------------------------------------------------- events

	// Opens the product with this barcode or Grocycode
	async function findByBarcode(code)
	{
		code = String(code).trim();
		if (!code) return;
		try
		{
			const r = (await B.productByBarcode(code)).info;
			openProduct(r.product.id);
		}
		catch (e)
		{
			toast(e.status === 400 || /not.*found|no product/i.test(e.message) ? `Nothing in Grocy has barcode ${code}.` : e.message, { error: true });
		}
	}

	B.views.stock = renderStock;

	Object.assign(actions, {
		loc: (el) => { S.ui.loc = S.ui.loc === el.dataset.id && el.dataset.id !== 'all' ? 'all' : el.dataset.id; renderStockDynamic(); },
		group: (el) => { S.ui.group = S.ui.group === el.dataset.id && el.dataset.id !== 'all' ? 'all' : el.dataset.id; renderStockDynamic(); },
		'toggle-all': () => { S.ui.showAll = !S.ui.showAll; renderStockDynamic(); },
		'only-low': () => { S.ui.onlyLow = !S.ui.onlyLow; renderStockDynamic(); },
		'only-due': () => { S.ui.onlyDue = !S.ui.onlyDue; renderStockDynamic(); },
		'stock-sort': async () =>
		{
			const v = await pickDialog({ title: 'Sort order', items: SORTS.map((x) => ({ value: x.id, label: x.label, right: x.id === prefs.sort ? '✓' : '' })) });
			if (v) { setPref('sort', v); renderStockDynamic(); }
		},
		'stock-clear': () => { Object.assign(S.ui, { q: '', loc: 'all', group: 'all', onlyLow: false, onlyDue: false, showAll: true }); renderView(); },
		'clear-q': () => { S.ui.q = ''; renderView(); $('#stock-q').focus(); },
		'cam-search': () => B.openCameraSheet((code) => { S.ui.q = ''; return findByBarcode(code); }),
		'sugg-loc': (el) => { Object.assign(S.ui, { loc: el.dataset.id, q: '' }); renderView(); },
		'sugg-group': (el) => { Object.assign(S.ui, { group: el.dataset.id, q: '' }); renderView(); },
		'sugg-product': (el) => { S.ui.suggPicked = S.ui.q; renderSuggestions(); openProduct(el.dataset.id); },
		product: (el) => openProduct(el.dataset.id),
		photo: (el) => viewPhoto(el.dataset.path),
		'p-add': (el) => stockAction('p-add', el.dataset.id, el.dataset.loc),
		'p-consume': (el) => stockAction('p-consume', el.dataset.id, el.dataset.loc),
		'p-spoil': (el) => stockAction('p-spoil', el.dataset.id),
		'p-open': (el) => openOne(el.dataset.id),
		'p-print': (el) => printLabel(el.dataset.id),
		'p-code': (el) => showCode(el.dataset.id),
		'p-edit': (el) => openEdit(el.dataset.id),
		batch: (el) => editBatch(parseInt(el.dataset.i, 10)),
		'edit-save': (el) => saveEdit(el.dataset.id),
		'edit-delete': (el) => deleteProduct(el.dataset.id),
		'edit-photo': (el) => editPhoto(el.dataset.id, !!el.dataset.capture),
		'close-sheet': () => closeSheet()
	});

	const onStockSearch = debounce(() => renderStockDynamic(), 120);
	document.addEventListener('input', (e) =>
	{
		if (e.target.id !== 'stock-q') return;
		const hadQ = !!S.ui.q;
		S.ui.q = e.target.value;
		S.ui.suggPicked = null;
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
		renderSuggestions();
	});
	document.addEventListener('focusin', (e) => { if (e.target.id === 'stock-q') renderSuggestions(); });
	document.addEventListener('focusout', (e) => { if (e.target.id === 'stock-q') setTimeout(renderSuggestions, 150); });
	// Picking a suggestion mustn't blur the field first
	document.addEventListener('mousedown', (e) => { if (e.target.closest('#stock-sugg')) e.preventDefault(); });

	document.addEventListener('keydown', (e) =>
	{
		// A barcode or Grocycode in the stock search opens that product
		if (e.target.id === 'stock-q' && e.key === 'Enter')
		{
			const v = e.target.value.trim();
			if (/^(\d{6,}|grcy:\S+)$/i.test(v)) findByBarcode(v);
			else
			{
				const first = $('#stock-sugg:not([hidden]) .sugg');
				if (first) first.click();
			}
		}
		if (e.target.id === 'stock-q' && e.key === 'Escape') { e.target.blur(); }
		// Enter or space on a product card opens it
		if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('product-card'))
		{
			e.preventDefault();
			openProduct(e.target.dataset.id);
		}
		// "/" jumps to search, like most modern web apps
		if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && S.route === 'stock')
		{
			e.preventDefault();
			$('#stock-q').focus();
		}
	});

	Object.assign(B, { renderStock, renderStockDynamic, openProduct, reopenProductIfOpen, stockAction, undoTransaction, showCode, findByBarcode,
		rankProducts, mark, htmlToText, textToHtml, openEdit, batchesOf, scoped, sortRows, rowLocs, labelChoices, tryLadder, dueFor, isFreezer, locIcon });
})(window.Basil);
