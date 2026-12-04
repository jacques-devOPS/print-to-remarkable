# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org).
Reconstructed from the build sessions. All code written from scratch; no code from the official "Read on reMarkable" extension.

## [2.2.1] - 2026-11-28
### Added
- Print dialog now offers Layout (portrait / landscape). The virtual printer declared portrait as its only orientation, so Chrome hid the selector. Portrait stays the default.
- README, including a note that the project is AI-assisted.
- Popup footer shows whether the server is reachable (checked each time the popup opens, 5 s timeout). Replaces the server URL, which was already shown under the title. Built for rmfakecloud; on official-cloud profiles only the login host is checked.

## [2.2.0] - 2026-10-30
### Changed
- Renamed to "Print to E-Paper" for Chrome Web Store submission — removes the "reMarkable" trademark from the extension name and all user-visible UI strings (popup, settings, printer, buttons).
- Printer vendor/internal IDs moved off the `com.remarkable` namespace to `com.epaper`.
- Placeholder server URL in settings is now the neutral `https://rm.example.com`.
- Endpoint URLs (`webapp.cloud.remarkable.com`, `my.remarkable.com`) are unchanged — they are functional, not branding.

## [2.1.0] - 2026-10-30
### Added
- Profiles now have a server type: `rmfakecloud` (self-hosted, unchanged default) or `official` (reMarkable cloud).
- Official-cloud profiles use the reMarkable endpoints: pairing via `https://my.remarkable.com/device/remarkable/connect`, auth on `https://webapp.cloud.remarkable.com` (both verified); the storage host is a default that can be overridden per profile (`authUrl`/`storageUrl`/`connectUrl` fields).
- Uploads to the official cloud use the sync API route (`PUT /storage/document/v2/files/{docId}?ext=…&withSync=true`) instead of rmfakecloud's `POST /doc/v2/files`.
- Settings add form: server type dropdown; URL field hidden for official profiles; profile cards show the type.
- Existing profiles keep working: no `serverType` is treated as `rmfakecloud`.

## [2.0.5] - 2026-10-06
### Changed
- Renamed from "reMarkable Cloud Sender" to "Print to reMarkable".
- New icon: e-ink tablet with a printer, light artwork readable on light and dark toolbars. Replaces the blank black square shipped since 2.0.0.
## [2.0.4] - 2026-06-03
### Fixed
- PDF filename: taken from the active tab title instead of the print job's vendor ticket, which Chrome does not reliably fill. Files no longer arrive on the tablet named "document".
- Icons were JPEG files with a `.png` extension; Chrome rejected them and showed the generic puzzle piece. Re-encoded as real PNG.
### Note
- 2.0.4 was delivered with `manifest.json` still at 2.0.3. The version was corrected in the repository on 2026-10-06; the previous `v2.0.3` tag pointed at this code and was removed.

## [2.0.3] - 2026-05-12, rebuilt 2026-05-24
### Fixed
- Unicode titles: `rM-Meta` header encoded with `btoa(unescape(encodeURIComponent(...)))`. Re-applied after the 2.0.1 revert proved unnecessary; the real breakage was fixed in 2.0.2.
### Changed (2026-05-24 rebuild)
- Rebuilt from scratch after the 2.0.3 package was lost.
- Virtual printer registered as `rmCloudPrint`.
- Profiles and tokens kept in `chrome.storage.local` (never roam); preferences in `chrome.storage.sync`.
- Tokens never logged or shown in error messages.

## [2.0.2] - 2026-05-12
### Fixed
- PDF printer: data read from `job.document`, not `job.document.data`; the nested path produced corrupt PDFs.
- `includeImages` default back to `false`; failed image encoding corrupted whole EPUBs.

## [2.0.1] - 2026-05-12
### Changed
- Versions renumbered: 1.0.0 -> 2.0.0, 1.0.1 -> 2.0.1, to match the second-build folder naming.
### Fixed (later shown unnecessary)
- Unicode `btoa` change reverted on suspicion of breaking uploads.

## [2.0.0] - 2026-05-12 (released as 1.0.0)
### Added
- Chrome/Brave Manifest V3 extension: send the current page to a reMarkable through rmfakecloud or a configurable server.
- Send as ePub: Mozilla Readability extraction, ePub 2.0 packaged by a built-in ZIP writer (CRC32, STORE).
- Send as PDF: virtual printer via `chrome.printerProvider`; Ctrl+P, pick the printer, Chrome renders and the extension uploads.
- Multiple profiles (server + account), switchable from the popup; pairing through the server's `/connect` one-time code.
- Settings page: profiles, send behaviour, ePub options (page URL, images), PDF printing; popup ePub/PDF toggle.
- `test-print.html` for first-time printer setup.
### Fixed
- Server test used GET; rmfakecloud requires POST.