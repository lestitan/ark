# arkheon.tech: rules for agents

- Vite, TypeScript and three.js, no UI framework: one page, one canvas. Do not add dependencies without a reason in the PR.
- Text goes in `index.html`, never only in the canvas. Every app must stay readable without WebGL and with reduced motion.
- Say only what is true today about each app: check the stores before writing "On Google Play" or "App Store".
- `public/app-ads.txt` and `public/CNAME` must always ship. `deploy/deploy.sh` refuses to publish without them.
- Before a PR: `npm run check && npm test && npm run build`, then look at every stop on desktop and on a phone size.
- Work on a branch; `main` is what is live. Publish with `npm run deploy`.
