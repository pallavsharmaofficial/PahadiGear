export const MAPS = [
  ['rohtang', 'Rohtang La', 'Himachal', 'Hairpins, nalas and the broken Gramphu road'], ['spiti', 'Kaza, Key & Kibber', 'Himachal', 'Spiti cold desert, Chicham bridge, world-high villages'], ['chandratal', 'Kunzum & Chandratal', 'Himachal', 'Batal to Kunzum La and the moon lake track'], ['sach', 'Sach Pass', 'Himachal', 'Chamba to Killar, the roughest road in Himachal'], ['jalori', 'Jalori Pass', 'Himachal', 'Steep forest climb and the Serolsar trail'],
  ['chopta', 'Chopta & Tungnath', 'Uttarakhand', 'Meadows, deodar and the highest Shiva temple'], ['mana', 'Badrinath & Mana', 'Uttarakhand', 'The first village and the Mana Pass track'], ['harkidun', 'Sankri & Har Ki Dun', 'Uttarakhand', 'Taluka track, Kedarkantha and Gangwar trails'],
].map(([id, name, state, sub]) => ({ id, name, state, sub }));
export const ROUTES = {}; // filled from public/maps/index.json
export const KIND = { road: 'Hill road', offroad: 'Broken track', trek: 'Trek trail, 4L' };
