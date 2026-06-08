/**
 * lr-engine.js — LR Items, Closure, Goto, DFA, Table Construction
 * Compiler Construction Visual Learning Project
 *
 * Covers: LR(0), SLR(1), LR(1)/CLR, LALR
 */

'use strict';

/* ============================================================
   LR(0) ITEM
   { prod: {lhs, rhs, id}, dot: number }
   ============================================================ */

function itemKey(item) {
  return `${item.prod.id}:${item.dot}`;
}

function itemEq(a, b) {
  return a.prod.id === b.prod.id && a.dot === b.dot;
}

function itemStr(item) {
  const rhs = [...item.prod.rhs];
  rhs.splice(item.dot, 0, '•');
  return `${item.prod.lhs} → ${rhs.join(' ')}`;
}

function dotSymbol(item) {
  // Symbol after the dot, or null if dot is at end
  return item.dot < item.prod.rhs.length ? item.prod.rhs[item.dot] : null;
}

function isComplete(item) {
  return item.dot >= item.prod.rhs.length || item.prod.rhs[0] === 'ε';
}

/* ============================================================
   LR(1) ITEM
   { prod, dot, lookahead: string }
   ============================================================ */

function lr1ItemKey(item) {
  return `${item.prod.id}:${item.dot}:${item.lookahead}`;
}

function lr1ItemStr(item) {
  const rhs = [...item.prod.rhs];
  rhs.splice(item.dot, 0, '•');
  return `[${item.prod.lhs} → ${rhs.join(' ')}, ${item.lookahead}]`;
}

/* ============================================================
   LR(0) CLOSURE
   Returns { items: Item[], steps: Step[] }
   ============================================================ */
function lr0Closure(kernelItems, grammar) {
  const items = kernelItems.map(i => ({ ...i }));
  const steps = [{ type: 'init', items: kernelItems.map(itemStr) }];
  const seen  = new Set(items.map(itemKey));
  let i = 0;

  while (i < items.length) {
    const item = items[i++];
    const B    = dotSymbol(item);

    if (B && grammar.nonTerminals.has(B)) {
      for (const prod of grammar.productions) {
        if (prod.lhs !== B) continue;
        const newItem = { prod, dot: 0 };
        const key     = itemKey(newItem);
        if (!seen.has(key)) {
          seen.add(key);
          items.push(newItem);
          steps.push({
            type: 'add',
            trigger: itemStr(item),
            added: itemStr(newItem),
            reason: `Dot before ${B}; add all productions of ${B}`
          });
        }
      }
    }
  }

  return { items, steps };
}

/* ============================================================
   LR(0) GOTO
   ============================================================ */
function lr0Goto(state, symbol, grammar) {
  const kernels = [];
  for (const item of state.items) {
    if (dotSymbol(item) === symbol) {
      kernels.push({ prod: item.prod, dot: item.dot + 1 });
    }
  }
  if (kernels.length === 0) return null;
  return lr0Closure(kernels, grammar);
}

/* ============================================================
   BUILD CANONICAL LR(0) COLLECTION
   Returns { states: State[], transitions: Transition[], steps: Step[] }
   State: { id, items, closureSteps }
   Transition: { from, symbol, to }
   ============================================================ */
