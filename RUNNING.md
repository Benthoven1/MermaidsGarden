# Running Mermaid's Garden locally

The app is a static website: there is no backend, database or API key to set up. You only need Node.js.

## Prerequisites

- **Node.js 20.19+ or 22.12+** (check with `node -v`)
- **Git**

## 1. Get the code

```bash
git clone -b claude/vibrant-shannon-amra1s https://github.com/Benthoven1/MermaidsGarden.git
```

```bash
cd MermaidsGarden
```

```bash
npm install
```

## 2. Run it in a web browser

```bash
npm run dev
```

Open **http://localhost:5173**. Code changes reload the page automatically.

To try the production build (the version that works offline and can be installed as an app):

```bash
npm run build
```

```bash
npm run preview
```

Then open **http://localhost:4173**.

## 3. Run it on your phone

### Option A: same Wi-Fi network (quickest)

Start the dev server so other devices can reach it:

```bash
npm run dev -- --host
```

The terminal prints a **Network** address, for example `http://192.168.1.20:5173`. Open that address in your phone's browser. If it doesn't load, allow Node through your computer's firewall.

On a plain `http://` network address, phone browsers turn off some features:

| Works | Doesn't work |
|---|---|
| Map, layers, filters, soil, zones | "Use my location", including for photo ID ranking (tap the map, or use a photo with location data) |
| Photo ID (camera or photo library) | Offline mode and installing as an app |
| Design studio, plant library | Keeping the 30 MB photo model between visits (it downloads again each visit) |

### Option B: full app experience (HTTPS)

Location, offline use and "Add to Home Screen" need HTTPS. The easiest route is to put the built site on any static host, such as Netlify, Vercel or Cloudflare Pages:

```bash
npm run build
```

Upload the `dist/` folder, then open the site's `https://` address on your phone. The app expects to be served from the **root** of a domain (for example `https://my-garden.example.com/`), not from a sub-folder.

To install it on your phone:

- **iPhone (Safari):** tap Share, then **Add to Home Screen**.
- **Android (Chrome):** open the ⋮ menu, then **Install app** (or **Add to Home screen**).

## Good to know

- **The first photo ID downloads a 30 MB model** from the app's own server, so use Wi-Fi. Over HTTPS it's cached afterwards and works offline.
- **The app needs internet** for map tiles, soil lookups and plant records. It calls only free, keyless public services.
- **Run the tests** with `npm test`.
- **"Found another Vite dev process"** means a dev server is already running for this folder. Stop it (Ctrl+C in its terminal) or use the address it's already serving.
