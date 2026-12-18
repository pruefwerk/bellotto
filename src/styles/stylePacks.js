// Explicit opt-in module. No viewer or package root imports these palettes.
import { defineStyle } from './drawing.js'
export const indigo = defineStyle({
  name: 'indigo',
  base: 'ink',
  palette: {
    paper: '#fffef6',
    ink: '#19355b',
    metal: '#19355b',
    glass: '#d0e3ef',
    roof: '#dfedf6',
    accent: '#96512d',
  },
  materials: { roof: 'hatch', wood: 'stipple', glass: 'solid', floor: 'solid' },
  outlines: { exterior: 2, interior: 1.15, furniture: 0.82 },
})
export const orchard = defineStyle({
  name: 'orchard',
  base: 'storybook',
  palette: {
    ink: '#413235',
    paper: '#fff5ed',
    roof: '#59787e',
    wall: '#ffe4d5',
    leaf: '#d97889',
    ground: '#d8dea9',
    wood: '#96563e',
    fabric: '#cd7360',
    floor: '#efc997',
  },
  materials: { roof: 'shingles', floor: 'grain', wood: 'solid' },
})
