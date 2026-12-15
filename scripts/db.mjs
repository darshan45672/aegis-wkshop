// AEGIS database control: runs PostgreSQL in a Podman container.
//   node scripts/db.mjs up      start (or create) the container and wait until it is ready
//   node scripts/db.mjs down    stop the container (data is kept)
//   node scripts/db.mjs reset   delete the container AND its data volume
//   node scripts/db.mjs status  show the container
import { spawnSync } from 'node:child_process'

const NAME = 'aegis-db'
const VOLUME = 'aegis-pgdata'
const IMAGE = 'docker.io/library/postgres:17-alpine'
const PORT = process.env.AEGIS_DB_PORT ?? '5432'

const podman = (args, inherit = false) =>
  spawnSync('podman', args, { encoding: 'utf8', stdio: inherit ? 'inherit' : 'pipe' })
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

function ensurePodman() {
  const r = podman(['info'])
  if (r.error || r.status !== 0) {
    console.error('✗ Podman is not reachable. Start it with:  podman machine start')
    process.exit(1)
  }
}

function up() {
  ensurePodman()
  const exists = podman(['container', 'exists', NAME]).status === 0
  if (exists) {
    podman(['start', NAME], true)
  } else {
    console.log(`→ creating ${NAME} from ${IMAGE}`)
    const r = podman([
      'run', '-d', '--name', NAME,
      '-e', 'POSTGRES_USER=aegis', '-e', 'POSTGRES_PASSWORD=aegis', '-e', 'POSTGRES_DB=aegis',
      '-p', `${PORT}:5432`,
      '-v', `${VOLUME}:/var/lib/postgresql/data`,
      IMAGE,
    ], true)
    if (r.status !== 0) process.exit(r.status ?? 1)
  }
  process.stdout.write('→ waiting for PostgreSQL ')
  for (let i = 0; i < 60; i++) {
    if (podman(['exec', NAME, 'pg_isready', '-U', 'aegis', '-d', 'aegis']).status === 0) {
      console.log(`\n✓ AEGIS vault is up on localhost:${PORT}`)
      return
    }
    process.stdout.write('.')
    sleep(1000)
  }
  console.error('\n✗ PostgreSQL did not become ready in 60 s. Check:  podman logs aegis-db')
  process.exit(1)
}

function down() {
  ensurePodman()
  podman(['stop', NAME], true)
}

function reset() {
  ensurePodman()
  podman(['rm', '-f', NAME], true)
  podman(['volume', 'rm', '-f', VOLUME], true)
  console.log('✓ container and data removed. Run  npm run setup  to start fresh.')
}

function status() {
  ensurePodman()
  podman(['ps', '-a', '--filter', `name=${NAME}`], true)
}

const commands = { up, down, reset, status }
const cmd = process.argv[2]
if (!commands[cmd]) {
  console.log('usage: node scripts/db.mjs <up|down|reset|status>')
  process.exit(1)
}
commands[cmd]()
