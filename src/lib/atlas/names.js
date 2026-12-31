// How places' names are compared on Travel's Map (Step 289).

const US = 'United States'
/** A name as it's compared: "St. John’s & the Bay" → "saint johns and the bay". */
export const plainName = (v) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘.]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\bst\b/g, 'saint')
    .replace(/^the /, '')

const ALSO = {
  us: US, usa: US, 'united states of america': US, america: US, uk: 'United Kingdom', 'great britain': 'United Kingdom', britain: 'United Kingdom', england: 'United Kingdom', scotland: 'United Kingdom', wales: 'United Kingdom', 'northern ireland': 'United Kingdom',
  'czech republic': 'Czechia', holland: 'Netherlands', turkiye: 'Turkey', burma: 'Myanmar', 'cote divoire': 'Ivory Coast', 'cabo verde': 'Cape Verde', swaziland: 'Eswatini', uae: 'United Arab Emirates', drc: 'Democratic Republic of the Congo', 'republic of the congo': 'Congo', 'east timor': 'Timor-Leste', 'vatican city': 'Vatican', 'holy see': 'Vatican',
  'turks and caicos': 'Turks and Caicos Islands', 'us virgin islands': 'U.S. Virgin Islands', usvi: 'U.S. Virgin Islands', bvi: 'British Virgin Islands', bonaire: 'Caribbean Netherlands', 'south korea': 'South Korea', korea: 'South Korea',
}
/** A country as the planner writes it ("The Bahamas", "USA") → one name for it. */
export const countryKey = (name) => plainName(ALSO[plainName(name)] ?? name)
export const isUS = (name) => countryKey(name) === 'united states'
