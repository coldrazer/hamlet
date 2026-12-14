// Add-on 42: a guided first five minutes. Each step waits for the player to do the thing.
export const STEPS = [
  { id: 'move', text: 'Walk with the arrow keys or WASD, or tap the map where you want to go.', done: (c) => c.moved >= 3 },
  { id: 'talk', text: 'Walk up to a villager and press E, or tap them, to talk.', done: (c) => c.talked >= 1 },
  { id: 'news', text: 'Ask for news. What villagers tell you goes in your Journal as clues.', done: (c) => (c.acts.ask_news || 0) + (c.acts.chat || 0) >= 1 },
  { id: 'models', text: 'Every reply came from a model. Open the Models tab: circles over heads are the fast lane, diamonds the strong lane.', done: (c) => c.tabs.has('models') || c.tabs.has('router') },
  { id: 'timeline', text: 'The strip under the map is the router timeline. Tap a dot to see what the other lane would have said.', done: (c) => c.whatIf >= 1, skippable: true },
  { id: 'errand', text: 'Your errand is at the top. Win the Day 3 vote: ask for support, give gifts and spread news. Open the Journal to see your clues.', done: (c) => c.tabs.has('journal') || (c.acts.plead || 0) >= 1 },
];
export const FINISHED = 'That’s the basics. The village keeps thinking whether you watch or not. Good luck.';

export function emptyProgress() { return { moved: 0, talked: 0, acts: {}, tabs: new Set(), whatIf: 0 }; }

// Record something the player did. Returns the same object.
export function note(c, ev, arg) {
  if (ev === 'moved') c.moved += arg || 0;
  else if (ev === 'talk') c.talked++;
  else if (ev === 'act') c.acts[arg] = (c.acts[arg] || 0) + 1;
  else if (ev === 'tab') c.tabs.add(arg);
  else if (ev === 'whatif') c.whatIf++;
  return c;
}

// Move past every finished step from where we are. Steps done early count.
export function advance(i, c) {
  while (i < STEPS.length && STEPS[i].done(c)) i++;
  return i;
}

export function createTutorial({ $, store, onChange }) {
  let on = false, i = 0, c = emptyProgress();
  const box = () => $('#tutorial');
  const render = () => {
    const b = box();
    if (!b) return;
    b.hidden = !on;
    if (!on) return;
    const end = i >= STEPS.length;
    $('#tutText').textContent = end ? FINISHED : STEPS[i].text;
    $('#tutStep').textContent = end ? 'Done' : `Step ${i + 1} of ${STEPS.length}`;
    $('#tutSkip').textContent = end ? 'Close' : 'Skip tutorial';
    $('#tutNext').hidden = end || !STEPS[i].skippable;
    onChange?.(end ? 'done' : STEPS[i].id);
  };
  const finish = () => { on = false; store.set('hamlet.tutorialDone', true); render(); };
  return {
    get on() { return on; },
    get step() { return i; },
    shouldOffer: () => !store.get('hamlet.tutorialDone', false),
    start() { on = true; i = 0; c = emptyProgress(); render(); $('#tutSkip').onclick = finish; $('#tutNext').onclick = () => { i++; render(); }; },
    stop: finish,
    note(ev, arg) {
      if (!on) return;
      note(c, ev, arg);
      const was = i;
      i = advance(i, c);
      if (i !== was) render();
      if (i >= STEPS.length) store.set('hamlet.tutorialDone', true);
    },
  };
}
