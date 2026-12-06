# SolarianBot

SolarianBot is a Discord bot designed by RoboDAO for RoboDAO, aiming to provide robust tools for interacting with the Solarians NFT collection. Commands can be called with a prefix defined in .env or with / .

## Features

Currently implemented:
- Responds to `ping` with `Pong!` to confirm the bot is online.
- Responds to `random` with a random Solarian GIF.
- Responds to `view <MINT #>` with the Solarian's GIF and metadata.
- Responds to `randomattibute` with a random attribute and an example of a Solarian with the attribute.
- Responds to `rank <rank #>` to display info about a particularly ranked Solarian.
- Responds to `/floor` with the lowest-priced active Solarian listing. The optional
  `trait` field autocompletes Titles first, followed by traits grouped by category.
- Provides a web character picker for the Solarians in your linked wallet.

## Solarian Expeditions

Volt administrators see **Command Center** in the game menu when signed in with
Volt (including shared Volt sessions). **Chat Control** sets the default Comms
channel and hides channels in Expeditions only; it does not delete or hide rooms
in Volt. Admin permissions are checked with Volt on every control request.
Direct Discord logins must connect with Volt to access these controls.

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
