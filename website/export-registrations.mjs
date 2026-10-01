// Saves every church registration as a spreadsheet: registrations.csv (opens in Excel or Google Sheets).
//   node export-registrations.mjs
// Uses your Cloudflare sign-in from `npx wrangler login`. The file holds people's details: keep it private.
import { execSync } from 'node:child_process'
import fs from 'node:fs'

const query = 'SELECT id, created_at, church, contact_name, email, phone, country, city, size, heard_from, wants_news FROM registrations ORDER BY id'
const output = execSync(`npx wrangler d1 execute verseluma-registrations --remote --json --command "${query}"`, { encoding: 'utf8' })
const rows = JSON.parse(output.slice(output.indexOf('[')))[0].results
const columns = ['id', 'created_at', 'church', 'contact_name', 'email', 'phone', 'country', 'city', 'size', 'heard_from', 'wants_news']
const cell = value => {
  const text = String(value ?? '')
  // Quote every cell, and stop spreadsheet apps treating text that starts with = + - @ as a formula.
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
}
const csv = [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\r\n')
fs.writeFileSync('registrations.csv', '﻿' + csv)
console.log(`Saved ${rows.length} registration${rows.length === 1 ? '' : 's'} to registrations.csv`)
