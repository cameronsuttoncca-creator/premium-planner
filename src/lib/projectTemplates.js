// Step 290: ready-made projects for jobs that come up now and then. Each is a list of sessions with steps and a rough
// time, and no days. They're general on purpose; change them once they're in your planner. (Your own version of one can
// come in from a file: projectFile.js.)

const S = (title, minutes, ...steps) => ({ title, minutes, steps })

export const PROJECT_TEMPLATES = [
  {
    id: 'bedroom',
    label: 'Bedroom',
    name: 'Bedroom reset',
    description: 'A clean, organized room where everything has a home',
    sessions: [
      S('Trash, dishes and laundry', 45, 'Fill a bag with trash and recycling', 'Take dishes and food to the kitchen', 'Put dirty clothes in the hamper', 'Clear a path from the door to the bed', 'Take the bags out'),
      S('Clothes', 90, 'Put all the clothes on the bed', 'Sort: keep, off-season, donate, sell', 'Hang or fold what you keep', 'Bag the donations', 'Set the off-season clothes aside to store'),
      S('Drawers, shoes and bags', 75, 'Empty one drawer at a time', 'Match pairs and let go of worn-out ones', 'Give each drawer one kind of thing', 'Line up the shoes you wear', 'Gather bags in one place'),
      S('Tops of furniture', 45, 'Clear every surface', 'Wipe them down', 'Put back only what you use there', 'Group small things in a tray or box'),
      S('Under the bed and the floor', 45, 'Pull everything out', 'Sort: keep, move to another room, donate, trash', 'Vacuum underneath', 'Put back only flat things you chose to keep there'),
      S('Mystery boxes', 75, 'Open one box at a time', 'Sort: keep, move to another room, donate, trash', 'Put maybes in one box with today’s date on it', 'Flatten the empty boxes'),
      S('Desk, electronics and papers', 75, 'Test cables and label the ones you keep', 'Set old electronics aside to recycle', 'Sort papers: act on, file, shred', 'Clear the desk down to what you use'),
      S('Books and keepsakes', 60, 'Choose the books to keep', 'Choose the keepsakes that mean the most', 'Pack them so the weight is easy to lift', 'Label what’s inside'),
      S('Set up the storage', 60, 'Give each container one purpose', 'Pack it, heaviest at the bottom', 'Label two sides', 'Put the ones you open most on top'),
      S('Deep clean', 90, 'Dust from the top down', 'Wipe doors, handles and switches', 'Clean the windows and mirror', 'Wash the bedding', 'Vacuum the edges, then the floor', 'Take the donations out'),
    ],
  },
  {
    id: 'closet',
    label: 'Closet',
    name: 'Closet organizing',
    description: 'Only clothes you wear, easy to see and reach',
    sessions: [
      S('Empty and sort', 90, 'Take everything out', 'Sort: keep, off-season, donate, sell', 'Try on anything you’re unsure about', 'Bag what’s leaving'),
      S('Shoes, bags and accessories', 45, 'Match pairs and check for wear', 'Keep the bags you use', 'Group belts, hats and scarves'),
      S('Clean and put back', 60, 'Wipe the shelves and vacuum the floor', 'Hang by type', 'Put everyday things at eye level', 'Store off-season clothes up high'),
      S('Donate and sell', 45, 'Drop off the donations', 'Take photos of what you’re selling', 'Pick a day to donate whatever doesn’t sell'),
    ],
  },
  {
    id: 'garage',
    label: 'Garage',
    name: 'Garage clear-out',
    description: 'Room to move, and every tool easy to find',
    sessions: [
      S('Trash and recycling', 60, 'Bag the trash', 'Flatten boxes', 'Set old paint and chemicals aside for proper disposal', 'Clear a path through'),
      S('Tools and hardware', 90, 'Put all the tools together', 'Set duplicates and broken ones aside', 'Sort screws and nails into jars or boxes', 'Hang or box what you keep'),
      S('Sports, garden and seasonal', 75, 'Group by kind', 'Check what still works and fits', 'Set donations aside'),
      S('Boxes', 90, 'Open one box at a time', 'Sort: keep, move, donate, trash', 'Label what stays'),
      S('Zones and shelves', 75, 'Give each wall one purpose', 'Get boxes off the floor', 'Put heavy things low', 'Sweep the floor'),
    ],
  },
  {
    id: 'paperwork',
    label: 'Paperwork',
    name: 'Paperwork sort',
    description: 'One place for every paper, and nothing you don’t need',
    sessions: [
      S('Gather and first sort', 45, 'Bring all the papers to one table', 'Recycle junk mail and envelopes', 'Sort: act on, file, shred'),
      S('Act on', 45, 'Pay, answer or call for each one', 'Add a date to your planner for the rest'),
      S('Set up the files', 60, 'Make a folder for home, money, health, car and school', 'File what you keep', 'Put IDs and certificates somewhere safe'),
      S('Shred and scan', 45, 'Shred anything with account numbers', 'Scan what you want a copy of', 'Turn on paperless statements'),
    ],
  },
  {
    id: 'storage',
    label: 'Storage area',
    name: 'Storage area clean-out',
    description: 'Know what’s in there, and where',
    sessions: [
      S('Pull it all out', 60, 'Take everything out', 'Bag obvious trash', 'Group what’s left by kind'),
      S('Decide', 90, 'Sort: keep, donate, sell, trash', 'Check for damp or damage', 'Put maybes in one box with today’s date on it'),
      S('Pack and label', 60, 'One purpose for each container', 'Label two sides', 'Keep a list of what’s inside'),
      S('Put it back', 45, 'Sweep and wipe the shelves', 'Heavy things low, rarely used things at the back', 'Take away what’s leaving'),
    ],
  },
  {
    id: 'desk',
    label: 'Desk',
    name: 'Desk reorganizing',
    description: 'A clear desk with what you need in reach',
    sessions: [
      S('Clear the top', 30, 'Take everything off', 'Wipe it down', 'Put back only what you use every day'),
      S('Drawers and supplies', 45, 'Empty each drawer', 'Test the pens', 'Give each drawer one kind of thing'),
      S('Cables and electronics', 45, 'Unplug what you don’t use', 'Label and tie the cables', 'Set old electronics aside to recycle'),
    ],
  },
  {
    id: 'seasonal',
    label: 'Seasonal clean',
    name: 'Seasonal clean',
    description: 'The jobs that only come up a few times a year',
    sessions: [
      S('Swap the season’s things', 60, 'Change over clothes and bedding', 'Donate what you didn’t wear', 'Store the last season’s things clean'),
      S('Windows and dusting', 75, 'Dust fans, vents and light fittings', 'Wash the windows inside', 'Wash or vacuum the curtains'),
      S('Kitchen deep clean', 90, 'Clear out the fridge and pantry', 'Clean the oven and microwave', 'Wipe cupboard doors'),
      S('Floors and behind things', 75, 'Move the furniture and vacuum behind it', 'Clean the baseboards', 'Treat stains'),
      S('Quick checks', 30, 'Test the smoke alarms', 'Change the air filter', 'Throw out expired medicine safely'),
    ],
  },
]
