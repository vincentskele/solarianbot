# SolarianBot

SolarianBot is a Discord bot for RoboDAO and the Solarians NFT collection. Use slash commands or the `!` prefix. The additional prefix configured in `.env` continues to work.

## Features

- Collection history and lore use `/mintinfo`, `/mintdate`, `/titles`,
  `/solariaprime`, and each of the nine title names, including `/squadleader`.
- Look up a robot with `/solarian`, `/rank`, `/solariangif`, or `/randomsolarian`.
  Prefix examples include `!solarian1234`, `!rank1234`, and `!solarian1234gif`.
- Post a PNG of your Volt profile holdings with `/solarians` or pick a member
  with `/solariansof`. If the default local Volt API is offline, the bot uses
  the local Robo Check holdings snapshot. Browse animated GIF grids with
  `/mysolarians` (optionally filtered by attribute). Browse one animated GIF at a
  time with `/wallet`, optionally passing a wallet address. Use `/countsolarians`
  for counts.
- `/leaderboardholders`, `/leaderboardattributes`, `/leaderboard`, and `/prime`
  rank Discord accounts in the Robo Check holdings snapshot.
- `/floor` and `/cheapest` list up to ten active offers. `/squad` (also
  `/missingtitles`) checks off your nine titles and shows the cheapest listing
  for each missing title. `/topsales` ranks completed sales
  in Magic Eden's available activity feed by SOL price.
- `/attributes` lists traits, `/randomattribute` shows a random attribute, and
  `/ping` confirms the bot is online. `/commands` (or `!commands`) lists every
  available command with a short description.

Collection grids and graphic cards use local robot GIFs and FFmpeg. Install
`ffmpeg` with the `drawtext` filter and a system font on the bot host. Graphic
cards fall back to their text summaries if rendering is unavailable.

## Solarian Expeditions

The community shares one four-week expedition. Deploy up to three Solarians
from your linked wallet and assign each to Supplies, Survey, or Operations.
Every title earns one point per hour in any assignment and two points per hour
in its specialty. Progress goes directly to the crew, including while players
are offline. A shift lasts up to 72 hours. Resupply or reassign your crew from
the expedition board and Hangar.

The three shared targets unlock four milestones, with a new stage available
each week. The fourth milestone defeats the Dust Warden. At the end of the
round, the app archives the result, discoveries, personal scores, and victory
badges, and starts a new round with empty deployments and scores. The
expedition board shows the current bottleneck, title contributions, standings,
and recent activity.

The first round starts when a signed-in player opens the expedition board or
Star Map. Keep `.local/expedition.json` across web server restarts. Set
`SOLARIAN_EXPEDITION_PATH` to use another durable location. Run a single web
process against this file. `SOLARIAN_EXPEDITION_GOAL` sets the final points
required in each assignment for new rounds (default 360).

Volt administrators see **Command Center** in the game menu when signed in with
Volt (including shared Volt sessions). **Chat Control** sets the default Comms
channel and hides channels in Expeditions only; it does not delete or hide rooms
in Volt. Admin permissions are checked with Volt on every control request.
Discord sign-in automatically connects to Volt when Volt recognizes the Discord
account and allows it to sign in. If Expeditions uses a separate Discord OAuth
application, set `EXPEDITION_DISCORD_CLIENT_ID` on Volt to that application ID.

Game directives persist in `.local/game-settings.json`. Set
`SOLARIAN_GAME_SETTINGS_PATH` to use a different durable location. Keep this
file when upgrading or restarting the game.

`npm start` runs the Discord bot and opens the web server at
`http://127.0.0.1:3001`. Use `npm run start:web` to run the web server on its own.

For local development, Solarianbot reads the Discord OAuth application, guild,
and allowed roles from `../volt1/.env`. Set `VOLT_ENV_PATH` for another checkout,
or configure `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
`SOLARIAN_LOGIN_GUILD_ID`, and `ALLOWED_ROLES` explicitly. Add
`http://127.0.0.1:3001/auth/discord/callback` to the Discord application's OAuth2
redirects. For a public HTTPS deployment, set `SOLARIAN_DISCORD_REDIRECT_URI`
to the registered public callback URL.

Username/password sign-in uses Volt's running login API. Set `VOLT_API_URL`
if it is reachable somewhere other than Volt's local server port. For Discord
sign-in, Solarianbot reads the Volt display name from `../volt1/points.db`
with read-only access. Set `VOLT_DB_PATH` to point elsewhere.

The picker matches the signed-in Discord ID against the same Robo-Check holder
snapshot Volt uses. It defaults to `../robo-check/src/data/holders.json` relative
to the repo. Set `ROBO_CHECK_HOLDERS_PATH` if yours lives elsewhere. The chosen
Solarian is remembered in this browser for that Discord account.

### Reuse a Volt browser session

Set `SOLARIAN_SHARED_VOLT_ORIGIN` to the exact browser-facing Volt origin,
including its scheme and any port. Configure the reverse proxy on that origin
to forward `/expeditions` and `/expeditions/` and its subpaths to Solarianbot
with the prefix intact. Volt continues to handle the other paths. For example,
with `SOLARIAN_SHARED_VOLT_ORIGIN=https://volt.example.com`, open
`https://volt.example.com/expeditions/` after signing in to Volt.
Solarianbot asks Volt to validate the existing session and load the linked
wallet. For the separate Discord login option on this route, register
`https://volt.example.com/expeditions/auth/discord/callback`.

The standalone addresses on separate ports use separate browser origins and
require sign-in on Solarianbot. Signing out of a shared session from
Expeditions dismisses automatic sign-in in that tab.

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (Latest LTS version recommended)
- A Discord bot token (from the [Discord Developer Portal](https://discord.com/developers/applications))

### Setup

1. **Clone the repository**:
   ```bash
   git clone https://github.com/vincentskele/solarianbot.git
   cd solarianbot
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure the bot**:
   ```bash
   cp .env.example .env
   ```

4. **Run the bot**:
   ```bash
   npm start
   ```

5. **Register slash commands after adding or changing a command**:
   ```bash
   npm run deploy-commands
   ```
