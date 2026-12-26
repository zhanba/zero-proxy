# Ziglane Proxy Switcher

Switch between your own proxies in Chrome. Choose a profile from the toolbar, route specific sites through a proxy and see which rule handles a URL before changing your browser settings.

**[Add to Chrome](https://chromewebstore.google.com/detail/fedeogocmohgfcjeaeajmlkfidlbgeie)** · [Website](https://ziglane.ryannz.com/) · [Support](SUPPORT.md) · [Privacy](PRIVACY.md) · [ZeroOmega compatibility](docs/compatibility.md) · [Release notes](CHANGELOG.md)

![Profiles with Auto Switch selected, pinned profiles on the left and active routing settings on the right](docs/overview.png)

[Toolbar](docs/popup.png) · [Rules](docs/rules.png) · [Route tester](docs/route-tester.png) · [Backups](docs/backups.png) · [Dark theme](docs/dark.png) · [Narrow layout](docs/mobile.png)

These screenshots show the installed extension with example settings. **A fresh install keeps your existing browser settings.** Ziglane does not provide proxy servers. Bring your own local service, remote proxy or trusted PAC file.

## Install or upgrade

[Install Ziglane from the Chrome Web Store](https://chromewebstore.google.com/detail/fedeogocmohgfcjeaeajmlkfidlbgeie) in Chrome 125 or later. Pin Ziglane to the toolbar and open **Manage profiles** to configure your proxy.

### Build from source

Ziglane uses Manifest V3. Use Node.js 22.18 or later in the 22.x line, or Node.js 24+, with npm.

```sh
git clone https://github.com/zhanba/ziglane.git
cd ziglane
npm ci
npm run build
```

1. Keep the resulting `dist/` folder in a permanent location.
2. Open `chrome://extensions` in [Chrome](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) or `edge://extensions` in [Edge](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading). Enable **Developer mode**.
3. Select **Load unpacked** and choose the directory containing `manifest.json`.
4. Pin Ziglane in the toolbar and open **Manage profiles**. The browser stays in control until you select a profile.

To upgrade an unpacked installation, export a backup, update the files in the same directory and click **Reload** in the browser’s extension manager. Earlier settings and backup files remain readable after the rename. Store installs and unpacked copies may have different extension IDs and separate storage. Export and import a backup if you change installations. Keep one proxy manager active at a time. Browser tests run on Chromium. Edge has not been tested separately.

## Route one domain through a proxy

1. In **Profiles**, open the menu next to **Local proxy** and choose **Edit profile**. Set the protocol, host and port for your proxy. The example HTTP address `127.0.0.1:7890` and SOCKS5 address `127.0.0.1:1080` require services on your computer.
2. Open **Rules** and select **Auto Switch**. Keep **Direct** as the fallback.
3. Click **Add rule**. Select **Domain and subdomains**, enter `example.com`, and route it to **Local proxy**.
4. Open **Route tester**. Test `www.example.com` and `example.org`. The first should use the proxy. The second should connect directly. The test uses your local settings and does not visit either site.
5. Select **Auto Switch** in Profiles or the toolbar. To handle an individual host, open the toolbar on that site and choose **Site tools → Enable site tools**. Choose **Add site rule** to put an exact host rule first. **Save and activate** also selects that Auto Switch profile.

To give control back to the browser, choose **Restore default** in Settings. If you picked a startup profile, change it to **Keep last selection** as well. **System** explicitly follows the operating system, while **Direct** bypasses the proxy. See the [Chrome proxy API](https://developer.chrome.com/docs/extensions/reference/api/proxy) for the underlying modes.

## Profiles and routing

- **Profiles** supports list and grid views, search, pinning, duplication and editing. Pinned profiles appear first in the toolbar and switch menu. Press `/` to search, the arrow keys to move through an open menu, `Enter` to select and `Esc` to close.
- **Proxy server** supports HTTP, HTTPS, SOCKS4 and SOCKS5. You can override HTTP and HTTPS separately. [Chromium’s WebSocket selection order](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md#mapping-websockets-urls-to-a-proxy) is default proxy, then HTTPS, then HTTP.
- **Auto Switch** uses the first enabled manual rule that matches. It then checks an optional rule list and finally uses the fallback profile. Targets can be Direct or a configured proxy. The target’s bypass entries still apply.
- **Rule lists** accept plain domains and common single-target AutoProxy and SwitchyOmega Conditions syntax. Paste text, choose a file or fetch a list manually over HTTPS. Review skipped lines before saving. Each list can contain up to 20,000 entries and 1 MB of text.
- **PAC script** accepts a URL or a local script. The editor checks the syntax and global entry point of local scripts. Use a top-level `function FindProxyForURL(url, host)` and ASCII outside comments. Chrome runs the selected PAC. If a script fails, open the toolbar and choose **Restore default**. The route tester evaluates fixed and automatic profiles locally and skips custom PAC scripts and connection checks.

| Match type            | Example                     | Behavior                                                               |
| --------------------- | --------------------------- | ---------------------------------------------------------------------- |
| Domain and subdomains | `example.com`               | Matches the root and all subdomains.                                   |
| Host wildcard         | `*.example.com`             | Matches subdomains only. `*` matches any length and `?` one character. |
| URL wildcard          | `http://example.com/docs/*` | Can match an HTTP path.                                                |
| IPv4 range            | `192.168.0.0/16`            | Matches a numeric host in the URL without a DNS lookup.                |
| Protocol              | `https`                     | Accepts `http`, `https`, `ws` and `wss`.                               |

[Chromium’s proxy rules](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md) implicitly bypass loopback, link-local and unspecified addresses. HTTPS omits paths and queries when passing URLs to PAC. Use domain or host rules for secure sites.

## Migrate from ZeroOmega

[Follow the SwitchyOmega and ZeroOmega migration guide](https://ziglane.ryannz.com/switchyomega-alternative) to preview the steps and try sample routes.

Export a JSON or Base64 `.bak` backup from [ZeroOmega](https://github.com/zero-peak/ZeroOmega) or SwitchyOmega. Keep the original file.

1. Open **Backups → Choose backup** and select a file up to 8 MB.
2. Review each profile and any import warnings. The importer supports common fixed proxies, PAC profiles, switch conditions and single-target rule lists. Fetch URL-only lists manually in Rules.
3. **Merge profiles** keeps your active profile and preferences, numbering duplicates as needed. **Replace all** overwrites your settings and clears the active and startup profiles.
4. Check important sites and exceptions in Route tester. Imported profiles require manual activation.

Credentials, regular expressions, nested switching and multi-target lists do not migrate automatically. This release has no credential autofill, cloud sync, scheduled list updates or Firefox build. See the [compatibility guide](docs/compatibility.md) for a feature comparison and migration checks.

## Permissions and privacy

- `proxy` applies and clears browser proxy settings. Profiles and preferences stay in `chrome.storage.local`. Session state tracks startup and the last proxy error.
- [`activeTab`](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) lets the toolbar read the active page URL when opened after you enable **Site tools**. The feature is off by default. Switch it off in **Settings → Privacy**. The extension does not keep browsing history.
- Manually fetching a list requests [optional site access](https://developer.chrome.com/docs/extensions/reference/api/permissions) for that HTTPS host. Requests omit login credentials and reject redirects. Revoke the grant in Settings without losing the saved list.
- The browser retrieves remote PAC files when needed. Use trusted sources. Exported JSON is plain text and may include internal addresses, PAC scripts and subscription URLs.

## Development

The app uses React 19, TypeScript 7 and Vite 8. Browser tests also need the `openssl` command to generate a temporary local test certificate.

```sh
npm ci
npm run dev
```

Open the printed local URL. The options page lives at `/` and the toolbar preview at `/popup.html`. Both use origin-local preview storage and sample profiles. Switching profiles in the preview never changes the browser proxy.

For extension development, run `npm run build` and load `dist/`. Use `npm run watch` to rebuild on changes and reload the extension from the browser’s extension manager.

```sh
npm run check
npm test
npx playwright install chromium --no-shell
npm run test:e2e
npm run package
```

- TypeScript and Biome check source and formatting. Vitest covers routing, import, profile upgrades, persistence and rollback.
- [Playwright](https://playwright.dev/docs/chrome-extensions) uses isolated Chromium profiles and local HTTP, TLS and SOCKS servers. The suite exercises real routing, the toolbar action, startup, in-place upgrades, keyboard interaction, responsive layouts and automated accessibility checks. A host permission test simulates the browser prompt decision and checks the actual HTTPS request.
- Run `npm run screenshots` to regenerate the images in `docs/` using a clean Chromium session with the built extension.
- `npm run package` writes `artifacts/ziglane-<version>.zip` with bundled licenses. `npm run assets` regenerates toolbar icons from `public/mark.svg`. Geist and IBM Plex Mono ship locally.
- Keep interface copy, errors, source comments, test descriptions and project documentation in English. Preserve user-entered Unicode profile names, hostnames and list data.

| Location                                   | Purpose                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| `src/core/`                                | Profile schema, matching, PAC generation, list parsing and backup conversion |
| `src/manifest.ts` and `vite.config.ts`     | Typed extension manifest with the version and built worker filename          |
| `src/background.ts` and `src/platform/`    | Service worker, API adapters, serialized writes and preview storage          |
| `src/options/`, `src/popup/` and `src/ui/` | Options, toolbar, shared controls and SVG illustrations                      |
| `tests/`                                   | Unit and browser integration tests                                           |
| `site/` and `scripts/site.mjs`             | Public website templates and a static build with no client-side scripts      |

## Public website

Run `npm run site` to generate the website in `artifacts/site/`. The privacy page and bundled extension policy both come from `PRIVACY.md`. The support page comes from `SUPPORT.md`. With the Wrangler CLI installed, run `wrangler dev --local --port 5488` and then `npm run site:check` in another terminal. The install button defaults to the published Ziglane listing. Set `CHROME_STORE_URL` to override it for a different listing.
