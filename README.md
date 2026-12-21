# my-app

## On a new device

You need [Node 22 or newer](https://nodejs.org) and pnpm (`npm install -g pnpm`). Then:

```bash
git clone https://github.com/RoJanShKya/jwerols.git
cd jwerols
pnpm bootstrap
```

`pnpm bootstrap` installs the packages, creates `.dev.vars` and asks for your two
Google sign-in values (the secret is not shown as you type; press Enter to skip
and the shop works without Google), builds the local database and starts the
shop at http://localhost:5173. Run it again any time: it only asks for what is
still missing. Use `pnpm bootstrap --no-dev` to set up without starting.

`.dev.vars` holds secrets, so it is never uploaded to GitHub; each device has
its own. Everyday commands are in `CLAUDE.md`.

## Every day

```bash
pnpm dev
```

See `CLAUDE.md` for the project rules and `docs/GUIDE.md` for the product, architecture and setup.
