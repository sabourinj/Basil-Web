/* Basil Web: looking up a barcode Grocy doesn't know, and adding it as a new product, as
 * Basil for Android does. Loaded after app.js (the shared core, Basil). */
(function (B)
{
	'use strict';
	const { C, S, get, post, put } = B;

	// ---------------------------------------------------------------- ItemCategorizer

	const CATEGORIES = [
		{ name: 'Dairy & Eggs', unit: 'item', words: ['milk', 'cheese', 'yogurt', 'yoghurt', 'butter', 'cream', 'egg', 'eggs', 'kefir', 'cheddar', 'mozzarella', 'oat milk', 'almond milk', 'dairy'] },
		{ name: 'Frozen', unit: 'box', words: ['frozen', 'ice cream', 'gelato', 'sorbet', 'frozen pizza', 'waffles', 'edamame', 'popsicles'] },
		{ name: 'Fresh Produce', unit: 'item', words: ['apple', 'banana', 'tomato', 'onion', 'garlic', 'lettuce', 'spinach', 'avocado', 'berry', 'berries', 'lemon', 'lime', 'potato', 'carrot', 'broccoli', 'basil', 'cilantro', 'fruit', 'vegetable', 'produce', 'salad'] },
		{ name: 'Beverages', unit: 'bottle', words: ['coffee', 'espresso', 'tea', 'juice', 'soda', 'sparkling', 'seltzer', 'kombucha', 'water', 'cola', 'broth', 'beverage', 'drink', 'latte'] },
		{ name: 'Snacks & Bars', unit: 'pack', words: ['chip', 'chips', 'cracker', 'cookie', 'chocolate', 'almond', 'cashew', 'peanut', 'pretzel', 'granola', 'protein bar', 'popcorn', 'candy', 'snack', 'biscuit', 'trail mix'] },
		{ name: 'Condiments & Spices', unit: 'jar', words: ['ketchup', 'mustard', 'mayo', 'mayonnaise', 'hot sauce', 'soy sauce', 'vinegar', 'olive oil', 'oil', 'spice', 'pepper', 'salt', 'cinnamon', 'oregano', 'honey', 'jam', 'jelly', 'salsa', 'dressing', 'condiment', 'sauce'] },
		{ name: 'Pantry & Dry Goods', unit: 'item', words: ['pasta', 'spaghetti', 'rice', 'flour', 'sugar', 'oat', 'oats', 'cereal', 'bread', 'bagel', 'tortilla', 'bean', 'beans', 'lentil', 'chickpea', 'soup', 'noodle', 'quinoa', 'canned', 'cracker', 'baking'] }
	];
	const OTHER = { name: 'Other Groceries', unit: 'item' };

	function categorize(text)
	{
		const t = String(text || '').toLowerCase();
		const words = new Set(t.split(/[^\p{L}\p{N}]+/u));
		for (const c of CATEGORIES)
		{
			if (c.words.some((w) => (w.length <= 3 ? words.has(w) : t.includes(w)))) return c;
		}
		return OTHER;
	}

	// A Grocy group for a category: same name, else one sharing a category word, else one named in the product
	function suggestGroup(category, productName)
	{
		const groups = S.data.groups;
		const exact = groups.find((g) => g.name.toLowerCase() === category.name.toLowerCase());
		if (exact) return exact;
		const skip = new Set(['and', 'other', 'dry', 'goods', 'fresh']);
		const words = category.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3 && !skip.has(w));
		const shared = groups.find((g) => words.some((w) => g.name.toLowerCase().includes(w)));
		if (shared) return shared;
		const n = String(productName || '').toLowerCase();
		return groups.find((g) => g.name.length >= 3 && n.includes(g.name.toLowerCase())) || null;
	}

	function unitFor(name)
	{
		const qus = S.data.qus;
		const n = String(name || '').toLowerCase();
		const q = qus.find((x) => x.name.toLowerCase() === n || (x.name_plural || '').toLowerCase() === n) || qus[0];
		return q ? q.id : 1;
	}

	// Creates a Grocy product. Grocy 4 has consume and price units; older Grocy refuses them.
	async function createProduct(fields)
	{
		const loc = fields.location_id || (S.data.locations[0] || {}).id;
		if (!loc) throw new Error('Add a location in Grocy first, then try again.');
		const qu = fields.qu_id || unitFor('item');
		const body = Object.assign({ location_id: loc, qu_id_purchase: qu, qu_id_stock: qu, min_stock_amount: 0 }, fields);
		delete body.qu_id;
		Object.keys(body).forEach((k) => body[k] == null && delete body[k]);
		const modern = S.data.products.some((p) => 'qu_id_consume' in p) || !S.data.products.length;
		const withUnits = Object.assign({ qu_id_consume: qu, qu_id_price: qu }, body);
		const tries = modern ? [withUnits, body] : [body, withUnits];
		let last;
		for (const b of tries)
		{
			try
			{
				const r = await post('/objects/products', b);
				return parseInt(r.created_object_id, 10);
			}
			catch (e)
			{
				last = e;
				if (e.status !== 400) throw e;
			}
		}
		throw last;
	}

	// ---------------------------------------------------------------- external lookups

	const OFF_FIELDS = 'product_name,product_name_en,generic_name,brands,categories,quantity,image_front_small_url,image_url';

	async function fetchJson(url, ms)
	{
		const ctl = new AbortController();
		const t = setTimeout(() => ctl.abort(), ms || 8000);
		try
		{
			const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
			if (!r.ok) return null;
			return await r.json();
		}
		finally { clearTimeout(t); }
	}

	async function offLike(host, code)
	{
		const j = await fetchJson(`https://${host}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
		if (!j || j.status != 1 || !j.product) return null;
		const p = j.product;
		const name = [p.product_name, p.product_name_en, p.generic_name].map((x) => String(x || '').trim()).find(Boolean);
		if (!name) return null;
		return { name, notes: p.quantity ? `Package: ${p.quantity}` : '', categories: p.categories || '', image: p.image_front_small_url || p.image_url || '' };
	}

	// UPCitemdb doesn't allow browser calls, so the add-on and container pass them on
	async function upcItemDb(code)
	{
		const base = C.extBase ? new URL(C.extBase, location.href).href.replace(/\/$/, '') + '/upcitemdb' : 'https://api.upcitemdb.com/prod/trial';
		const j = await fetchJson(`${base}/lookup?upc=${encodeURIComponent(code)}`);
		const it = j && j.items && j.items[0];
		if (!it || !it.title) return null;
		const img = (it.images || []).find((u) => /^https?:/i.test(u)) || '';
		return { name: it.title.trim(), notes: it.size ? `Size: ${it.size}` : '', categories: [it.category, it.description].filter(Boolean).join(' '), image: img };
	}

	// Open Food Facts, then Open Products Facts, then UPCitemdb; the first that knows it wins
	async function basilLookup(code)
	{
		let networkError = false;
		for (const src of [() => offLike('world.openfoodfacts.org', code), () => offLike('world.openproductsfacts.org', code), () => upcItemDb(code)])
		{
			try
			{
				const hit = await src();
				if (hit) return { hit };
			}
			catch (e) { networkError = true; }
		}
		return { networkError };
	}

	// Adds what a source knew about this barcode to Grocy; resolves with the new product's id
	async function addFromHit(code, hit)
	{
		const name = hit.name.slice(0, 120);
		const cat = categorize([name, hit.categories, hit.notes].join(' '));
		const group = suggestGroup(cat, name);
		const id = await createProduct({ name, description: hit.notes || null, product_group_id: group ? group.id : null, qu_id: unitFor(cat.unit) });
		await post('/objects/product_barcodes', { product_id: id, barcode: code, amount: 1 });
		return { id, image: hit.image };
	}

	// Copies a picture from the web into Grocy, where the source allows it
	async function pictureFromUrl(productId, url)
	{
		const r = await fetch(url, { credentials: 'omit' });
		if (!r.ok) throw new Error('HTTP ' + r.status);
		const blob = await r.blob();
		if (blob.size > 10 * 1024 * 1024) throw new Error('too big');
		await B.setProductPicture(productId, blob);
	}

	Object.assign(B, { categorize, suggestGroup, unitFor, createProduct, basilLookup, addFromHit, pictureFromUrl });
})(window.Basil);
