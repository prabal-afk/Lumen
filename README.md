# Lumen

Glowing, word-by-word synced lyrics for whatever you're playing on Spotify. Built for Windows (Chrome or Edge).

- Live now-playing from Spotify, with album art
- Synced lyrics from [LRCLIB](https://lrclib.net) (free, no key). Words light up as they're sung
- Glow and gradient colours come from the album cover and drift slowly
- Animated gradient that swells on the beat
- Full screen, song search, playlists, volume, play/pause/skip/seek
- Word pop view: one glowing word at a time, with the previous and next word small above and below, plus six animation styles (pop, bounce, wave, glitch, soft fade, typewriter)
- Looks: one-tap style bundles (Classic, Cinema, Bedside, Karaoke, Neon, Collage, Vinyl, plus your own), saved on your device and shareable as a short code or link; `K` flips through them
- Keeps the screen awake in ambient mode (or while music plays, or never), and shows the song on your lock screen / responds to keyboard media keys (Customise → Screen & lock screen)
- Album cover view: a song with no lyrics shows its cover giant (three styles: sleeve with a record peeking out, poster, plain), and any song can opt in with the picture button or the `O` key, or the whole library can use it from Customise
- New lyric views: Credits (steady scroll), Drum (a turning cylinder) and Karaoke (a bouncing ball and word fill); new backgrounds: Particles and Vinyl
- A tidier Customise panel: collapsible sections with live summaries, controls that appear only when they apply, and a reset for each section
- Ambient mode with a refined clock: five faces (elegant italic, thin, wide, mono, bold) coloured from the album art, 12 or 24-hour time, date, a fine seconds line, clock-only mode and a size slider
- Install as an app: an Install button (or the `I` key) adds Lumen to your computer, Android phone or iPhone with its own icon and window, fast start-up and offline start. Chrome and Edge use the browser's install prompt; iPhone, Safari and others get step-by-step help
- A larger lyrics area with a "Lyrics area size" slider, text size up to 200%, and long words that always fit
- Fisheye lens controls in Customise: text size, neighbour size, spacing, sideways scatter, emoji size, highlight box, and one or two words each side
- Fisheye view: a lens of words with the sung word magnified, neighbours shrinking away and the next word in a highlight box, plus emoji stickers beside matching words (also in word pop)
- Countdown dots before a long pause ends, ambient clock mode, favourites and recent songs tinted by album colour
- Tap-to-sync editor for exact word timing, and an optional translated or romanised line
- Playlists: open any playlist, filter its songs, play Liked Songs, and for playlists Spotify won't let apps list, play it and browse what's coming up next
- Steadier sync: a smoothed playback clock, a check right when each song ends, per-song timing, and automatic smooth mode on slow screens
- Accessibility: easy-read fonts, high contrast, and a reduce-motion switch

## Deploy with GitHub and Vercel (free, no installs)

1. Create a new repository on GitHub. On its page choose **Add file > Upload files**, drag in everything from this folder (the contents, not the zip itself) and click **Commit changes**.
2. Go to https://vercel.com, sign in with GitHub, click **Add New > Project**, import the repository and click **Deploy**. Leave every setting as it is; `vercel.json` already points Vercel at the `public` folder.
3. When it finishes you get an address like `https://lumen-yourname.vercel.app`. Use it, **with a slash at the end**, as the Redirect URI in your Spotify app (below).
4. Open your site, paste the Client ID, click **Connect Spotify**, and play something in Spotify.

If you later add your own domain, add that address (also ending in `/`) as a second Redirect URI in Spotify.

Any other static host works too (Netlify, GitHub Pages, Cloudflare Pages): publish the `public` folder.

## Run it locally instead (optional)

Needs Node.js 18+. Double-click `start.bat` or run `node server.js`, then open `http://127.0.0.1:8888/`. Your Redirect URI is `http://127.0.0.1:8888/`. If Smart App Control blocks `start.bat`, run `node server.js` from a terminal, or use the hosted way above.

Preview the look without Spotify: add `?demo` to the address.

## Spotify setup (once)

1. Go to https://developer.spotify.com/dashboard and create an app
2. Add your site's address as the **Redirect URI** (see above), ending in `/`
3. Tick **Web API**, save, copy the **Client ID**, paste it into Lumen
4. Click **Connect Spotify** and approve

Notes:
- Spotify requires the account that owns a developer app to have **Premium**. Playback controls (play, skip, seek, search-and-play) also need Premium.
- New apps allow up to 5 users.
- Open Spotify on the same device and press play once so it counts as an active device.
- For local use, write `127.0.0.1`, not `localhost`. Spotify rejects `localhost` redirect URIs.

## Playlists and volume

- **Playlists (P):** your Spotify playlists. Open one to see its songs and click a song to play it inside that playlist, or press Play playlist. The first time, Lumen asks you to reconnect Spotify so it can read your playlists. In Spotify's development mode, an app can only list the songs of playlists you own or collaborate on. Other playlists (like Daily Mix) show "tap to play" and play directly.
- **Volume:** the slider at the bottom right, or the Up and Down arrow keys. M mutes. Some devices (like phones) don't allow volume control from other apps.

## Customise

Click the palette icon (or press C) to open the Customise panel. Everything is saved in your browser.

- **Background:** Flowing, Aurora, Spotlight, Album blur or Solid
- **Colours:** take them from the album, or pick your own four colours or a preset
- **Motion:** beat strength, motion speed and glow
- **Lyrics text:** size, five fonts, and left, centre or automatic alignment

## Beat reaction

Spotify no longer gives new apps beat or tempo data, so Lumen listens to the audio itself. Click the equaliser icon (or press B):

- **System audio**: choose "Entire screen" and tick "Also share system audio". Best accuracy.
- **Microphone**: picks up speakers in the room.

Audio is analysed live in the browser. It is never recorded, stored or sent anywhere.

## Keys

| Key | Action |
| --- | --- |
| Space | Play / pause |
| F | Full screen |
| S or / | Search |
| P | Playlists |
| C | Customise panel |
| M | Mute / unmute |
| Up / Down | Volume |
| B | Beat reaction menu |
| L | Switch layout (split or centred) |
| [ and ] | Nudge lyric timing 0.25s earlier / later |
| Left / Right | Previous / next song |
| W | Cycle the lyrics view: word pop, fisheye, full lines, credits, drum, karaoke |
| K | Flip to the next look |
| O | Show the album cover (or the lyrics) for the current song |
| A | Ambient mode (clock, art, slow background) |
| H | Favourites and recent songs |
| V | Add or remove the current song from favourites |
| N | Try another timed version of the lyrics for this song (the choice is remembered) |
| [ / ] | Nudge lyrics later / sooner for this song (remembered per song) |
| I | Install Lumen as an app |
| T | Tap-to-sync: Space taps a word, Backspace undoes, Enter saves, Esc cancels |

## Structure

```
vercel.json          tells Vercel to publish ./public
server.js            optional local server (not needed when hosted online)
start.bat            Windows launcher
public/
  index.html
  css/style.css
  js/app.js          wires everything together
  js/spotify.js      PKCE login + Web API calls
  js/lyrics.js       LRC parsing, per-word timing
  js/lrclib.js       lyrics lookup straight from LRCLIB
  js/palette.js      colour extraction from album art
  js/background.js   animated gradient + glow colours
  js/audio.js        beat detection
  js/demo.js         preview mode
```

To use another port: `set PORT=9000 && npm start`, and change the Redirect URI in your Spotify app to match.
