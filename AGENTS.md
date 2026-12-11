# Start AlmostSocial

## Portable ZIP

If this folder contains a `Start-AlmostSocial` launcher, use it on the computer where the browser will run. Windows uses `Start-AlmostSocial.cmd`, macOS uses `./Start-AlmostSocial.command`, and Linux uses `./Start-AlmostSocial.sh`. The ZIP includes its runtime and demo provider. Keep the launcher running and report the local address it prints. Use `GET /api/health` at that address to verify readiness. Leave existing `data/` and `.env` files in place. See `START-HERE.txt` in the extracted folder.

## Source checkout

For development, use Node.js 24 and npm. Run `npm run setup` for the first launch and `npm run dev` subsequently. The default address is `http://localhost:3000`. For production from source, run `npm ci`, `npm run build`, and `npm start`. See [the README](README.md) for configuration and [CONTRIBUTING.md](CONTRIBUTING.md) for verification commands.

Follow [design.md](design.md) when changing the landing page or workspace UI.

The landing page opens at `/`. Use **Open workspace** to enter `/workspace`. A sample brief selected on the landing page carries through setup to **New content**.
