// Long journeys: real roads driven stage by stage. Only the stage you are on is ever in memory.
import { store } from './profile.js';
export const TRIPS = [
  { id: 'lahaul', name: 'Sundernagar to Lahaul', sub: 'Up the Beas through Mandi, Kullu and Manali, then under the Rohtang by the Atal Tunnel', s: [['sundernagar', 'town'], ['sundernagar', 'nerchowk'], ['mandi', 'town'], ['mandi', 'pandoh'], ['kullu', 'town'], ['manali', 'solang'], ['atal', 'tunnel']] },
  { id: 'spiti', name: 'Manali to Spiti and Kinnaur', sub: 'Rohtang La, Kunzum La, Chandratal, Kaza, Tabo and Nako', s: [['manali', 'gulaba'], ['rohtang', 'marhi'], ['rohtang', 'koksar'], ['rohtang', 'gramphu'], ['chandratal', 'kunzum'], ['chandratal', 'lake'], ['spiti', 'key'], ['spiti', 'chicham'], ['tabo', 'tabo'], ['nako', 'malling'], ['nako', 'khab']] },
  { id: 'kalpa', name: 'Shimla to Kalpa and Chitkul', sub: 'The Hindustan-Tibet road: Kufri, Sarahan, the Taranda cliffs, Kalpa and the last village', s: [['shimla', 'kufri'], ['sarahan', 'sarahan'], ['sarahan', 'taranda'], ['kinnaur', 'kalpa'], ['kinnaur', 'roghi'], ['chitkul', 'chitkul']] },
  { id: 'parvati', name: 'Parvati valley', sub: 'Bhuntar, Kasol, Manikaran, Barshaini and Tosh', s: [['kullu', 'parvati'], ['kasol', 'kasol'], ['kasol', 'barshaini'], ['kasol', 'tosh']] },
  { id: 'dham', name: 'Garhwal high road', sub: 'Mussoorie, Sonprayag, Chopta, Auli, Badrinath and Mana', s: [['mussoorie', 'dehradun'], ['kedarnath', 'sonprayag'], ['chopta', 'road'], ['chopta', 'mandal'], ['auli', 'auli'], ['mana', 'badri'], ['mana', 'mana']] },
  { id: 'kumaon', name: 'Kumaon hills', sub: 'Nainital, Bhimtal, Sattal and over Kalamuni to Munsiyari', s: [['nainital', 'nainital'], ['nainital', 'bhimtal'], ['nainital', 'sattal'], ['munsiyari', 'kalamuni'], ['munsiyari', 'munsiyari'], ['munsiyari', 'madkot']] }];
export const tripAt = (id) => Math.min(store.get('trip.' + id, 0), TRIPS.find((t) => t.id === id).s.length);
export const tripSet = (id, n) => store.set('trip.' + id, n);
/** Put the next stage in the browser cache while the driver reads the result. */
export const preload = (map) => { for (const f of ['map.json', 'height.bin', 'far.bin', 'cover.bin', 'farcover.bin', 'buildings.bin', 'sat.jpg']) fetch(`./maps/${map}/${f}`).then((r) => r.blob()).catch(() => {}); };
