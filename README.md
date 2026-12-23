# arkheon.tech

The Arkheon home page: a flight through a small galaxy where every app is a planet.
The three rings of the original page turn around the name; scrolling launches the rocket.

```bash
npm install
npm run dev       # http://localhost:5188
npm run check && npm test && npm run build
npm run deploy    # main → gh-pages → https://arkheon.tech
deploy/rollback.sh
```

- `index.html`: all the text, links and screenshots. The page works without WebGL.
- `src/path.ts`: scroll position → stop number, and where the planets sit (tested).
- `src/scene/`: rings, name with the rune glitch, galaxy, rocket, planets. `stage.ts` puts them together.
- `public/`: icons, screenshots, `CNAME`, and `app-ads.txt` (AdMob needs it; never delete it).

## Adding an app

1. A section in `index.html` (`data-stop`), plus its entry in `.rail` and `.tags`.
2. A planet in `src/scene/planets.ts`, in the same order as the sections.
3. A radius and height in `RADII` and `LIFT`, and a colour in `TINT` (`stage.ts`) and in `style.css`.
4. `public/apps/<id>.webp` and `public/shots/<id>-1..3.webp`.

The site before December 2026 is on the branch `legacy-2026-12`.
