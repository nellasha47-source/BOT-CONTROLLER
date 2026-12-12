# ARIYAN GLORY PRO — Web Runner

A browser-based control panel for the existing Linux Runner. It keeps the runner shared secret on the server; it is never sent to the browser.

## What it currently supports
- Sign-in protected web panel (`WEB_PASSWORD`).
- Connect to the existing Render Runner using `RUNNER_URL` and `RUNNER_SHARED_SECRET`.
- Check runner health and prepare Python runtime.
- Upload and run ordinary `.py` scripts or `.zip` bot projects (10 MB upload limit).
- View live output, send stdin, stop a session.
- Change route between Linux Direct, Custom HTTP/SOCKS5 Proxy, and Country Tunnel.

## Not yet supported
The APK's app-only `.A9X` / `.a9xbd` vaults, ARAPP501 and native `.so` Hidden Passport unlock flow are not exposed as a public browser API. This web panel intentionally does not pretend it can decrypt those files. Use normal `.py` or `.zip` source projects until a supported, authorized web-side file format is implemented.

The APK Runner's session API expects `payloadB64`, `payloadFileName`, `nowEpochMs`, and optional app/shield/archive keys. Raw `.py`/`.zip` inputs can pass through the Runner's unwrapping path without the app-only key values.

## Deploy to Render
1. Create a new **Web Service** from this folder/repository.
2. Runtime: Node. Build: `npm install`. Start: `npm start`.
3. Set environment variables:
   - `RUNNER_URL` = `https://ff-glory-dl0c.onrender.com`
   - `RUNNER_SHARED_SECRET` = the exact same secret currently configured on the Runner service as `RAILWAY_RUNNER_SHARED_SECRET`.
   - `WEB_PASSWORD` = choose a strong private password for this website.
4. Deploy. Open the new Render URL and sign in with `WEB_PASSWORD`.

Do not put `RUNNER_SHARED_SECRET` in frontend JavaScript or any public repository file.

## Security notes
- Keep the Runner's `RAILWAY_RUNNER_SHARED_SECRET` configured and at least 32 random characters.
- Restrict access to this panel; anyone who can sign in can execute Python scripts on the Runner, just as the original app's session function does.
- Add persistent storage to the Runner if your bots need durable files or SQLite databases.
