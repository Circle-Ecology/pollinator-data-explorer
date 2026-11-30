// General ID Encyclopedia: the pages and their wording, as in Circle Ecology's
// report_v04. Staff can reword a subtitle or panel here. The order is the
// report's: bees, then wasps. Every figure comes from /data/dashboard.json.

const bee = (generalId, family, commonName, plug) => ({ generalId, type: 'Bee', family, commonName, plug })
const wasp = (generalId, family, commonName, plug) => ({ generalId, type: 'Wasp', family, commonName, plug })

export const GENUS_PAGES = [
  bee('Hylaeus', 'Colletidae', 'Masked bee', 'Silk'),
  bee('Anthidium', 'Megachilidae', 'Carder bee', 'Plant fuzz (loose debris)'),
  bee('Dianthidium', 'Megachilidae', 'Pebble bee', 'Yellow/dark resin with debris (pebbles)'),
  bee('Ashmeadiella', 'Megachilidae', 'Leafcutting bee', 'Chewed vegetation (mid season Ashmeadiella)'),
  bee('Heriades', 'Megachilidae', 'Resin bee', 'Yellow/dark resin (occasional bits of debris)'),
  bee('Hoplitis', 'Megachilidae', 'Mason bee', 'Chewed vegetation often with pebbles'),
  bee('Megachile (Chelostomoides)', 'Megachilidae', 'Leafcutting bee', 'Chewed vegetation (technically over resin)'),
  bee('Megachile (Eutricharaea)', 'Megachilidae', 'Leafcutting bee', 'Whole leaf pieces (overlapping)'),
  bee('Megachile (multiple)', 'Megachilidae', 'Leafcutting bee', 'Whole leaf pieces'),
  bee('Megachile (Sayapis)', 'Megachilidae', 'Leafcutting bee', 'Chewed vegetation with dirt'),
  bee('Osmia (mud)', 'Megachilidae', 'Mason bee', 'Mud (chunky, early season)'),
  bee('Osmia (vegetation)', 'Megachilidae', 'Mason bee', 'Chewed vegetation (early season Osmia)'),
  wasp('Eumeninae', 'Vespidae', 'Potter wasp', 'Mud (sand, smooth, flat, or globby)'),
  wasp('Isodontia', 'Sphecidae', 'Grass carrying wasp', 'Grass'),
  wasp('Passaloecus or Psenulus', 'Crabronidae', 'Aphid wasp', 'Light resin often with debris'),
  wasp('Solierella', 'Crabronidae', 'Crabronid wasp', 'Loose bits of debris'),
  wasp('Spilomena', 'Crabronidae', 'Aphid wasp', 'Whatever is local'),
  wasp('Trypoxylon', 'Crabronidae', 'Mud dauber wasp', 'Mud (chunky, later in the season)'),
]

// Panels in reading order. `unit` follows each level's label.
export const GENUS_PANELS = [
  { key: 'plugDepth', title: 'Plug Depth (End of Season)' },
  { key: 'direction', title: 'Log/Snag Direction' },
  { key: 'age', title: 'Log/Snag Age' },
  { key: 'cwd', title: 'Coarse Woody Debris Type' },
  { key: 'substrate', title: 'Substrate Type' },
  { key: 'diameter', title: 'Tunnel Diameter', unit: ' in' },
]

// Pages with fewer nests than this are marked as a small sample.
export const SMALL_SAMPLE_BELOW = 10
