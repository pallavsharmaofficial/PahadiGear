# Google Play and App Store: what to enter

Texts are in LISTING.md. Pictures: `play/`, `iphone/` (6.9 inch, 2868 x 1320), `ipad/` (13 inch, 2752 x 2064).

## App Store only

| Field | Value |
|---|---|
| Name (30) | PahadiGear: Hill Driving |
| Subtitle (30) | Real Indian roads in a 4x4 |
| Bundle ID | in.vickysolutions.pahadigear |
| Category | Games: Racing, Simulation |
| Keywords (100) | offroad,4x4,himalaya,ladakh,manali,banaras,taj,hill road,gear,manual,driving,simulator,india,ghat |
| Promotional text (170) | 16 new maps: Delhi NCR, Banaras, Agra, Lucknow and more. Watch the evening aarti, take a boat, and carry glass bangles without breaking them. |
| Copyright | 2026 and the seller name on the account |

**Review notes**

> No account is needed. Tap Drive on the first screen: the Rohtang map is inside the app and works offline. Other maps are data files (terrain, roads, names) downloaded when chosen; no code is downloaded.
> To test playing with others, use two devices: Friends, open a room, type the room code on the other device. Rooms are private and hold up to four. A player can be muted, blocked or reported from the players list. The microphone is asked for only after tapping Mic.
> A photo is saved to the library only when the player takes one in Photo mode.

## Privacy forms

| Question | Answer | Why |
|---|---|---|
| Play: does the app collect or share data? | No | No account, ads or analytics. The World map asks public map stores for map squares the player taps; that is not the player's location and is not kept by us. Room messages and voice are encrypted between the players |
| Play: is data encrypted in transit? | Yes | |
| Play: permissions | Internet, microphone | Microphone only for voice chat, after a tap |
| Apple: data collected | Data Not Collected | Nothing is kept by us or a partner |
| Apple: tracking | No | |
| Apple: export compliance | Standard encryption only, exempt | Already set in the app |
| Ads | No | |

Check these again before adding ads, accounts or analytics.

## Age rating

Answer Yes to: players can talk or chat with each other. Answer No to violence, gambling, purchases, drugs, web browsing and location sharing. Target age: 13 and older; not designed for children. The store works out the final label.

## Order of work

1. Play: create the app with the package name above, accept Play App Signing, upload the signed `.aab` to a closed test, fill in the forms, then ask for production.
2. App Store: create the app with the bundle ID above. In App Store Connect make an API key with App Manager access. Add four repository secrets: `ASC_KEY_P8`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `APPLE_TEAM_ID`. Then run Actions, iOS app, with "Sign and send" ticked. Try it in TestFlight on a real iPhone before sending it for review.
