// Makes the two files behind Travel's Map (Step 289): the world's outlines and the list of towns with their places.
// They come with the app, so the map works with no signal and nothing about your trips is looked up anywhere.
//
//   mkdir /tmp/atlas && cd /tmp/atlas
//   npm install world-atlas@2 us-atlas@3 topojson-client@3 topojson-server@3 topojson-simplify@3
//   curl -O https://download.geonames.org/export/dump/cities1000.zip && unzip cities1000.zip
//   curl -O https://download.geonames.org/export/dump/countryInfo.txt
//   node <planner>/scripts/atlas-map.mjs /tmp/atlas
//
// Outlines: Natural Earth (public domain), by way of world-atlas and us-atlas (ISC). Towns: GeoNames (CC BY 4.0).

import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'

const from = process.argv[2]
const need = createRequire(`${from}/x.js`)
const { feature } = need('topojson-client')
const { topology } = need('topojson-server')
const { presimplify, simplify, sphericalTriangleArea } = need('topojson-simplify')
const out = new URL('../src/lib/atlas/', import.meta.url)

// Natural Earth shortens some names.
const FULL = {
  'Antigua and Barb.': 'Antigua and Barbuda', 'Bosnia and Herz.': 'Bosnia and Herzegovina', 'Br. Indian Ocean Ter.': 'British Indian Ocean Territory', 'British Virgin Is.': 'British Virgin Islands',
  'Cayman Is.': 'Cayman Islands', 'Central African Rep.': 'Central African Republic', 'Cook Is.': 'Cook Islands', "Côte d'Ivoire": 'Ivory Coast', 'Dem. Rep. Congo': 'Democratic Republic of the Congo',
  'Dominican Rep.': 'Dominican Republic', 'Eq. Guinea': 'Equatorial Guinea', 'Faeroe Is.': 'Faroe Islands', 'Falkland Is.': 'Falkland Islands', 'Fr. Polynesia': 'French Polynesia', 'Fr. S. Antarctic Lands': 'French Southern Lands',
  'Heard I. and McDonald Is.': 'Heard Island', Macedonia: 'North Macedonia', 'Marshall Is.': 'Marshall Islands', 'N. Cyprus': 'Northern Cyprus', 'N. Mariana Is.': 'Northern Mariana Islands', 'Pitcairn Is.': 'Pitcairn Islands',
  'S. Geo. and the Is.': 'South Georgia', 'S. Sudan': 'South Sudan', 'Solomon Is.': 'Solomon Islands', 'St. Kitts and Nevis': 'Saint Kitts and Nevis', 'St. Pierre and Miquelon': 'Saint Pierre and Miquelon',
  'St. Vin. and Gren.': 'Saint Vincent and the Grenadines', 'St-Barthélemy': 'Saint Barthelemy', 'St-Martin': 'Saint Martin', 'Turks and Caicos Is.': 'Turks and Caicos Islands', 'U.S. Virgin Is.': 'U.S. Virgin Islands',
  'United States of America': 'United States', 'W. Sahara': 'Western Sahara', 'Wallis and Futuna Is.': 'Wallis and Futuna', eSwatini: 'Eswatini', Curaçao: 'Curacao',
}
const named = (topo, key) => ({ type: 'FeatureCollection', features: feature(topo, topo.objects[key]).features.map((f) => ({ type: 'Feature', properties: { n: FULL[f.properties.name] ?? f.properties.name }, geometry: f.geometry })) })

const countries = named(need('world-atlas/countries-50m.json'), 'countries')
const states = named(need('us-atlas/states-10m.json'), 'states')
const OUTSIDE = ['Puerto Rico', 'Guam', 'American Samoa', 'United States Virgin Islands', 'Commonwealth of the Northern Mariana Islands']
states.features = states.features.filter((f) => !OUTSIDE.includes(f.properties.n))

/** Fewer corners, but no island goes missing: what would vanish keeps its shape. */
function lighter(objects, smallest, grid) {
  const topo = presimplify(topology(objects, grid), sphericalTriangleArea)
  const light = simplify(topo, smallest)
  // Little closed rings that fell flat keep their own corners.
  light.arcs = light.arcs.map((a, i) => (a.length < 4 && topo.arcs[i].length >= 4 && same(topo.arcs[i]) ? topo.arcs[i].map(([x, y]) => [x, y]) : a))
  return topology(Object.fromEntries(Object.keys(objects).map((k) => [k, feature(light, light.objects[k])])), grid)
}
const same = (a) => a[0][0] === a.at(-1)[0] && a[0][1] === a.at(-1)[1]
const world = lighter({ countries, states }, Number(process.argv[3] ?? 4e-7), 1e5)
delete world.bbox

// Towns: the bigger ones everywhere, smaller ones in the United States, and nearly all of them on holiday islands and small countries.
const SMALL = new Set('BS TC KY JM BB AW CW BQ SX MF GP MQ LC VC GD DM AG KN VG VI PR DO CU BZ HN CR PA MX BM IS GI MC SM MT AD LI FO GL MV SC MU FJ PF WS TO VU GU MP PW FM AS BL AI MS TT'.split(' '))
const towns = {}
const lines = readFileSync(`${from}/cities1000.txt`, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'))
lines.sort((a, b) => b[14] - a[14])
let kept = 0
for (const [, name, , , lat, lon, , code, country, , region, , , , people] of lines) {
  const least = country === 'US' ? 9000 : country === 'MX' ? 40000 : SMALL.has(country) ? 2500 : 120000
  if (code === 'PPLX' || (Number(people) < least && code !== 'PPLC')) continue // (a PPLX is only a part of a town)
  const where = country === 'US' ? `US-${region}` : country
  const list = (towns[where] ??= [])
  if (list.some((t) => t.startsWith(`${name}|`))) continue
  list.push(`${name}|${Math.round(lon * 100)}|${Math.round(lat * 100)}`)
  kept += 1
}
const byNumber = Object.fromEntries(need('world-atlas/countries-50m.json').objects.countries.geometries.map((g) => [g.id, FULL[g.properties.name] ?? g.properties.name])) // the same names as the outlines
const nation = Object.fromEntries(readFileSync(`${from}/countryInfo.txt`, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t')).map((c) => [c[0], byNumber[c[2]] ?? c[4]]))
const names = Object.fromEntries([...new Set(Object.keys(towns).map((k) => k.slice(0, 2)))].map((c) => [c, nation[c]]))
const file = { names, towns: Object.fromEntries(Object.entries(towns).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v.join(';')])) }

for (const [name, data] of [['world', world], ['towns', file]]) {
  const text = JSON.stringify(data)
  writeFileSync(new URL(`${name}.json`, out), `${text}\n`)
  console.log(name, Math.round(text.length / 1024), 'KB,', Math.round(gzipSync(text).length / 1024), 'KB sent')
}
console.log(kept, 'towns;', world.objects.countries.geometries.length, 'countries;', world.objects.states.geometries.length, 'states;', world.arcs.reduce((n, a) => n + a.length, 0), 'corners')
