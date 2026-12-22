# PointLeaf privacy policy

This policy covers PointLeaf 2.0.0 for Chromium browsers, published by the maintainer of https://github.com/itsLasha/PointLeaf.

## Information used

PointLeaf reads channel identifiers from open www.twitch.tv tabs, player state, points balances and bonus controls. It observes bonus clicks and the disappearance of the bonus button. This enables the user-facing Channel Points features, playback alerts, duplicate protection and optional automatic claiming. It does not read chat messages, passwords, cookies or authentication tokens.

## Storage and retention

Language, settings, favorite and excluded channels, per-channel increases and up to 200 recent observed claims with channel, time and collection mode are stored in the local browser profile. Older claim records are dropped as new ones arrive. Session storage holds active tab IDs and channel names, balance samples, timers, notification cooldowns, temporary action identifiers and click totals. Users sharing a browser profile also share this data across Twitch accounts.

Reset in the popup clears the stored claim history, gains, favorites, timers and statistics and turns off auto-claim and alerts. The selected language is retained. Tracking can resume in open tabs. Remove the extension to stop processing and remove its extension storage. Reset does not change Twitch account records or remove notification history maintained by the operating system.

## Sharing and controls

PointLeaf has no external server, analytics, advertising or data sales. It does not transmit local history to its developer or third parties. Clicking a claim or opening a channel interacts with Twitch through the viewer's existing browser session, subject to Twitch's own policies. Optional notifications may show the channel name on the device, including its lock screen depending on system settings. The bell disables future alerts. Optional tab protection changes the browser discard setting for eligible channels.

## Contact

[PointLeaf issues](https://github.com/itsLasha/PointLeaf/issues). Reports are public. Do not include credentials, browsing history or private screenshots.