function buildLR0Collection(grammar) {
  const startProd = grammar.productions.find(p => p.lhs === grammar.start);
  const i0Closure = lr0Closure([{ prod: startProd, dot: 0 }], grammar);

  const states      = [{ id: 0, items: i0Closure.items, closureSteps: i0Closure.steps }];
  const transitions = [];
  const buildSteps  = [];
  const stateMap    = new Map();

  const stateKey = (items) => items.map(itemKey).sort().join('|');
  stateMap.set(stateKey(i0Closure.items), 0);

  const queue = [0];
  buildSteps.push({ type: 'init', stateId: 0, items: i0Closure.items.map(itemStr) });

  while (queue.length > 0) {
    const sid   = queue.shift();
    const state = states[sid];

    // Collect all symbols after dots
    const symbols = new Set();
    for (const item of state.items) {
      const s = dotSymbol(item);
      if (s) symbols.add(s);
    }

    for (const sym of symbols) {
      const gotoResult = lr0Goto(state, sym, grammar);
      if (!gotoResult) continue;

      const key = stateKey(gotoResult.items);
      let toId;

      if (!stateMap.has(key)) {
        toId = states.length;
        stateMap.set(key, toId);
        states.push({ id: toId, items: gotoResult.items, closureSteps: gotoResult.steps });
        queue.push(toId);
        buildSteps.push({ type: 'new_state', stateId: toId, fromState: sid, symbol: sym, items: gotoResult.items.map(itemStr) });
      } else {
        toId = stateMap.get(key);
        buildSteps.push({ type: 'existing_state', fromState: sid, symbol: sym, toState: toId });
      }

      transitions.push({ from: sid, symbol: sym, to: toId });
    }
  }

  return { states, transitions, buildSteps };
}

/* ============================================================
   BUILD LR(0) / SLR PARSING TABLE
   ============================================================ */
function buildLR0Table(states, transitions, grammar, followSets, type = 'lr0') {
  const action = {};  // action[state][terminal] = "s3" | "r2" | "acc"
  const gotoT  = {};  // goto[state][nonterm]    = stateNum
  const conflicts = [];
  const steps = [];

  for (const s of states) {
    action[s.id] = {};
    gotoT[s.id]  = {};
  }

  // Shift + Goto from transitions
  for (const tr of transitions) {
    if (grammar.terminals.has(tr.symbol)) {
      action[tr.from][tr.symbol] = `s${tr.to}`;
      steps.push({ type: 'shift', from: tr.from, symbol: tr.symbol, to: tr.to, reason: `Goto(${tr.from}, ${tr.symbol}) = ${tr.to}` });
    } else if (grammar.nonTerminals.has(tr.symbol)) {
      gotoT[tr.from][tr.symbol] = tr.to;
      steps.push({ type: 'goto', from: tr.from, symbol: tr.symbol, to: tr.to });
    }
  }

  // Reduce
  const augStart = grammar.productions[0];
  for (const state of states) {
    for (const item of state.items) {
      if (!isComplete(item)) continue;
      const prod = item.prod;

      // Accept: S' → S •
      if (prod.lhs === grammar.start && prod.rhs[0] !== 'ε') {
        action[state.id]['$'] = 'acc';
        steps.push({ type: 'accept', state: state.id });
        continue;
      }

      // Determine reduce lookahead set
      let lookaheads;
      if (type === 'slr') {
        lookaheads = followSets ? [...followSets.get(prod.lhs)] : [...grammar.terminals];
      } else {
        // LR(0): reduce on ALL terminals
        lookaheads = [...grammar.terminals];
      }

      for (const t of lookaheads) {
        const existing = action[state.id][t];
        if (existing && existing !== `r${prod.id}`) {
          conflicts.push({ state: state.id, terminal: t, existing, new: `r${prod.id}`, type: 'shift-reduce' });
        }
        if (!existing) {
          action[state.id][t] = `r${prod.id}`;
          steps.push({
            type: 'reduce', state: state.id, terminal: t, prodId: prod.id,
            reason: `${itemStr({ prod, dot: prod.rhs.length })} — reduce ${prod.lhs} → ${prod.rhs.join(' ')} on '${t}'`
          });
        }
      }
    }
  }

  return { action, goto: gotoT, conflicts, steps };
}

/* ============================================================
   LR(1) CLOSURE
   ============================================================ */
