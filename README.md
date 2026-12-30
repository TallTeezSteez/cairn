# Cairn

Cairn saves bookmarks and searchable copies of articles in a personal reading library.

- Save a link and keep a readable copy of the page.
- Find an article by a phrase inside it.
- Group links with collections and tags.
- Mark favorites and set aside articles to read later.

![Cairn with sample data](docs/showcase/1.jpg)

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
