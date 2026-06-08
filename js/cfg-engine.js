/**
 * cfg-engine.js — CFG Utilities: FIRST and FOLLOW Set Computation
 * Compiler Construction Visual Learning Project
 *
 * Grammar format:
 *   {
 *     start: 'E',
 *     productions: [
 *       { lhs: 'E',  rhs: ["T", "E'"] },
 *       { lhs: "E'", rhs: ['+', 'T', "E'"] },
 *       { lhs: "E'", rhs: ['ε'] },
 *       ...
 *     ],
 *     terminals:    Set of terminal strings (including 'ε' if needed)
 *     nonTerminals: Set of non-terminal strings
 *   }
 */

'use strict';

/* ============================================================
   GRAMMAR DEFINITIONS
   ============================================================ */

/** LL(1) Expression Grammar (used for CFG, LL(1), Recursive Descent pages) */
const LL1_GRAMMAR = {
  start: 'E',
  nonTerminals: new Set(['E', "E'", 'T', "T'", 'F']),
  terminals:    new Set(['id', '+', '*', '(', ')', '$']),
  productions: [
    { id: 0, lhs: 'E',  rhs: ['T', "E'"] },
    { id: 1, lhs: "E'", rhs: ['+', 'T', "E'"] },
    { id: 2, lhs: "E'", rhs: ['ε'] },
    { id: 3, lhs: 'T',  rhs: ['F', "T'"] },
    { id: 4, lhs: "T'", rhs: ['*', 'F', "T'"] },
    { id: 5, lhs: "T'", rhs: ['ε'] },
    { id: 6, lhs: 'F',  rhs: ['(', 'E', ')'] },
    { id: 7, lhs: 'F',  rhs: ['id'] },
  ]
};

/** LR(0) Grammar: S → CC, C → cC | d */
const LR0_GRAMMAR = {
  start: "S'",
  nonTerminals: new Set(["S'", 'S', 'C']),
  terminals:    new Set(['c', 'd', '$']),
  productions: [
    { id: 0, lhs: "S'", rhs: ['S'] },   // augmented
    { id: 1, lhs: 'S',  rhs: ['C', 'C'] },
    { id: 2, lhs: 'C',  rhs: ['c', 'C'] },
    { id: 3, lhs: 'C',  rhs: ['d'] },
  ]
};

/** SLR/CLR/LALR Grammar: S → L=R | R, L → *R | id, R → L */
const SLR_GRAMMAR = {
  start: "S'",
  nonTerminals: new Set(["S'", 'S', 'L', 'R']),
  terminals:    new Set(['=', '*', 'id', '$']),
  productions: [
    { id: 0, lhs: "S'", rhs: ['S'] },   // augmented
    { id: 1, lhs: 'S',  rhs: ['L', '=', 'R'] },
    { id: 2, lhs: 'S',  rhs: ['R'] },
    { id: 3, lhs: 'L',  rhs: ['*', 'R'] },
    { id: 4, lhs: 'L',  rhs: ['id'] },
    { id: 5, lhs: 'R',  rhs: ['L'] },
  ]
};

/* ============================================================
   FIRST SET COMPUTATION
   Returns { sets: Map<symbol, Set>, steps: Array }
   steps[i] = { symbol, added, reason, iteration }
   ============================================================ */
function computeFirst(grammar) {
  const { productions, terminals, nonTerminals } = grammar;
  const first = new Map();
  const steps = [];

  // Initialize
  for (const t of terminals) first.set(t, new Set([t]));
  first.set('ε', new Set(['ε']));
  for (const nt of nonTerminals) first.set(nt, new Set());

  let changed = true;
  let iteration = 0;

  while (changed) {
    changed = false;
    iteration++;

    for (const prod of productions) {
      const { lhs, rhs } = prod;
      const before = new Set(first.get(lhs));

      if (rhs[0] === 'ε') {
        if (!first.get(lhs).has('ε')) {
          first.get(lhs).add('ε');
          steps.push({ symbol: lhs, added: 'ε', reason: `${lhs} → ε (direct epsilon production)`, iteration, prod });
          changed = true;
        }
        continue;
      }

      let allHaveEps = true;
      for (let i = 0; i < rhs.length; i++) {
        const sym = rhs[i];
        const symFirst = first.get(sym) || new Set();

        for (const t of symFirst) {
          if (t !== 'ε' && !first.get(lhs).has(t)) {
            first.get(lhs).add(t);
            steps.push({
              symbol: lhs,
              added: t,
              reason: `FIRST(${lhs}) ← '${t}' from FIRST(${sym}) in ${lhs} → ${rhs.join(' ')} [position ${i}]`,
              iteration, prod
            });
            changed = true;
          }
        }

        if (!symFirst.has('ε')) { allHaveEps = false; break; }
      }

      if (allHaveEps && !first.get(lhs).has('ε')) {
        first.get(lhs).add('ε');
        steps.push({
          symbol: lhs,
          added: 'ε',
          reason: `FIRST(${lhs}) ← ε because all symbols in ${rhs.join(' ')} can derive ε`,
          iteration, prod
        });
        changed = true;
      }
    }
  }

  return { sets: first, steps };
}

