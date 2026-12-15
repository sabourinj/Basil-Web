# Basil

Basil is a friendlier front end for Grocy. It adds a **Basil** entry to Home Assistant's
sidebar, uses Home Assistant's login, and talks to your existing Grocy add-on. Nothing in Grocy
changes, and anything Basil doesn't cover yet links to Grocy.

## How it works

Basil runs a small web server. Home Assistant shows it in the sidebar (ingress), so only people
signed in to Home Assistant can open it. When Basil needs data, its server asks Grocy over Home
Assistant's internal network and adds a Grocy API key on the way. The key stays in the add-on's
configuration and never reaches the browser.

Everyone using Basil acts as the Grocy user who owns that API key. That's the same as the Grocy
add-on's `grocy_ingress_user` option.

## Setup

Home Assistant calls add-ons *Apps* in newer versions; the steps are the same.

### 1. Give the Grocy add-on a port

The Grocy add-on only starts the web server Basil talks to when it has a port. Open
**Settings › Add-ons › Grocy › Configuration**, set a port under **Network** (for example
`9192`), save, and restart Grocy.

If Grocy's `ssl` option is on, note that: Basil then needs `https://` in step 4.

### 2. Create a Basil user in Grocy (recommended)

Open Grocy, then the wrench menu › **Manage users** › **Add**. Name it *Basil* and give it
permissions for stock, the shopping list and the meal plan. Grocy's journals then show "Basil"
for what's done here, and Basil uses this user's Grocy settings (such as *due soon days*).

### 3. Create an API key for that user

API keys belong to whoever creates them. Log out of Grocy, log back in as *Basil*, then open
the wrench menu › **Manage API keys** › **Add**, and copy the key.

### 4. Configure and start Basil

In **Settings › Add-ons › Basil › Configuration**:

| Option | Set it to |
|---|---|
| Grocy URL | `http://a0d7b954-grocy` (`https://a0d7b954-grocy:80` if Grocy's `ssl` is on) |
| Grocy API key | The key from step 3 |
| Link to Grocy | Optional, under *Show unused optional configuration options*: see below |

Save, start the add-on, and turn on **Show in sidebar**. Open **Basil** from the sidebar.

`a0d7b954-grocy` is the Grocy community add-on's name on Home Assistant's internal network. If
you installed Grocy from a different repository, its name is shown on the add-on's page as
*Hostname*.

### Links to Grocy (optional)

Home Assistant has no address for a page inside another add-on's panel, so by default Basil
shows no links to Grocy's own pages (recipes, chores, master data and so on): open those from
Grocy in the sidebar. To have the links anyway, set **Link to Grocy** to Grocy's own address,
for example `http://homeassistant.local:9192` (the port from step 1). They open in a new tab,
where Grocy asks you to sign in, and only work where that address does, usually at home.

## Camera scanning

The Scan tab and the stock search can read barcodes with the camera, in any current browser on a
phone or computer. It needs Home Assistant opened over **https** (for example through Home
Assistant Cloud or your own certificate): browsers only allow the camera on secure pages, so over
plain `http://homeassistant.local:8123` the camera option doesn't appear. A USB or Bluetooth
scanner, or typing the code, works everywhere.

Chrome on Android reads barcodes itself. Other browsers use a reader that comes with Basil
([zxing-wasm](https://github.com/Sec-ant/zxing-wasm)), about 1 MB, downloaded from Basil the first
time the camera opens.

## Troubleshooting

* **"Basil can't reach Grocy"**: check the Grocy URL, and that the Grocy add-on is running and
  has a port set (step 1). The add-on's **Log** tab shows the address it's using.
* **"Grocy refused the API key"**: create a new key (step 3) and paste it again.
* **Pictures or data look out of date**: use the refresh button in Basil's header.
