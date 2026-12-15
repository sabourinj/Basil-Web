/* In-memory stand-in for Grocy's REST API, used by demo.html to preview Basil Web
 * without a server. Only covers the endpoints app.js calls. */
(function ()
{
	'use strict';

	const day = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
	const NEVER = '2999-12-31';
	const clone = (x) => JSON.parse(JSON.stringify(x));

	const locations = [
		{ id: 1, name: 'Fridge', is_freezer: 0, active: 1 },
		{ id: 2, name: 'Freezer', is_freezer: 1, active: 1 },
		{ id: 3, name: 'Pantry', is_freezer: 0, active: 1 },
		{ id: 4, name: 'Basement', is_freezer: 0, active: 1 }
	];
	const product_groups = [
		{ id: 1, name: 'Dairy & Refrigerated', active: 1 },
		{ id: 2, name: 'Frozen Foods', active: 1 },
		{ id: 3, name: 'Snacks & Sweets', active: 1 },
		{ id: 4, name: 'Bread & Bakery', active: 1 },
		{ id: 5, name: 'Produce', active: 1 },
		{ id: 6, name: 'Pantry Staples', active: 1 },
		{ id: 7, name: 'Household & Cleaning', active: 1 }
	];
	const quantity_units = [
		{ id: 1, name: 'Piece', name_plural: 'Pieces' },
		{ id: 2, name: 'Pack', name_plural: 'Packs' },
		{ id: 3, name: 'Bottle', name_plural: 'Bottles' },
		{ id: 4, name: 'Can', name_plural: 'Cans' },
		{ id: 5, name: 'Loaf', name_plural: 'Loaves' },
		{ id: 6, name: 'Item', name_plural: 'Items' }
	];

	// [id, name, emoji, group, location, qu, min stock, default due days, due_type, barcode]
	const P = [
		[1, 'Kraft Parmesan Cheese', '🧀', 1, 1, 3, 1, 90, 1, '0021000615261'],
		[2, 'Butter with Canola Oil', '🧈', 1, 1, 2, 1, 60, 1, '0034500151191'],
		[3, 'Whole Milk', '🥛', 1, 1, 3, 1, 10, 2, '0070852993201'],
		[4, 'Greek Yogurt, Plain', '🥣', 1, 1, 1, 2, 21, 2, '0894700010045'],
		[5, 'Large Brown Eggs', '🥚', 1, 1, 6, 6, 28, 1, '0072745000126'],
		[6, 'Dinosaur Chicken Nuggets', '🍗', 2, 2, 2, 1, 180, 1, '0042222110100'],
		[7, 'Meatballs in Sauce', '🍝', 2, 2, 2, 1, 120, 1, '0041303016787'],
		[8, 'Frozen Peas', '🫛', 2, 2, 2, 0, 240, 1, '0078414404044'],
		[9, 'Fruit Flavored Variety Pack', '🍬', 3, 3, 2, 0, 237, 1, '0016000487697'],
		[10, 'Tortilla Chips', '🌽', 3, 3, 2, 1, 60, 1, '0030000568439'],
		[11, 'Dark Chocolate Bar', '🍫', 3, 3, 1, 0, 300, 1, '0034000002467'],
		[12, 'Farmhouse White Bread', '🍞', 4, 3, 5, 1, 7, 1, '0014100079497'],
		[13, 'Bagels, Everything', '🥯', 4, 3, 2, 0, 6, 1, '0072250013123'],
		[14, 'Bananas', '🍌', 5, 3, 6, 3, 5, 1, '4011'],
		[15, 'Baby Spinach', '🥬', 5, 1, 2, 1, 5, 2, '0033383654018'],
		[16, 'Roma Tomatoes', '🍅', 5, 1, 6, 4, 7, 1, '4087'],
		[17, 'Avocados', '🥑', 5, 1, 6, 2, 4, 1, '4046'],
		[18, 'Jasmine Rice', '🍚', 6, 3, 2, 1, 720, 1, '0074683000221'],
		[19, 'Spaghetti', '🍝', 6, 3, 2, 1, 540, 1, '0076808280739'],
		[20, 'Crushed Tomatoes', '🥫', 6, 3, 4, 2, 600, 1, '0024000163022'],
		[21, 'Olive Oil', '🫒', 6, 3, 3, 1, 365, 1, '0041331024471'],
		[22, 'Chicken Breast', '🍗', 1, 1, 2, 1, 3, 2, '0026825000000'],
		[23, 'AA Batteries', '🔋', 7, 4, 2, 1, 0, 1, '0041333424019'],
		[24, 'Paper Towels', '🧻', 7, 4, 2, 2, 0, 1, '0037000889871'],
		[25, 'Dish Soap', '🧴', 7, 4, 3, 1, 0, 1, '0037000974195'],
		[26, 'Cheddar Cheese, Sharp', '🧀', 1, 1, 2, 1, 45, 1, '0021000604739'],
		[27, 'Lasagna, 4 Cheese', '🍲', 2, 1, 2, 0, 9, 2, '0013800139491']
	];
	const products = P.map(([id, name, emoji, g, l, q, min, due, dueType]) => ({
		id, name, _emoji: emoji, product_group_id: g, location_id: l, qu_id_stock: q, qu_id_purchase: q,
		min_stock_amount: min, default_best_before_days: due, due_type: dueType, active: 1, picture_file_name: null, description: ''
	}));
	const barcodes = new Map(P.map((p) => [p[9], p[0]]));

	// Stock entries: [product, amount, due in days (null = never), location, opened]
	let nextEntry = 1;
	let entries = [
		[1, 1, 85, 1, 1], [2, 1, 40, 1, 0], [3, 1, 2, 1, 1], [4, 1, 9, 1, 0], [4, 2, 16, 1, 0], [5, 4, 19, 1, 0],
		[6, 1, 0, 2, 0], [7, 2, 70, 2, 0], [8, 1, 150, 2, 1],
		[9, 1, 237, 3, 0], [11, 3, 210, 3, 0], [12, 2, 3, 3, 0], [13, 1, -1, 3, 1],
		[14, 2, 1, 3, 0], [15, 1, -2, 1, 1], [16, 3, 4, 1, 0], [17, 1, 2, 1, 0],
		[18, 2, 400, 3, 1], [19, 3, 380, 3, 0], [20, 1, 500, 3, 0], [21, 1, 200, 3, 1],
		[22, 2, 1, 1, 0], [23, 1, null, 4, 0], [24, 4, null, 4, 0], [25, 1, null, 4, 1],
		[26, 1, 25, 1, 0], [27, 1, 9, 1, 0]
	].map(([product_id, amount, dueIn, location_id, open]) => ({
		id: nextEntry++, stock_id: 'demo' + nextEntry, product_id, amount, location_id, open,
		best_before_date: dueIn === null ? NEVER : day(dueIn), purchased_date: day(-10), price: null
	}));

	const shopping_lists = [{ id: 1, name: 'Shopping list' }, { id: 2, name: 'Costco run' }];
	let nextShop = 1;
	let shopping_list = [
		[1, 2, 1, 0, null], [1, 10, 1, 0, null], [1, 7, 1, 0, null], [1, 3, 2, 0, null], [1, 14, 6, 1, null],
		[1, null, 1, 0, 'Birthday candles'], [2, 24, 2, 0, null], [2, 21, 1, 0, 'The big tin']
	].map(([shopping_list_id, product_id, amount, done, note]) => ({ id: nextShop++, shopping_list_id, product_id, amount, done, note, qu_id: product_id ? products[product_id - 1].qu_id_purchase : null }));

	const recipes = [
		{ id: 1, name: 'Taco Night', type: 'normal', _emoji: '🌮' },
		{ id: 2, name: 'Chicken Florentine', type: 'normal', _emoji: '🍗' },
		{ id: 3, name: 'Crispy Chicken & Pico Rice Bowl', type: 'normal', _emoji: '🍚' },
		{ id: 4, name: 'Spaghetti & Meatballs', type: 'normal', _emoji: '🍝' },
		{ id: 5, name: 'Spinach Omelette', type: 'normal', _emoji: '🍳' },
		{ id: 6, name: 'Avocado Toast', type: 'normal', _emoji: '🥑' }
	];
	const meal_plan_sections = [
		{ id: -1, name: '', sort_number: -1, time_info: '' },
		{ id: 1, name: 'Breakfast', sort_number: 1, time_info: '07:30' },
		{ id: 2, name: 'Dinner', sort_number: 3, time_info: '18:00' }
	];
	let nextMeal = 1;
	let meal_plan = [
		[-2, 'recipe', 1, 2, 4, 1], [-1, 'recipe', 2, 2, 2, 1], [0, 'recipe', 5, 1, 2, 0], [1, 'recipe', 3, 2, 4, 0],
		[2, 'note', null, 2, 0, 0, 'Leftovers'], [3, 'recipe', 4, 2, 4, 0], [5, 'product', null, 1, 0, 0, null, 13]
	].map(([offset, type, recipe_id, section_id, recipe_servings, done, note, product_id]) => ({
		id: nextMeal++, day: day(offset), type, recipe_id, section_id, recipe_servings, done, note: note || null,
		product_id: product_id || null, product_amount: product_id ? 1 : 0, product_qu_id: null
	}));
	const fulfillment = [
		{ recipe_id: 4, need_fulfilled: 1, due_score: 0 },
		{ recipe_id: 5, need_fulfilled: 1, due_score: 12 },
		{ recipe_id: 6, need_fulfilled: 1, due_score: 8 },
		{ recipe_id: 1, need_fulfilled: 0, due_score: 0 }
	];
	for (const r of recipes) r._emoji && (r.picture_file_name = null);

	// ------------------------------------------------------------ derived views

	const product = (id) => products.find((p) => p.id == id);

	function currentStock()
	{
		const byProduct = new Map();
		for (const e of entries)
		{
			if (e.amount <= 0) continue;
			const row = byProduct.get(e.product_id) || { product_id: e.product_id, amount: 0, amount_opened: 0, best_before_date: NEVER, is_aggregated_amount: 0 };
			row.amount += e.amount;
			if (e.open) row.amount_opened += e.amount;
			if (e.best_before_date < row.best_before_date) row.best_before_date = e.best_before_date;
			byProduct.set(e.product_id, row);
		}
		return [...byProduct.values()].map((r) => Object.assign(r, { amount_aggregated: r.amount, amount_opened_aggregated: r.amount_opened, product: product(r.product_id) }));
	}

	function stockLocations()
	{
		const m = new Map();
		for (const e of entries)
		{
			if (e.amount <= 0) continue;
			const k = e.product_id + ':' + e.location_id;
			const row = m.get(k) || { id: 1, product_id: e.product_id, location_id: e.location_id, location_name: locations.find((l) => l.id == e.location_id).name, amount: 0 };
			row.amount += e.amount;
			m.set(k, row);
		}
		return [...m.values()];
	}

	function missing()
	{
		const stock = currentStock();
		return products.filter((p) => p.min_stock_amount > 0).map((p) =>
		{
			const s = stock.find((x) => x.product_id == p.id);
			const have = s ? s.amount : 0;
			return { id: p.id, name: p.name, amount_missing: p.min_stock_amount - have, is_partly_in_stock: have > 0 ? 1 : 0 };
		}).filter((m) => m.amount_missing > 0);
	}

	function details(id)
	{
		const p = product(id);
		if (!p) throw new Error('Product does not exist or is inactive');
		const s = currentStock().find((x) => x.product_id == id);
		return {
			product: p,
			stock_amount: s ? s.amount : 0,
			stock_amount_opened: s ? s.amount_opened : 0,
			next_due_date: s ? s.best_before_date : null,
			location: locations.find((l) => l.id == p.location_id),
			last_price: [1, 2, 3, 12, 18, 21].includes(p.id) ? 2.49 + p.id / 10 : null
		};
	}

	// ------------------------------------------------------------ stock bookings

	const transactions = new Map();
	let nextTx = 1;

	function book(id, kind, body)
	{
		const p = product(id);
		if (!p) throw new Error('Product does not exist or is inactive');
		const amount = parseFloat(body.amount) || 1;
		const tid = 'tx' + nextTx++;
		transactions.set(tid, clone(entries));
		const mine = entries.filter((e) => e.product_id == id && e.amount > 0).sort((a, b) => b.open - a.open || a.best_before_date.localeCompare(b.best_before_date));

		if (kind === 'add')
		{
			entries.push({ id: nextEntry++, stock_id: 'demo' + nextEntry, product_id: p.id, amount, location_id: p.location_id, open: 0, best_before_date: body.best_before_date || NEVER, purchased_date: day(0) });
		}
		else if (kind === 'consume')
		{
			let left = amount;
			if (mine.reduce((a, e) => a + e.amount, 0) < amount) throw new Error(`Amount to be consumed cannot be > current stock amount`);
			for (const e of mine)
			{
				const take = Math.min(left, e.amount);
				e.amount -= take;
				left -= take;
				if (!left) break;
			}
			entries = entries.filter((e) => e.amount > 0);
		}
		else if (kind === 'open')
		{
			const e = mine.find((x) => !x.open);
			if (!e) throw new Error('No unopened stock to open');
			if (e.amount > 1)
			{
				e.amount -= 1;
				entries.push(Object.assign({}, e, { id: nextEntry++, amount: 1, open: 1 }));
			}
			else e.open = 1;
		}
		return [{ id: nextTx, transaction_id: tid, product_id: p.id, amount }];
	}

	// ------------------------------------------------------------ router

	function filterQuery(rows, qs)
	{
		const params = new URLSearchParams(qs || '');
		for (const q of params.getAll('query[]'))
		{
			const m = q.match(/^(\w+)(>=|<=|!=|=|<|>)(.*)$/);
			if (!m) continue;
			const [, f, op, v] = m;
			rows = rows.filter((r) =>
			{
				const a = String(r[f] == null ? '' : r[f]);
				return { '=': a == v, '!=': a != v, '>=': a >= v, '<=': a <= v, '<': a < v, '>': a > v }[op];
			});
		}
		return rows;
	}

	const tables = { locations, product_groups, quantity_units, shopping_lists, recipes, meal_plan_sections };

	function route(method, url, body)
	{
		const [path, qs] = url.split('?');
		let m;

		if (method === 'GET')
		{
			if (path === '/stock') return currentStock();
			if (path === '/stock/volatile') return { missing_products: missing(), due_products: [], overdue_products: [], expired_products: [] };
			if (path === '/recipes/fulfillment') return fulfillment;
			if ((m = path.match(/^\/stock\/products\/by-barcode\/(.+)$/)))
			{
				const code = decodeURIComponent(m[1]);
				const grcy = code.match(/^grcy:p:(\d+)/);
				const id = grcy ? parseInt(grcy[1], 10) : barcodes.get(code);
				if (!id) throw new Error(`No product with barcode ${code} found`);
				return details(id);
			}
			if ((m = path.match(/^\/stock\/products\/(\d+)\/entries$/))) return entries.filter((e) => e.product_id == m[1] && e.amount > 0);
			if ((m = path.match(/^\/stock\/products\/(\d+)$/))) return details(m[1]);
			if (path === '/objects/products') return filterQuery(products, qs);
			if (path === '/objects/stock_current_locations') return stockLocations();
			if (path === '/objects/shopping_list') return filterQuery(shopping_list, qs);
			if (path === '/objects/meal_plan') return filterQuery(meal_plan, qs);
			if ((m = path.match(/^\/objects\/(\w+)$/)) && tables[m[1]]) return filterQuery(tables[m[1]], qs);
		}

		if (method === 'POST')
		{
			if ((m = path.match(/^\/stock\/products\/by-barcode\/(.+)\/(add|consume|open)$/)))
			{
				const code = decodeURIComponent(m[1]);
				const grcy = code.match(/^grcy:p:(\d+)/);
				const id = grcy ? parseInt(grcy[1], 10) : barcodes.get(code);
				if (!id) throw new Error(`No product with barcode ${code} found`);
				return book(id, m[2], body);
			}
			if ((m = path.match(/^\/stock\/products\/(\d+)\/(add|consume|open)$/))) return book(m[1], m[2], body);
			if ((m = path.match(/^\/stock\/transactions\/(.+)\/undo$/)))
			{
				if (!transactions.has(m[1])) throw new Error('Transaction not found');
				entries = transactions.get(m[1]);
				transactions.delete(m[1]);
				return null;
			}
			if (path === '/stock/shoppinglist/add-product')
			{
				const existing = shopping_list.find((i) => i.product_id == body.product_id && i.shopping_list_id == body.list_id && !i.done);
				if (existing) existing.amount += body.product_amount || 1;
				else shopping_list.push({ id: nextShop++, shopping_list_id: body.list_id, product_id: body.product_id, amount: body.product_amount || 1, done: 0, note: null, qu_id: product(body.product_id).qu_id_purchase });
				return null;
			}
			if (path === '/stock/shoppinglist/add-missing-products')
			{
				for (const mp of missing())
				{
					if (!shopping_list.some((i) => i.product_id == mp.id && i.shopping_list_id == body.list_id))
					{
						shopping_list.push({ id: nextShop++, shopping_list_id: body.list_id, product_id: mp.id, amount: mp.amount_missing, done: 0, note: null, qu_id: product(mp.id).qu_id_purchase });
					}
				}
				return null;
			}
			if (path === '/stock/shoppinglist/clear')
			{
				shopping_list = shopping_list.filter((i) => !(i.shopping_list_id == body.list_id && (!body.done_only || i.done == 1)));
				return null;
			}
			if (path === '/objects/shopping_list')
			{
				const row = Object.assign({ done: 0, product_id: null, qu_id: null }, body, { id: nextShop++ });
				shopping_list.push(row);
				return { created_object_id: row.id };
			}
		}

		if (method === 'PUT' && (m = path.match(/^\/objects\/(shopping_list|meal_plan)\/(\d+)$/)))
		{
			const rows = m[1] === 'shopping_list' ? shopping_list : meal_plan;
			Object.assign(rows.find((r) => r.id == m[2]), body);
			return null;
		}

		if (method === 'DELETE' && (m = path.match(/^\/objects\/shopping_list\/(\d+)$/)))
		{
			shopping_list = shopping_list.filter((r) => r.id != m[1]);
			return null;
		}

		throw new Error(`Demo API: ${method} ${path} is not mocked`);
	}

	window.BasilMockApi = function (method, url, body)
	{
		return new Promise((resolve, reject) =>
		{
			setTimeout(() =>
			{
				try { resolve(clone(route(method, url, body))); }
				catch (e) { reject(e); }
			}, 120);
		});
	};
	window.BasilMockApi.barcodes = [...barcodes.keys()];
})();