/* ============================================================
   FIRST OF A STRING (sequence of symbols)
   ============================================================ */
function firstOfString(symbols, firstSets) {
  const result = new Set();
  let allHaveEps = true;

  for (const sym of symbols) {
    const sf = firstSets.get(sym) || new Set([sym]);
    for (const t of sf) { if (t !== 'ε') result.add(t); }
    if (!sf.has('ε')) { allHaveEps = false; break; }
  }

  if (allHaveEps) result.add('ε');
  return result;
}

/* ============================================================
   FOLLOW SET COMPUTATION
   Returns { sets: Map<nonterm, Set>, steps: Array }
   ============================================================ */
function computeFollow(grammar, firstSets) {
  const { productions, nonTerminals, start } = grammar;
  const follow = new Map();
  const steps  = [];

  for (const nt of nonTerminals) follow.set(nt, new Set());

  // Rule 1: Add $ to FOLLOW(start)
  follow.get(start).add('$');
  steps.push({ symbol: start, added: '$', reason: `FOLLOW(${start}) ← $ (start symbol rule)`, iteration: 0 });

  let changed = true;
  let iteration = 0;

  while (changed) {
    changed = false;
    iteration++;

    for (const prod of productions) {
      const { lhs, rhs } = prod;

      for (let i = 0; i < rhs.length; i++) {
        const B = rhs[i];
        if (!nonTerminals.has(B)) continue;

        const beta    = rhs.slice(i + 1);
        const fBeta   = beta.length > 0 ? firstOfString(beta, firstSets) : new Set(['ε']);

        // Rule 2: Add FIRST(β) - {ε} to FOLLOW(B)
        for (const t of fBeta) {
          if (t !== 'ε' && !follow.get(B).has(t)) {
            follow.get(B).add(t);
            steps.push({
              symbol: B,
              added: t,
              reason: `FOLLOW(${B}) ← '${t}' from FIRST(${beta.join(' ') || 'ε'}) in ${lhs} → ${rhs.join(' ')}`,
              iteration, prod
            });
            changed = true;
          }
        }

        // Rule 3: If ε ∈ FIRST(β), add FOLLOW(lhs) to FOLLOW(B)
        if (fBeta.has('ε')) {
          for (const t of follow.get(lhs)) {
            if (!follow.get(B).has(t)) {
              follow.get(B).add(t);
              steps.push({
                symbol: B,
                added: t,
                reason: `FOLLOW(${B}) ← '${t}' from FOLLOW(${lhs}), since ε ∈ FIRST(${beta.join(' ') || 'ε'}) in ${lhs} → ${rhs.join(' ')}`,
                iteration, prod
              });
              changed = true;
            }
          }
        }
      }
    }
  }

  return { sets: follow, steps };
}

/* ============================================================
   BUILD LL(1) TABLE
   Returns { table: Map<nt, Map<t, production>>, steps, conflicts }
   ============================================================ */
function buildLL1Table(grammar, firstSets, followSets) {
  const { productions, nonTerminals, terminals } = grammar;
  const table    = {};
  const steps    = [];
  const conflicts = [];

  for (const nt of nonTerminals) table[nt] = {};

  for (const prod of productions) {
    const { lhs, rhs } = prod;
    const firstRhs = firstOfString(rhs[0] === 'ε' ? ['ε'] : rhs, firstSets);

    for (const t of firstRhs) {
      if (t === 'ε') continue;
      if (table[lhs][t] !== undefined) {
        conflicts.push({ nt: lhs, terminal: t, existing: table[lhs][t], new: prod });
      }
      table[lhs][t] = prod;
      steps.push({
        nt: lhs, terminal: t, production: prod,
        reason: `'${t}' ∈ FIRST(${rhs.join(' ')}) → M[${lhs}, ${t}] = ${lhs} → ${rhs.join(' ')}`
      });
    }

    if (firstRhs.has('ε')) {
      for (const t of followSets.get(lhs)) {
        if (table[lhs][t] !== undefined) {
          conflicts.push({ nt: lhs, terminal: t, existing: table[lhs][t], new: prod });
        }
        table[lhs][t] = prod;
        steps.push({
          nt: lhs, terminal: t, production: prod,
          reason: `ε ∈ FIRST(${rhs.join(' ')}), '${t}' ∈ FOLLOW(${lhs}) → M[${lhs}, ${t}] = ${lhs} → ${rhs.join(' ')}`
        });
      }
    }
  }

  return { table, steps, conflicts };
}

/* ============================================================
   HELPER: Format production as string
   ============================================================ */
function prodStr(prod) {
  return `${prod.lhs} → ${prod.rhs.join(' ')}`;
}

/* ============================================================
   HELPER: Check if a symbol is a non-terminal
   ============================================================ */
function isNT(grammar, sym) {
  return grammar.nonTerminals.has(sym);
}

/* ============================================================
   EXPORTS
   ============================================================ */
window.CFG = {
  LL1_GRAMMAR,
  LR0_GRAMMAR,
  SLR_GRAMMAR,
  computeFirst,
  computeFollow,
  firstOfString,
  buildLL1Table,
  prodStr,
  isNT
};
