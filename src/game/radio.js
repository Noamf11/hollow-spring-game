// The company's dive radio: the contact's lines after you leave the van. Pure logic, no three.js.
//
// Each line: { id, when: condition (src/game/quests.js), text }. Lines come in this order, one
// at a time: the first line whose condition holds and that has not played yet is due. Playing it
// sets the flag `radio.<id>`. The air stations are the dive's real ones (src/game/story/flags.js
// station(n): 1 by the van, 2 in the Great Hall, 3 in the Kursaal, 4 to 6 in the Deep).
import { check } from './quests.js';
import { station } from './story/flags.js';
import { KURSAAL as KF, DEEP_FINDS } from './finds.js';

const found = (id) => id;
const sent = (id) => id + '.sent';

export const RADIO = [
  { id: 'check', when: station(1), text: 'Dutoit here. Radio check. You hear me? Good. Air station one is set. The Great Hall is behind the van, its north door is open. The easy part, and it pays well.' },
  { id: 'hallDark', when: { all: [station(1), { visited: 'greatHall' }, { not: 'greatHall.lampsOn' }] }, text: 'You are in? It will be dark in there. There is a switch by the door, I am told. Electricians loved doors.' },
  { id: 'hallLit', when: { done: 'greatHall.lamps' }, text: 'Light, good. Now the list: the 1926 swimming cup, the spa medal, the bronze nymph. The basket floats by your air station. Fill it, send it up.' },
  { id: 'hallFirst', when: { any: [found('find.greatHall.swimCup'), found('find.greatHall.spaMedal'), found('find.greatHall.bronzeNymph')] }, text: 'You found something? Put it in the basket and send it up. Do not hold it. Nobody pays for what is still in your hands.' },
  { id: 'hallDone', when: { done: 'greatHall.finds' }, text: 'Three for three. The cup alone is four hundred francs. Next, the Kursaal, the concert hall behind the square. Do not read anything on the walls, it is bad for the pace.' },
  { id: 'kursaalIn', when: station(3), text: 'Station three, good. Between us, the owner of the baths never paid the musicians either. Take the baton, the violin, the Lyre, the mask. Everything with a brass tag.' },
  { id: 'kursaalHalf', when: { count: KF, min: 3 }, text: 'Nice. Listen, about the pit. If the floor of the orchestra pit has a hole in it, a big one, tell me. Not that I expect one. Only tell me.' },
  { id: 'kursaalMusic', when: { any: [sent('find.kursaal.baton'), sent('find.kursaal.violin')] }, text: 'Do you hear music? No? Neither do I. The radio does that near the water. Keep working.' },
  { id: 'kursaalDone', when: { done: 'kursaal.finds' }, text: 'So there is a hole. Fine, fine. The pay doubles below the Kursaal. I would not call it a risk. Call it a long swim.' },
  { id: 'breach', when: 'deep.entered', text: 'You are through. Stay calm. The water is clear, and if anything looks back at you, it does not mean anything. The district finds are marked on your list. Take four of the six.' },
  { id: 'deepStation', when: station(4), text: 'Another station down there. I told you the company thinks of everything. Do not tell the others I said that.' },
  { id: 'deepFive', when: { count: DEEP_FINDS, min: 4 }, text: 'Four. Good. Now the last one, the big one: a book on the prompter’s stand at the deepest stage, under the painted cliffs. Lift it, and come straight back. Do not read it.' },
  { id: 'static', when: station(6), text: 'I am sorry about the static. Two divers went down before you. They sent very good lists. Then they sent nothing.' },
  { id: 'awake', when: 'deep.cityAwake', text: 'You have it? Wonderful. Whatever you hear, do not stop swimming. The city does not like being closed. Go up. Go up now.' },
  { id: 'run', when: { all: ['deep.cityAwake', station(5)] }, text: 'Breathe, then move. Every station on the way up is yours. They are not safe, but they are yours.' },
  { id: 'escaped', when: 'deep.escaped', text: 'Surface. You are alive, and so is the book. Come to the van. I have your money, and I will explain everything.' },
];

export class Radio {
  // state: a GameState; ctx: the quests' ctx (quests.ctx); onLine(line) is called as a line plays
  constructor(state, ctx, onLine = null) { this.state = state; this.ctx = ctx; this.onLine = onLine; }
  played(id) { return !!this.state.flag('radio.' + id); }
  // The first line whose time has come and that has not played, or null.
  due() { return RADIO.find((l) => !this.played(l.id) && check(l.when, this.ctx)) || null; }
  // Call a few times a second; plays at most one line per call and returns it.
  update() {
    const l = this.due();
    if (!l) return null;
    this.state.setFlag('radio.' + l.id, true);
    if (this.onLine) this.onLine(l);
    return l;
  }
}
