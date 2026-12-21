#!/usr/bin/env node
// Set this project up on a new device and start it:
//
//   git clone https://github.com/RoJanShKya/jwerols.git
//   cd jwerols
//   pnpm bootstrap
//
// It installs the packages, creates .dev.vars (the file that keeps your
// secrets on this device only; it is never uploaded) and asks for the two
// Google sign-in values, builds the local database and starts the shop at
// http://localhost:5173. Run it again whenever you like: it only asks for
// what is still missing. Press Enter at a question to skip it (the shop works
// without Google; the "Continue with Google" button just stays hidden).
//
// It uses only what Node ships with, so it runs before anything is installed.
// Pass --no-dev to set up without starting the shop.

import { spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
process.chdir(root)

const ENV_FILE = ".dev.vars"
const EXAMPLE_FILE = ".dev.vars.example"
const startDev = !process.argv.includes("--no-dev")
const windows = process.platform === "win32"

const say = (text = "") => console.log(text)
const step = (n, text) => say(`\n[${n}/4] ${text}`)

function stop(text) {
  console.error(`\n${text}\n`)
  process.exit(1)
}

// On Windows the pnpm launcher is a .cmd file, which needs a shell.
function run(command, args) {
  return spawnSync(command, args, { stdio: "inherit", shell: windows })
}

// ---- 0. The tools it needs ------------------------------------------------

const nodeMajor = Number(process.versions.node.split(".")[0])
if (nodeMajor < 22) {
  stop(
    `Node 22 or newer is needed (this is ${process.versions.node}).\nGet it from https://nodejs.org, then run this again.`
  )
}
if (
  spawnSync("pnpm", ["--version"], { stdio: "ignore", shell: windows })
    .status !== 0
) {
  stop(
    "pnpm is needed and was not found.\nInstall it with:  npm install -g pnpm\nThen run this again."
  )
}

// ---- Questions ------------------------------------------------------------

// A terminal asks one key at a time (so a secret can be typed without showing
// on screen); piped input just supplies one line per question.
const piped = process.stdin.isTTY ? null : readPipedLines()

function readPipedLines() {
  try {
    return readFileSync(0, "utf8").split(/\r?\n/)
  } catch {
    return []
  }
}

function ask(question, { hidden = false } = {}) {
  if (piped) return Promise.resolve((piped.shift() ?? "").trim())
  return new Promise((resolve) => {
    const stdin = process.stdin
    process.stdout.write(question)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding("utf8")
    let value = ""
    const onKey = (chunk) => {
      for (const key of chunk) {
        if (key === "\u0003") {
          stdin.setRawMode(false)
          process.stdout.write("\n")
          process.exit(130)
        }
        if (key === "\r" || key === "\n") {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off("data", onKey)
          process.stdout.write("\n")
          resolve(value.trim())
          return
        }
        if (key === "\u007f" || key === "\b") {
          if (value && !hidden) process.stdout.write("\b \b")
          value = value.slice(0, -1)
        } else {
          value += key
          if (!hidden) process.stdout.write(key)
        }
      }
    }
    stdin.on("data", onKey)
  })
}

// ---- 1. Packages ----------------------------------------------------------

step(1, "Installing packages (pnpm install)")
if (run("pnpm", ["install"]).status !== 0) {
  stop(
    "pnpm install failed. Read the message above, fix it, and run this again."
  )
}

// ---- 2. Secrets file ------------------------------------------------------

step(2, `Your secrets file (${ENV_FILE}, kept on this device only)`)
if (!existsSync(ENV_FILE)) {
  if (!existsSync(EXAMPLE_FILE)) stop(`${EXAMPLE_FILE} is missing.`)
  copyFileSync(EXAMPLE_FILE, ENV_FILE)
  say(`Created ${ENV_FILE} from ${EXAMPLE_FILE}.`)
}
let env = readFileSync(ENV_FILE, "utf8").replace(/\r\n/g, "\n")

function valueOf(key) {
  const found = env.match(new RegExp(`^${key}=(.*)$`, "m"))
  return (found?.[1] ?? "").trim().replace(/^["']|["']$/g, "")
}
function setValue(key, value) {
  const line = new RegExp(`^${key}=.*$`, "m")
  env = line.test(env)
    ? env.replace(line, () => `${key}=${value}`)
    : `${env.replace(/\n*$/, "\n")}${key}=${value}\n`
}

const needed = [
  {
    key: "GOOGLE_CLIENT_ID",
    label: "Google client ID",
    hidden: false,
    looksRight: (value) => value.endsWith(".apps.googleusercontent.com"),
    shape: "end in .apps.googleusercontent.com",
  },
  {
    key: "GOOGLE_CLIENT_SECRET",
    label: "Google client secret",
    hidden: true,
    looksRight: (value) => value.startsWith("GOCSPX-"),
    shape: "start with GOCSPX-",
  },
]

const missing = needed.filter(({ key }) => !valueOf(key))
if (missing.length > 0) {
  say(
    "Paste your Google sign-in values (Google Cloud, APIs & Services, Credentials),\nor press Enter to skip. The secret is not shown while you type."
  )
}
for (const { key, label, hidden, looksRight, shape } of missing) {
  const answer = await ask(`  ${label}: `, { hidden })
  if (!answer) continue
  setValue(key, answer)
  if (!looksRight(answer)) {
    say(`  Saved, but that does not look like a ${label} (it should ${shape}).`)
  }
}
if (!valueOf("ENVIRONMENT")) setValue("ENVIRONMENT", "development")

writeFileSync(ENV_FILE, env)
if (!windows) chmodSync(ENV_FILE, 0o600)
const googleOn = needed.every(({ key }) => valueOf(key))
say(
  googleOn
    ? "Google sign-in values are in place."
    : `Google sign-in is off for now. To turn it on later, put the two values in ${ENV_FILE} (or run this again).`
)

// ---- 3. Local database ----------------------------------------------------

step(3, "Building the local database (pnpm db:migrate:local)")
if (run("pnpm", ["db:migrate:local"]).status !== 0) {
  stop("The database setup failed. Read the message above and run this again.")
}

// ---- 4. Start -------------------------------------------------------------

step(4, startDev ? "Starting the shop" : "Done")
if (!startDev) {
  say("Everything is ready. Start the shop with:  pnpm dev")
} else {
  say(
    "Open http://localhost:5173 (use localhost, not 127.0.0.1). Ctrl+C stops it.\n"
  )
  process.exit(run("pnpm", ["dev"]).status ?? 0)
}
