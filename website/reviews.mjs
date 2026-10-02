// Check and approve reviews sent from the homepage. Nothing is shown on the website until it is approved.
//   node reviews.mjs              list reviews waiting to be checked
//   node reviews.mjs approve 3    show review 3 on the homepage
//   node reviews.mjs hide 3       take review 3 off the homepage
//   node reviews.mjs delete 3     delete review 3
//   node reviews.mjs all          list every review
import { execSync as execFileSync } from 'node:child_process'

const [command = 'pending', id] = process.argv.slice(2)
const sql = query => {
  // Through the shell (npx is a .cmd file on Windows), so the query is quoted as one argument.
  const output = execFileSync(`npx wrangler d1 execute verseluma-registrations --remote --json --command "${query.replace(/"/g, '\\"')}"`, { encoding: 'utf8', shell: true })
  return JSON.parse(output)[0]?.results || []
}
const number = Number(id)
if (['approve', 'hide', 'delete'].includes(command) && !Number.isInteger(number)) {
  console.error(`Give the review number, e.g. node reviews.mjs ${command} 3`)
  process.exit(1)
}
if (command === 'approve') sql(`UPDATE reviews SET approved = 1 WHERE id = ${number}`)
if (command === 'hide') sql(`UPDATE reviews SET approved = 0 WHERE id = ${number}`)
if (command === 'delete') sql(`DELETE FROM reviews WHERE id = ${number}`)
if (['approve', 'hide', 'delete'].includes(command)) console.log(`Review ${number}: ${command === 'approve' ? 'now shown on the homepage' : command === 'hide' ? 'hidden' : 'deleted'}.`)

const rows = sql(`SELECT id, approved, rating, name, role, church, country, email, body, created_at FROM reviews ${command === 'all' ? '' : 'WHERE approved = 0'} ORDER BY created_at DESC`)
if (!rows.length) console.log(command === 'all' ? 'No reviews yet.' : 'No reviews waiting to be checked.')
for (const row of rows) {
  console.log(`\n#${row.id}  ${'★'.repeat(row.rating)}${'☆'.repeat(5 - row.rating)}  ${row.approved ? 'SHOWN' : 'waiting'}  ${row.created_at}`)
  console.log(`${row.name}${row.role ? `, ${row.role}` : ''} — ${row.church}${row.country ? `, ${row.country}` : ''}${row.email ? `  <${row.email}>` : ''}`)
  console.log(`“${row.body}”`)
}
