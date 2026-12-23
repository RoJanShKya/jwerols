#!/usr/bin/env node
// Make an existing account an admin. This is how the very first admin is
// created: nobody can become one by signing up (docs/SECURITY.md §1), so the
// person signs up as a customer first, then this runs once.
//
//   node scripts/make-admin.mjs owner@example.com            (this device's database)
//   node scripts/make-admin.mjs owner@example.com --remote   (the live database)
//
// --remote changes production data: the owner approves it first
// (docs/WORKFLOW.md §3). Later admins are made by an admin in the dashboard.
// Pass --demote to turn an admin back into a customer.
//
// It uses only what Node ships with. The email is checked strictly before it
// goes anywhere near a command, because it is placed into the SQL text.

import { spawnSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const windows = process.platform === "win32"

const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith("--")))
const [rawEmail, ...extra] = args.filter((a) => !a.startsWith("--"))
const known = new Set(["--remote", "--demote"])

function stop(text) {
  console.error(`\n${text}\n`)
  process.exit(1)
}

if (!rawEmail || extra.length || [...flags].some((f) => !known.has(f))) {
  stop(
    "Usage: node scripts/make-admin.mjs <email> [--remote] [--demote]\n" +
      "Example: node scripts/make-admin.mjs owner@example.com"
  )
}

const email = rawEmail.trim().toLowerCase()
if (!/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)) {
  stop(`"${rawEmail}" doesn't look like an email address. Check it and try again.`)
}

const role = flags.has("--demote") ? "customer" : "admin"
const where = flags.has("--remote") ? "--remote" : "--local"
const sql = `UPDATE users SET role = '${role}' WHERE email = '${email}'`

const run = spawnSync(
  "npx",
  ["wrangler", "d1", "execute", "DB", where, "--json", "--command", `"${sql}"`],
  { cwd: root, encoding: "utf8", shell: windows }
)
if (run.status !== 0) {
  stop(`The database command failed.\n${run.stderr || run.stdout}`)
}

let changes = 0
try {
  const result = JSON.parse(run.stdout)
  changes = result[0]?.meta?.changes ?? 0
} catch {
  stop(`Couldn't read the database's answer:\n${run.stdout}`)
}
if (changes === 0) {
  stop(
    `No account uses ${email}. Sign up with that email on the site first, then run this again.`
  )
}
console.log(
  `\n${email} is now ${role === "admin" ? "an admin" : "a customer"} (${
    where === "--remote" ? "live database" : "local database"
  }). They may need to sign in again.\n`
)
