<p align="center"><img src="extension/leaf128.png" width="72" alt=""></p>
<h1 align="center">PointLeaf</h1>
<p align="center"><strong>Twitch Channel Points, one popup for all your open streams.</strong></p>
<p align="center">English · <a href="README.ru.md">Русский</a> &nbsp; / &nbsp; <a href="#install">Install</a> · <a href="#build-and-test">Build</a> · <a href="LICENSE">MIT</a></p>

PointLeaf is a Manifest V3 extension for Chrome and Edge 116+. See which streams are playing, claim a bonus, and track balance increases by channel. Your data stays in this browser profile. No separate sign-in or backend is required.

<p align="center"><img src="docs/demo.gif" width="346" alt="Claim a bonus, review history and points, switch to Russian, then check the countdown"></p>

> [!WARNING]
> [Twitch Community Guidelines](https://safety.twitch.tv/s/article/Community-Guidelines?language=en_US) prohibit cheating the rewards system. Automated collection may put your account at risk. PointLeaf starts in manual mode. Leave auto-claim off if unsure. Twitch controls eligibility and payouts. PointLeaf is independent of Twitch.

## Install

1. Download the project ZIP from **Code → Download ZIP**, or get the extension archive from a successful [Actions build](.github/workflows/ci.yml). Unzip until you see the `extension` folder containing `manifest.json`. Keep this folder in a permanent location.
2. Open `chrome://extensions` or `edge://extensions`, turn on **Developer mode**, click **Load unpacked** and select **extension**.
3. Pin the leaf icon. Reload any existing Twitch tabs. Sign in on Twitch, open a live channel with Channel Points and keep chat expanded.
4. Look for **+** on the icon or **Claim** in the popup. A star saves the channel. Select **EN** or **RU** to change the popup and alert language.

**Updating an unpacked copy** — replace files in the same folder, click Reload on the PointLeaf card, then refresh Twitch tabs. Saved settings and local history survive a reload. Session timers restart after the next observed claim.

## What the numbers mean

| [Open streams](docs/watch-en.png) | [Points](docs/points-en.png) | [History](docs/history-en.png) |
|:---:|:---:|:---:|
| <img src="docs/watch-en.png" width="260" alt="Playing stream and estimated bonus timer"> | <img src="docs/points-en.png" width="260" alt="Observed balance increases by channel"> | <img src="docs/history-en.png" width="260" alt="Manual and automatic claims with local times"> |

*Captured in the actual extension with simulated streams, names and balances.*

- **Watching** counts distinct playing channels. **Available** counts eligible bonus buttons. **Clicks** counts extension clicks in this browser session. [Manual collection](docs/bonus-en.png) is available without auto-claim.
- **History** lists the last 200 observed claims with local date, time, channel and collection mode. A click in Twitch or PointLeaf followed by the button disappearing from the same widget counts as a claim. This is a local signal. Twitch may still decline a payout.
- **Points** adds positive changes between consecutive exact balances. The first reading sets the baseline. Spending does not reduce the total. Rounded values such as `1.2K` are skipped. Other rewards can increase the balance too. Simultaneous spending, account changes, delayed updates and layout changes can affect totals.
- **Timer** estimates 15 minutes of playback after the most recent observed claim. Pause the player to pause the estimate. Reaching zero only changes the label. Collection requires an actual button.

## Background playback

Keep the channel tab open. You can close the popup and switch tabs. The **bell** requests optional desktop notification access. When an already playing stream stops in a background tab, PointLeaf waits 20 seconds before alerting. A reported freeze or discard can trigger an earlier alert. Duplicate alerts are limited to one per channel per minute. Browser throttling and OS notification settings can delay or suppress alerts.

Auto-claim is opt-in. Pause it per channel or disable it globally. **Keep tabs in memory** requests protection against automatic discarding while auto-claim is active. It may increase memory use. Twitch or the browser can still interrupt playback. PointLeaf leaves focus and page visibility unchanged, never starts a stream and does not collect Drops.

## Data and permissions

| Scope | Use |
|---|---|
| `https://www.twitch.tv/*` | Read player state, points widget and bonus control in open Twitch tabs. |
| `storage` | Keep preferences, favorites, history and gains locally. Session storage holds temporary balance samples, playing tabs, timers, cooldowns and clicks. |
| `notifications` (optional) | Show the channel name and playback warning after you enable the bell. |

No analytics, credential access, remote code or external API. The extension loads its packaged WASM locally. Data is shared across Twitch accounts in the same browser profile. **Reset** clears history, totals, timers, favorites and click statistics and disables alerts and auto-claim. The language stays selected.

## Performance

With one synthetic stream and the popup closed, the median difference between Chromium runs with and without PointLeaf was **+24.4 MiB of private memory** and **+0.08 percentage points of one CPU core**. CPU ranges overlapped. [Read the measurements and limitations](docs/benchmarks.md) before applying them to live streams.

## Build and test

The bundled [WASM](extension/core.wasm) is ready to load. [Rust](src/core.rs) checks eligibility, duplicate clicks and short-lived grants. JavaScript handles the DOM, storage and popup. No Rust crates or npm libraries ship in the extension.

From the repository root, use PowerShell 7, Node.js 24 with npm and rustup.

~~~powershell
rustup toolchain install 1.90.0 --profile minimal --target wasm32-unknown-unknown
$env:RUSTUP_TOOLCHAIN = "1.90.0"
./build.ps1
npm ci --ignore-scripts
npx playwright-core install --no-shell chromium
npm test
~~~

[build.ps1](build.ps1) invokes rustc directly. The equivalent standalone command is

~~~sh
rustc +1.90.0 --edition=2021 --target wasm32-unknown-unknown --crate-type=cdylib -C opt-level=z -C panic=abort -C strip=symbols -C link-arg=-zstack-size=16384 src/core.rs -o extension/core.wasm
~~~

- Run `./verify.ps1` on the original distribution to compare file hashes. The list checks integrity, not authorship.
- Run `npm run demo` to regenerate screenshots and the GIF, or `npm run bench` on Windows for the performance comparison. Tests use disposable profiles and intercepted local fixtures. OS notification delivery is mocked.
- [GitHub Actions](.github/workflows/ci.yml) rebuilds WASM, checks byte equality, runs tests and packages the extension on pushes, pull requests and manual runs.

## License

[MIT](LICENSE) · PointLeaf contributors

## Donations

Optional support for PointLeaf. Check the asset, network and address before sending.

| Asset | Address |
|---|---|
| BTC | `bc1qktw3086n8rh65gfa3d6c573prum3c6tmtv9h2e` |
| ETH | `0xA9cd9472b5B5B01d1e1CE579aB64611E75895bDc` |
| BNB | `0xA9cd9472b5B5B01d1e1CE579aB64611E75895bDc` |
| SOL | `9CHzqyicjxMHY7JnstwQV8fVitnSo95LusfH5vEUbxtb` |
| USDT TRC20 | `TMfXN3xaSH92Fgsve5me64KHB6gJ4JwA2B` |