function lr1Closure(kernelItems, grammar, firstSets) {
  const items = kernelItems.map(i => ({ ...i }));
  const steps = [];
  const seen  = new Set(items.map(lr1ItemKey));
  let i = 0;

  while (i < items.length) {
    const item = items[i++];
    const B    = dotSymbol(item);
    if (!B || !grammar.nonTerminals.has(B)) continue;

    // Lookahead for new items: FIRST(β a) where β = after B, a = item.lookahead
    const beta = [...item.prod.rhs.slice(item.dot + 1), item.lookahead];
    const la   = CFG.firstOfString(beta, firstSets);

    for (const prod of grammar.productions) {
      if (prod.lhs !== B) continue;
      for (const a of la) {
        if (a === 'ε') continue;
        const newItem = { prod, dot: 0, lookahead: a };
        const key     = lr1ItemKey(newItem);
        if (!seen.has(key)) {
          seen.add(key);
          items.push(newItem);
          steps.push({
            type: 'add',
            trigger: lr1ItemStr(item),
            added:   lr1ItemStr(newItem),
            reason:  `Dot before ${B}; lookahead = FIRST(${beta.join(' ')}) = {${[...la].join(', ')}}`
          });
        }
      }
    }
  }

  return { items, steps };
}

/* ============================================================
   LR(1) GOTO
   ============================================================ */
function lr1Goto(state, symbol, grammar, firstSets) {
  const kernels = [];
  for (const item of state.items) {
    if (dotSymbol(item) === symbol) {
      kernels.push({ prod: item.prod, dot: item.dot + 1, lookahead: item.lookahead });
    }
  }
  if (kernels.length === 0) return null;
  return lr1Closure(kernels, grammar, firstSets);
}

/* ============================================================
   BUILD CANONICAL LR(1) COLLECTION
   ============================================================ */
function buildLR1Collection(grammar, firstSets) {
  const startProd = grammar.productions[0];
  const i0Closure = lr1Closure([{ prod: startProd, dot: 0, lookahead: '$' }], grammar, firstSets);

  const states      = [{ id: 0, items: i0Closure.items, closureSteps: i0Closure.steps }];
  const transitions = [];
  const stateMap    = new Map();

  const stateKey = (items) => items.map(lr1ItemKey).sort().join('|');
  stateMap.set(stateKey(i0Closure.items), 0);

  const queue = [0];

  while (queue.length > 0) {
    const sid   = queue.shift();
    const state = states[sid];

    const symbols = new Set();
    for (const item of state.items) {
      const s = dotSymbol(item);
      if (s) symbols.add(s);
    }

    for (const sym of symbols) {
      const gotoResult = lr1Goto(state, sym, grammar, firstSets);
      if (!gotoResult) continue;

      const key = stateKey(gotoResult.items);
      let toId;

      if (!stateMap.has(key)) {
        toId = states.length;
        stateMap.set(key, toId);
        states.push({ id: toId, items: gotoResult.items, closureSteps: gotoResult.steps });
        queue.push(toId);
      } else {
        toId = stateMap.get(key);
      }

      transitions.push({ from: sid, symbol: sym, to: toId });
    }
  }

  return { states, transitions };
}

/* ============================================================
   BUILD CLR TABLE
   ============================================================ */
function buildCLRTable(states, transitions, grammar) {
  const action = {};
  const gotoT  = {};
  const conflicts = [];
  const steps  = [];

  for (const s of states) { action[s.id] = {}; gotoT[s.id] = {}; }

  for (const tr of transitions) {
    if (grammar.terminals.has(tr.symbol)) {
      action[tr.from][tr.symbol] = `s${tr.to}`;
      steps.push({ type: 'shift', from: tr.from, symbol: tr.symbol, to: tr.to });
    } else {
      gotoT[tr.from][tr.symbol] = tr.to;
      steps.push({ type: 'goto', from: tr.from, symbol: tr.symbol, to: tr.to });
    }
  }

  for (const state of states) {
    for (const item of state.items) {
      if (!isComplete(item)) continue;
      const prod = item.prod;
      const a    = item.lookahead;

      if (prod.lhs === grammar.start) {
        action[state.id]['$'] = 'acc';
        steps.push({ type: 'accept', state: state.id });
        continue;
      }

      const existing = action[state.id][a];
      if (existing && existing !== `r${prod.id}`) {
        conflicts.push({ state: state.id, terminal: a, existing, new: `r${prod.id}` });
      } else {
        action[state.id][a] = `r${prod.id}`;
        steps.push({ type: 'reduce', state: state.id, terminal: a, prodId: prod.id });
      }
    }
  }

  return { action, goto: gotoT, conflicts, steps };
}

