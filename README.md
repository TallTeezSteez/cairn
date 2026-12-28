# Cairn

A bookmark manager and read-it-later app that runs on your own free Vercel and Neon accounts. Save a link, find it again fast, read it clean.

- Paste a link and Cairn keeps the page's text, so you can search inside it and still have it if the page disappears.
- Collections, tags, favorites, three views, and an order you can drag.
- Brings your Raindrop bookmarks in, and exports everything again as CSV or bookmarks HTML.
- One user, behind your own password. Nobody else can sign up on your copy.

## Put your own copy online

1. Fork this repo, then in Vercel choose **Add New > Project** and import it.
2. In the project, open **Storage > Create Database > Neon** (free) and connect it. That adds `DATABASE_URL`.
3. In **Settings > Environment Variables**, add `CAIRN_SECRET`: 16 or more random characters. Keep it in your password manager.
4. Redeploy, open the site, type that key once and set a password.

## Run it on a computer

```
npm install
npm run dev
```

It opens at http://localhost:5173 with a local database in `.data/`. The first-start key there is `dev-secret-dev-secret`.

Tests: `npm test`. Rules for coding agents: [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE). Built with Defuddle (MIT), linkedom (ISC), Lucide icons (ISC), React (MIT) and IBM Plex fonts ([OFL](theme/fonts/OFL.txt)).
