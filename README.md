# Print to E-Paper

Chrome (Manifest V3) extension that sends web pages to an e-paper tablet. Works with a self-hosted [rmfakecloud](https://github.com/ddvk/rmfakecloud) server or the official cloud. Compatible with reMarkable tablets.

## Features

- **Send as ePub**: extracts the article with Mozilla Readability and uploads it as an ePub.
- **Send as PDF**: registers a virtual printer in Chrome's print dialog (Ctrl+P). Paper size "E-Paper Device", portrait or landscape.
- **Profiles**: one per server or account, `rmfakecloud` or `official`.
- No third-party services. Requests go only to the configured server.

## Install

Not on the Chrome Web Store yet. Load unpacked:

1. Download or clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. **Load unpacked** and select the repository folder.
4. In the extension settings, add a profile and pair it with a one-time code from the server.

## AI-assisted

This project is AI-assisted: the code and documentation were written with Claude (Anthropic), directed, reviewed and tested by the maintainer. All code was written from scratch; none comes from the official "Read on reMarkable" extension.

## Changes

See [CHANGELOG.md](CHANGELOG.md).

## Third-party

- [Readability.js](https://github.com/mozilla/readability) (Mozilla, Apache-2.0)
