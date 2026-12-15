# Changelog

## 0.3.0

- Camera scanning in every current browser, not just Chrome on Android: where the browser can't
  read barcodes itself, Basil uses its own reader (zxing-wasm, about 1 MB, loaded the first time
  the camera opens).
- A UPC barcode is found whether Grocy has it as 12 digits or as 13 with a leading 0.

## 0.2.1

- Updates now reach browsers straight away, even behind Cloudflare, which keeps `.js` and `.css`
  files for hours whatever Basil asks: the app's files get a new address whenever they change.

## 0.2.0

- Camera scanning: tap the box on the Scan tab to read barcodes with the camera, one after another,
  as the Android app does. The stock search has a camera button that opens the product scanned.
  Needs Home Assistant opened over https and a browser that can read barcodes (Chrome on Android).
- Links to Grocy's pages are gone by default: Home Assistant has no address for a page inside
  another add-on's panel, so they opened the dashboard. Set the new optional **Link to Grocy** to
  Grocy's own address (such as `http://homeassistant.local:9192`) to have them, in a new tab.

## 0.1.2

- Sidebar icon is now a sprout, a little closer to Basil's sprig than a single leaf.

## 0.1.1

- Fixed the add-on not starting on Home Assistant ("can't create /etc/nginx/conf.d/basil.conf"): the image now always builds on nginx, and Basil writes its own nginx config.

## 0.1.0

- First version: Scan, Stock, Plan and Shop, served through Home Assistant ingress.
