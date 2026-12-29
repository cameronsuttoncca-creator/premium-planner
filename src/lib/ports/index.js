// The port guides (Step 261): what's worth knowing when you walk off the ship, and an offline map of each port.
// Everything here is general knowledge about the place, nothing about anyone's trip. `about` is [label, text].
// Maps are drawn by scripts/port-map.mjs from OpenStreetMap. Pins are [name, longitude, latitude, kind].
// Add a port here (and draw its map) and any trip that stops there gets it.

const WATER = ['Water', 'Drink bottled water, and skip the ice.']
const VAPES = ['Vapes', 'It’s illegal to bring e-cigarettes and vapes into Mexico. Leave them on the ship.']
const MEXICO = { country: 'Mexico', zone: 'America/Cancun' } // this coast is an hour ahead of Texas in winter
const gov = (place, page = 'getting-help') => ({ name: `GOV.UK, ${place}`, link: `https://www.gov.uk/foreign-travel-advice/${place.toLowerCase()}/${page}` })
const mapper = (path) => ({ name: 'CruiseMapper', link: `https://www.cruisemapper.com/ports/${path}` })

export const CHECKED = 'December 29, 2026'

export const PORTS = [
  {
    id: 'galveston',
    name: 'Galveston',
    words: /galveston/i,
    country: 'Texas',
    zone: 'America/Chicago',
    about: [
      ['Terminal 16', 'The newest cruise terminal, opened in November 2025. Drivers reach it by 14th, 16th and 17th Streets, off Harborside Drive.'],
      ['Which terminal', 'Check your cruise documents: the port has several, some a mile apart.'],
      ['Papers', 'A passport, or a birth certificate with a government photo ID, for a round trip from the U.S. Keep them on you, not in a checked bag.'],
      ['Emergency', '911'],
    ],
    pins: [
      ['Terminal 16', -94.78804, 29.31222, 'ship'],
      ['Terminal 10', -94.7827, 29.31551],
      ['Pier 19', -94.79141, 29.30989],
    ],
    sources: [
      { name: 'Port of Galveston', link: 'https://www.portofgalveston.com/?p=9945' },
      { name: 'Norwegian, travel documents', link: 'https://www.ncl.com/freestyle-cruise/cruise-travel-documents' },
    ],
  },
  {
    id: 'cozumel',
    name: 'Cozumel',
    words: /cozumel/i,
    ...MEXICO,
    about: [
      ['Your pier', 'There are three. Punta Langosta is in the middle of town. International and Puerta Maya are next to each other, about 2½ miles south. The ship’s daily program says which is yours, and a taxi driver will ask.'],
      ['Taxis', 'Agree on the fare, the currency and how many people it covers before you get in.'],
      ['Paying', 'Carry a card and some small bills.'],
      WATER,
      VAPES,
      ['Emergency', '911 for police, fire or an ambulance'],
    ],
    pins: [
      ['Punta Langosta pier', -86.95609, 20.50943, 'ship'],
      ['International pier', -86.97374, 20.47913, 'ship'],
      ['Puerta Maya pier', -86.97515, 20.47566, 'ship'],
      ['Ferry', -86.95142, 20.51255],
      ['Hospital', -86.95282, 20.50776, 'help'],
      ['Police', -86.95742, 20.50319, 'help'],
    ],
    sources: [mapper('cozumel-port-26'), gov('Mexico'), gov('Mexico', 'safety-and-security')],
  },
  {
    id: 'roatan',
    name: 'Roatán',
    words: /roat[aá]n|coxen/i,
    country: 'Honduras',
    zone: 'America/Tegucigalpa',
    about: [
      ['Your pier', 'This map is Coxen Hole, where most lines dock. Carnival and Princess use Isla Tropicale (it was Mahogany Bay), farther east.'],
      ['At the pier', 'Shops, restaurants, an ATM, a pharmacy and a taxi stand.'],
      ['Taxis', 'Agree on the price before you get in, and whether it’s one way or there and back.'],
      ['Outside the gate', 'Expect people selling tours and rides. A polite no is fine, and keep an eye on your bag.'],
      ['Water', 'Tap water isn’t generally safe. Bottled is cheap and easy to find.'],
      ['Emergency', '911 for police, fire or an ambulance'],
    ],
    pins: [
      ['Cruise pier', -86.54503, 16.31253, 'ship'],
      ['Medical center', -86.53739, 16.31412, 'help'],
      ['Pharmacy', -86.53874, 16.31933],
    ],
    sources: [mapper('roatan-island-port-29'), gov('Honduras'), gov('Honduras', 'health')],
  },
  {
    id: 'harvest-caye',
    name: 'Harvest Caye',
    words: /harvest\s*ca[yi]e?/i,
    country: 'Belize',
    zone: 'America/Belize',
    about: [
      ['Paying', 'Your ship card doesn’t work here. Bring a credit card and some U.S. dollars.'],
      ['Food and drinks', 'All extra. Your drinks package doesn’t count on the island.'],
      ['Free', 'The beach with its loungers and umbrellas, the pool, the splash pad, the wildlife exhibit and the tram.'],
      ['Getting around', 'You walk off the ship. The pier is long, and a free tram runs with set stops.'],
      ['Tours', 'Boats and trips to the mainland leave from the marina. Your ticket says where to meet.'],
      ['Emergency', '911 or 90 for police, fire or an ambulance'],
    ],
    pins: [
      ['Pier to the ship', -88.4055, 16.4742, 'ship'],
      ['Marina and tours', -88.4062, 16.47637],
      ['Shops', -88.40571, 16.47703],
      ['Pool', -88.40495, 16.47564],
      ['Splash pad', -88.40475, 16.4772],
      ['Beach', -88.40321, 16.47831],
      ['Flighthouse', -88.40361, 16.47885],
    ],
    sources: [{ name: 'EatSleepCruise (December 2025)', link: 'https://eatsleepcruise.com/harvest-caye-belize-guide/' }, gov('Belize')],
  },
  {
    id: 'costa-maya',
    name: 'Costa Maya',
    words: /costa\s*maya|mahahual/i,
    ...MEXICO,
    about: [
      ['At the port', 'Shops, restaurants and a big pool. The beaches are in Mahahual.'],
      ['Mahahual', 'The town is about 2 miles away. Taxis and shuttles are about $5 a person each way; ask the price first.'],
      ['Chacchoben ruins', 'About an hour each way by bus.'],
      ['Paying', 'Few small sellers take cards. Mahahual has ATMs.'],
      WATER,
      VAPES,
      ['Emergency', '911 for police, fire or an ambulance'],
    ],
    pins: [
      ['Pier to the ship', -87.68826, 18.73098, 'ship'],
      ['Port shops and pool', -87.6899, 18.73012],
      ['Mahahual town', -87.70707, 18.71822],
      ['Beach clubs', -87.70349, 18.72251],
    ],
    sources: [mapper('costa-maya-port-455'), { name: 'Cruzely', link: 'https://www.cruzely.com/port-guide-costa-maya-mahahual-mexico/' }, gov('Mexico')],
  },
]

/** The guide for a place typed as "Cozumel, Mexico", or null. */
export const findPort = (place) => PORTS.find((p) => p.words.test(place ?? '')) ?? null

const maps = import.meta.glob('./*.json', { import: 'default' })
/** A port's map: { box: [west, south, east, north], width, height, layers }. It comes with the app, so it opens offline. */
export const loadMap = (id) => maps[`./${id}.json`]()

/** Where a spot goes on a map, as percentages from its left and top. */
export function spotOn({ box: [w, s, e, n] }, lon, lat) {
  return { left: ((lon - w) / (e - w)) * 100, top: ((n - lat) / (n - s)) * 100 }
}
export const isOn = ({ left, top }) => left >= 0 && left <= 100 && top >= 0 && top <= 100
