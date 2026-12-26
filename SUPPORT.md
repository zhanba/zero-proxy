# Ziglane support

Ziglane switches Chrome between proxy settings you provide. It works without an account. To route through a proxy, you need a running service or a trusted PAC file.

## How do I get started?

[Add Ziglane to Chrome](https://chromewebstore.google.com/detail/fedeogocmohgfcjeaeajmlkfidlbgeie) or follow the [installation guide](https://github.com/zhanba/ziglane#install-or-upgrade). A new install leaves your browser settings alone. Open Manage profiles, edit Local proxy and enter your server’s protocol, hostname and port. The example ports 7890 and 1080 only work if a service is listening there.

## What if sites stop loading?

Open the toolbar and use Restore default. You can also find it in Settings under Switching. Set Startup profile to Keep last selection to avoid reapplying a broken profile at the next launch. If the extension cannot open, disable it from the browser’s extensions page.

Direct bypasses configured proxies. System uses operating system settings. Restore default releases Ziglane’s control so that browser defaults, other extensions or policies can take effect. If another extension controls the proxy, keep just one proxy manager active. Check with your administrator on a managed device.

## How do I route one domain?

Open Rules and select Auto Switch. Set the fallback to Direct. Add a Domain and subdomains rule for example.com and target your proxy. Try www.example.com and example.org in Route tester. Confirm the first matches and the second uses Direct before activating Auto Switch.

For a single host, open the toolbar while visiting the site, choose Site tools and select Enable site tools. Add site rule saves an exact host match at the top of the selected rule set. You can turn Site tools off in Settings under Privacy.

## Why do the route test and the browser differ?

Route tester predicts which rule matches. It does not connect to the proxy or run a custom PAC file. Check rule order, enabled switches, the fallback and the target proxy’s bypass list. Chrome removes HTTPS paths and queries for routing and generally bypasses local loopback and link-local addresses. A host wildcard like *.example.com excludes the root domain.

## Why did an update fail?

Rule lists require a direct HTTPS URL with permission for its host. Sign-in pages and redirects will not work. Paste the raw list or load a text file instead. Review skipped lines before saving. You can revoke access under Rule list permissions in Settings.

For a PAC script, check its trusted source and its top-level FindProxyForURL function. Chrome can accept a setting before a script download or evaluation fails. Restore default if pages stop loading.

## Can I bring an existing setup?

Follow the [SwitchyOmega and ZeroOmega migration guide](https://ziglane.ryannz.com/switchyomega-alternative). Export a backup first. In Backups choose a JSON or .bak file, review the warnings and merge or replace the profiles. Imported profiles require explicit activation. See the [compatibility guide](https://github.com/zhanba/ziglane/blob/main/docs/compatibility.md) for supported formats and limits.

## How do I report an issue?

[Open a GitHub issue](https://github.com/zhanba/ziglane/issues/new) with your browser and extension versions, operating system, profile type, steps, expected result and what happened. Use example.com and made-up addresses to reproduce the issue. Remove tokens and personal details from screenshots. Issues are public. Do not attach a real backup or include private network information.

See the [privacy policy](https://ziglane.ryannz.com/privacy) for storage, network requests and deletion controls.
