# Start AlmostSocial

Use the terminal where the browser will connect to the app. Open this repository, check that Node.js 24 and npm are available, and run `npm run setup`. This installs the lockfile and starts the Next.js app in demo mode. For subsequent development sessions use `npm run dev`.

Keep the server running and report the URL printed by the launcher. The default is `http://localhost:3000`. Check `GET /api/health` on that origin to confirm it is ready. If the port is in use, choose a free `PORT` and start again. For a production launch, run `npm ci`, `npm run build`, and `npm start`.

Demo mode runs without a provider key. The installed app needs only Node.js and npm. Leave any existing workspace data and provider settings in place. Read [the README](README.md) for provider configuration and Docker or portable launches. Run lint, type checking, tests, the production build, and the browser suite when you change the app.