/* ============================================================
   MERGE LR(1) STATES → LALR
   ============================================================ */
function buildLALR(lr1States, lr1Transitions, grammar) {
  // Group states by their LR(0) core
  const coreKey = (items) =>
    items.map(it => `${it.prod.id}:${it.dot}`).sort().join('|');

  const groups = new Map();
  for (const s of lr1States) {
    const ck = coreKey(s.items);
    if (!groups.has(ck)) groups.set(ck, []);
    groups.get(ck).push(s);
  }

  // Build merged states
  const idMap    = new Map(); // old lr1 id → new merged id
  const mergedStates = [];
  let newId = 0;

  for (const [, group] of groups) {
    const mid = newId++;
    for (const s of group) idMap.set(s.id, mid);

    // Merge items by combining lookaheads
    const itemMap = new Map();
    for (const s of group) {
      for (const item of s.items) {
        const k = `${item.prod.id}:${item.dot}`;
        if (!itemMap.has(k)) itemMap.set(k, { prod: item.prod, dot: item.dot, lookaheads: new Set() });
        itemMap.get(k).lookaheads.add(item.lookahead);
      }
    }

    mergedStates.push({
      id: mid,
      originalIds: group.map(s => s.id),
      items: [...itemMap.values()].map(i => ({
        prod: i.prod, dot: i.dot, lookahead: [...i.lookaheads].join('/')
      })),
      mergedItems: [...itemMap.values()]
    });
  }

  // Build merged transitions
  const transSet = new Set();
  const mergedTransitions = [];
  for (const tr of lr1Transitions) {
    const from = idMap.get(tr.from);
    const to   = idMap.get(tr.to);
    const key  = `${from}:${tr.symbol}:${to}`;
    if (!transSet.has(key)) {
      transSet.add(key);
      mergedTransitions.push({ from, symbol: tr.symbol, to });
    }
  }

  return { states: mergedStates, transitions: mergedTransitions, idMap };
}

/* ============================================================
   BUILD LALR TABLE (from merged states)
   ============================================================ */
function buildLALRTable(mergedStates, mergedTransitions, grammar) {
  const action = {};
  const gotoT  = {};
  const conflicts = [];

  for (const s of mergedStates) { action[s.id] = {}; gotoT[s.id] = {}; }

  for (const tr of mergedTransitions) {
    if (grammar.terminals.has(tr.symbol)) {
      action[tr.from][tr.symbol] = `s${tr.to}`;
    } else {
      gotoT[tr.from][tr.symbol] = tr.to;
    }
  }

  for (const state of mergedStates) {
    for (const mi of state.mergedItems) {
      if (!isComplete({ prod: mi.prod, dot: mi.dot })) continue;
      const prod = mi.prod;

      if (prod.lhs === grammar.start) {
        action[state.id]['$'] = 'acc';
        continue;
      }

      for (const la of mi.lookaheads) {
        const existing = action[state.id][la];
        if (existing && existing !== `r${prod.id}`) {
          conflicts.push({ state: state.id, terminal: la, existing, new: `r${prod.id}` });
        } else {
          action[state.id][la] = `r${prod.id}`;
        }
      }
    }
  }

  return { action, goto: gotoT, conflicts };
}

/* ============================================================
   EXPORTS
   ============================================================ */
window.LR = {
  // Item utilities
  itemKey, itemStr, dotSymbol, isComplete,
  lr1ItemKey, lr1ItemStr,

  // LR(0)
  lr0Closure,
  lr0Goto,
  buildLR0Collection,
  buildLR0Table,

  // LR(1) / CLR
  lr1Closure,
  lr1Goto,
  buildLR1Collection,
  buildCLRTable,

  // LALR
  buildLALR,
  buildLALRTable
};
