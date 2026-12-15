# Basil Web 🌿
### *A friendlier web front end for [Grocy](https://grocy.info/): scan, check stock, plan meals and shop.*

Basil Web is the browser sibling of [Basil for Android](https://github.com/sabourinj/Basil). It keeps Grocy as the
back end and replaces the everyday screens with Basil's card-first, touch-friendly design. Anything it doesn't
cover yet links straight into Grocy.

It is plain HTML, CSS and JavaScript with no build step, and it only talks to Grocy's REST API. It works with an
unmodified Grocy server, and installs as a Home Assistant add-on next to the Grocy add-on.

> **Status:** prototype.

## ✨ What's in it

* **Scan:** purchase, consume or open by barcode or Grocycode, with Undo. Read codes with the camera (in any current
  browser, over https), or with a USB or Bluetooth scanner in keyboard mode, with no setup.
  The stock search can scan too, to open a product.
* **Stock:** search, location tiles, filters (in stock / all, due soon, low stock, product group), and cards with
  *Opened*, *Low stock* and *Overdue* / *Expired* tags plus a due-date bar. Tap a product for its quick sheet:
  **Open**, **Shop**, **Code**, **Spoiled**, − / + and **Edit product**.
* **Plan:** the week's meal plan with Grocy's sections and **Done** marks. **What can I make?** lists recipes
  Grocy says you can cook from stock, using what's due soonest first.
* **Shop:** the shopping list grouped by product group: tick off, remove (with undo), **Add item**,
  **Add low stock**, **Clear done**, plus **Low stock** and **Expiring soon** sections.
* **More:** links to everything else in Grocy (recipes, chores, tasks, batteries, settings).
* Dark plum and light themes. A bottom tab bar on phones, a sidebar on wider screens.

## 🛠 Installing

### Home Assistant add-on (recommended)

Basil gets its own entry in Home Assistant's sidebar and uses Home Assistant's login. It talks to the Grocy
community add-on over Home Assistant's internal network, so you keep the unmodified Grocy add-on and its updates.

1. Open **Settings › Add-ons › Add-on store**, then **⋮ › Repositories**, and add
   `https://github.com/sabourinj/basil-web`.
2. Install **Basil**. Home Assistant builds it on your device (a minute or two on a Raspberry Pi).
3. Follow the add-on's **Documentation** tab ([basil/DOCS.md](basil/DOCS.md)): give Grocy a port, create a Grocy
   user and API key for Basil, and paste the key into Basil's configuration.

Newer Home Assistant versions call add-ons *Apps*; the steps are the same.

### Docker container

The same image runs anywhere Docker does:

```sh
docker build -t basil-web basil/
docker run -d --name basil -p 8080:80 -e GROCY_URL=http://grocy-host:9192 basil-web
```

Open `http://<docker-host>:8080` and enter a Grocy API key. With `GROCY_URL` set, the container passes `/api`
through to Grocy, so the browser only talks to one address. Each browser still uses its own API key: a plain
container has no login in front of it, so it never holds a key itself.

| Variable | Default | |
|---|---|---|
| `GROCY_URL` | *(none)* | Grocy's address as the container sees it. Without it, browsers ask for a Grocy URL and call Grocy directly. |
| `GROCY_PUBLIC_URL` | `GROCY_URL` | Where "Open Grocy" links go, as browsers see it |
| `PORT` | `80` | Port inside the container |

### Plain files

`basil/www/` is a static site. Host it anywhere and open `index.html`: it asks for a Grocy URL and API key and
calls Grocy directly. Grocy sends `Access-Control-Allow-Origin: *` on its API, so this works across hosts. Serve
both over http or both over https: a page on https can't call a Grocy on plain http.

### Demo (no server)

```sh
cd basil/www
python -m http.server 8766
```

Then open <http://localhost:8766/demo.html>. `mock.js` stands in for Grocy with in-memory sample data.

### Inside a Grocy fork

`extras/grocy-fork/` has what it takes to serve Basil Web from Grocy itself at `/basil`, using Grocy's login
session instead of an API key. See its README.

## 🔑 A Grocy user and API key for Basil

However you install it, Basil needs a Grocy API key:

1. In Grocy, open the wrench menu › **Manage users** › **Add**, and create a *Basil* user with permissions for
   stock, the shopping list and the meal plan. Grocy's journals then show "Basil" for what's done here, and
   Basil uses this user's Grocy settings, such as *due soon days*.
2. API keys belong to whoever creates them, so log out and log back in as *Basil*. Then open the wrench
   menu › **Manage API keys** › **Add**.

On the connect screen you can paste the text behind the key's QR code (`http://…/api|key`), the same code Basil
for Android scans, instead of typing the URL and key.

## 🗂 Files

| Path | What it is |
|---|---|
| `repository.yaml` | Makes this repository a Home Assistant add-on repository |
| `basil/` | The add-on and Docker image: `config.yaml`, `Dockerfile`, `DOCS.md`, `rootfs/` |
| `basil/rootfs/usr/local/bin/basil-start` | Start script: picks add-on or container mode, writes nginx's site and `config.js` |
| `basil/www/` | The web app: `index.html`, `app.js`, `basil.css`, `config.js`, `assets/`, `manifest.webmanifest` |
| `basil/www/demo.html`, `mock.js` | Demo with fake data |
| `extras/grocy-fork/` | Optional: serve it from a Grocy fork |

## 📱 Compared with Basil for Android

| | Android | Web |
|---|:---:|:---:|
| Purchase / consume / open by barcode, with undo | ✅ | ✅ |
| USB and Bluetooth scanners (keyboard mode) | ✅ | ✅ |
| Camera scanning | ✅ | ✅ over https |
| PDA scanners (OS broadcast), volume-key trigger | ✅ | ❌ (Android only) |
| Due-date prompt when a product needs one | ✅ | ❌ uses the product's default |
| Result card actions: Quantity, Print, Link multipack | ✅ | ❌ |
| Transfer mode | ✅ | ❌ |
| Unknown barcodes: Open Food Facts / UPCitemdb lookup, create product, take photo | ✅ | ❌ links to Grocy |
| Produce by PLU code | ✅ | ❌ |
| Stock: search, location tiles, filters, tags, due bar | ✅ | ✅ |
| Quick card: Open, Shop, Code, − / +, Edit | ✅ | ✅ |
| Quick card: Print label | ✅ | ❌ |
| Stock audit (swipe still here / gone) | ✅ | ❌ |
| Meal plan week with Done marks | ✅ | ✅ |
| Drag meals between periods | ✅ | ❌ |
| What can I make? | ✅ Gemini ideas, pictures | ✅ Grocy recipes you can cook |
| Shopping list: groups, add, add low stock, clear done, low stock / expiring | ✅ | ✅ |
| Notifications (low stock, expiring) | ✅ | ❌ |
| Haptics | ✅ | ✅ where the browser supports it |
| Scan sounds | ✅ | ❌ |
| Gemini suggestions (price, due date, location) | ✅ | ❌ |
| Connect by QR code | ✅ scan | ✅ paste the QR text |
| Settings screen | ✅ | ❌ uses Grocy's settings |
| Dark plum theme | ✅ | ✅ plus a light theme |
| Desktop layout | | ✅ |

## 📄 License

MIT. Plus Jakarta Sans and JetBrains Mono are under the SIL Open Font License 1.1
(`basil/www/assets/fonts/PlusJakartaSans-OFL.txt`). The Basil logo and icons are from Basil for Android.
The camera's barcode reader is [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) 3.1.9 (MIT,
`basil/www/assets/zxing-3.1.9/LICENSE.txt`), built on [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (Apache 2.0).
