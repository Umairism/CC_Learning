/**
 * utils.js — Shared utilities, StepAnimator, and simulateParse()
 * Compiler Construction Visual Learning Project
 */

'use strict';

/* ============================================================
   NAV HIGHLIGHT — Mark current page as active
   ============================================================ */
(function markActiveNav() {
  const page = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-link').forEach(link => {
    const href = link.getAttribute('href') || '';
    if (href === page || (page === '' && href === 'index.html')) {
      link.classList.add('active');
    }
  });
})();

/* ============================================================
   STEP ANIMATOR
   Drives any step-by-step visualisation.

   Usage:
     const anim = new StepAnimator(steps, (step, index, total) => {
       // render step in DOM
     });
     anim.attachControls({
       prevBtn, nextBtn, resetBtn, playBtn, counter, speedSelect
     });
   ============================================================ */
class StepAnimator {
  constructor(steps, renderFn) {
    if (typeof steps === 'number') {
      // Subagent D format: steps = maxIndex, renderFn = config object
      this.steps = new Array(steps + 1).fill({});
      this.render = (step, idx) => { if (renderFn.onStep) renderFn.onStep(idx); };
      this._controls = {
        counter: renderFn.counterEl,
        playBtn: renderFn.playBtn,
        speedSelect: renderFn.speedEl
      };
      if (this._controls.speedSelect) {
        this._controls.speedSelect.addEventListener('change', () => {
          this.setSpeed(parseInt(this._controls.speedSelect.value));
        });
      }
    } else {
      this.steps   = steps;
      this.render  = renderFn;
      this._controls = null;
    }
    this.index   = 0;
    this._timer  = null;
    this._speed  = 1200; // ms between auto steps
    this._playing = false;
    this._render(0);
  }

  _render(i) {
    this.index = Math.max(0, Math.min(i, this.steps.length - 1));
    this.render(this.steps[this.index], this.index, this.steps.length);
    this._updateControls();
  }

  next() {
    if (this.index < this.steps.length - 1) this._render(this.index + 1);
    else this.pause();
  }

  prev() {
    this.pause();
    if (this.index > 0) this._render(this.index - 1);
  }

  reset() {
    this.pause();
    this._render(0);
  }

  play() {
    if (this._playing) return;
    this._playing = true;
    if (this._controls?.playBtn) {
      this._controls.playBtn.textContent = '⏸ Pause';
      this._controls.playBtn.classList.add('active');
    }
    this._tick();
  }

  pause() {
    this._playing = false;
    clearTimeout(this._timer);
    if (this._controls?.playBtn) {
      this._controls.playBtn.textContent = '⏵ Auto Play';
      this._controls.playBtn.classList.remove('active');
    }
  }

  togglePlay() {
    if (this._playing) this.pause();
    else this.play();
  }

  setSpeed(ms) { this._speed = ms; }

  _tick() {
    if (!this._playing) return;
    if (this.index >= this.steps.length - 1) { this.pause(); return; }
    this._render(this.index + 1);
    this._timer = setTimeout(() => this._tick(), this._speed);
  }

  _updateControls() {
    const c = this._controls;
    if (!c) return;
    if (c.prevBtn)  c.prevBtn.disabled  = this.index === 0;
    if (c.nextBtn)  c.nextBtn.disabled  = this.index === this.steps.length - 1;
    if (c.counter)  c.counter.textContent = `Step ${this.index + 1} / ${this.steps.length}`;
  }

  attachControls({ prevBtn, nextBtn, resetBtn, playBtn, counter, speedSelect } = {}) {
    this._controls = { prevBtn, nextBtn, resetBtn, playBtn, counter };
    if (prevBtn)  prevBtn.addEventListener('click', () => this.prev());
    if (nextBtn)  nextBtn.addEventListener('click', () => this.next());
    if (resetBtn) resetBtn.addEventListener('click', () => this.reset());
    if (playBtn)  playBtn.addEventListener('click', () => this.togglePlay());
    if (speedSelect) {
      speedSelect.addEventListener('change', () => {
        this.setSpeed(parseInt(speedSelect.value));
      });
    }
    this._updateControls();
    return this;
  }
}

/* ============================================================
   SIMULATE PARSE
   Universal LR/LL parse driver.

   Parameters:
     table  — object with .action and .goto maps
              table.action[state][terminal] → "s3" | "r2" | "acc" | null
              table.goto[state][nonterm]    → stateNum | null
     input  — array of terminal strings (last must be '$')
     grammar — array of productions: { lhs: 'S', rhs: ['C','C'] }
     type   — 'll1' or 'lr' (default 'lr')

   Returns: Array of step records
     { stack, stateStack, input, action, note }
   ============================================================ */
function simulateParse(table, inputTokens, grammar, type = 'lr') {
  const steps = [];
  const tokens = [...inputTokens];

  if (type === 'lr') {
    const stateStack = [0];
    const symStack   = [];
    let   pos        = 0;
    let   done       = false;
    let   maxSteps   = 200;

    while (!done && maxSteps-- > 0) {
      const state   = stateStack[stateStack.length - 1];
      const tok     = tokens[pos] ?? '$';
      const stackStr = stateStack.join(' ');
      const inputStr = tokens.slice(pos).join(' ');
      const action   = (table.action[state] || {})[tok];

      if (!action) {
        steps.push({ stack: stackStr, input: inputStr, action: 'Error', note: `No action for state ${state} on '${tok}'`, type: 'error' });
        done = true;
      } else if (action === 'acc') {
        steps.push({ stack: stackStr, input: inputStr, action: 'Accept ✓', note: 'Input accepted!', type: 'accept' });
        done = true;
      } else if (action[0] === 's') {
        const nextState = parseInt(action.slice(1));
        steps.push({ stack: stackStr, input: inputStr, action: `Shift ${nextState}`, note: `Push '${tok}' and goto state ${nextState}`, type: 'shift' });
        symStack.push(tok);
        stateStack.push(nextState);
        pos++;
      } else if (action[0] === 'r') {
        const prodIdx = parseInt(action.slice(1));
        const prod    = grammar[prodIdx];
        const rhsLen  = prod.rhs[0] === 'ε' ? 0 : prod.rhs.length;
        for (let i = 0; i < rhsLen; i++) { stateStack.pop(); symStack.pop(); }
        const topState   = stateStack[stateStack.length - 1];
        const gotoState  = (table.goto[topState] || {})[prod.lhs];
        steps.push({ stack: stackStr, input: inputStr, action: `Reduce by ${prod.lhs} → ${prod.rhs.join(' ')}`, note: `Pop ${rhsLen} symbols, goto state ${gotoState}`, type: 'reduce' });
        symStack.push(prod.lhs);
        stateStack.push(gotoState);
      } else {
        steps.push({ stack: stackStr, input: inputStr, action: 'Error', note: `Unknown action: ${action}`, type: 'error' });
        done = true;
      }
    }
  }

  // LL(1) simulation
  if (type === 'll1') {
    const stack  = ['$', grammar[0].lhs]; // bottom to top
    let   pos    = 0;
    let   done   = false;
    let   maxSteps = 200;

    while (!done && maxSteps-- > 0) {
      const top     = stack[stack.length - 1];
      const tok     = tokens[pos] ?? '$';
      const stackStr = [...stack].reverse().join(' ');
      const inputStr = tokens.slice(pos).join(' ');

      if (top === '$' && tok === '$') {
        steps.push({ stack: stackStr, input: inputStr, action: 'Accept ✓', type: 'accept' });
        done = true;
      } else if (top === tok) {
        steps.push({ stack: stackStr, input: inputStr, action: `Match '${tok}'`, type: 'shift' });
        stack.pop(); pos++;
      } else if (table[top] && table[top][tok] !== undefined) {
        const prod = table[top][tok]; // array like ['T', "E'"] or ['ε']
        stack.pop();
        if (prod[0] !== 'ε') {
          for (let i = prod.length - 1; i >= 0; i--) stack.push(prod[i]);
        }
        steps.push({ stack: stackStr, input: inputStr, action: `Apply ${top} → ${prod.join(' ')}`, type: 'reduce' });
      } else {
        steps.push({ stack: stackStr, input: inputStr, action: 'Error', note: `No entry M[${top}, ${tok}]`, type: 'error' });
        done = true;
      }
    }
  }

  return steps;
}

/* ============================================================
   RENDER SIMULATION TABLE
   Renders an array of step records into a .sim-table element.
   Supports both full-render and incremental (highlight current row).
   ============================================================ */
function renderSimTable(tbody, steps, currentIdx) {
  tbody.innerHTML = '';
  steps.forEach((step, i) => {
    const tr = document.createElement('tr');
    tr.className = 'sim-row' +
      (i === currentIdx ? ' active-row' : '') +
      (i < currentIdx  ? ' past-row'   : '') +
      (step.type === 'accept' && i === currentIdx ? ' accept-row' : '') +
      (step.type === 'error'  && i === currentIdx ? ' error-row'  : '');

    const actionClass = {
      shift: 'action-shift', reduce: 'action-reduce',
      goto: 'action-goto', accept: 'action-accept', error: 'action-error'
    }[step.type] || '';

    tr.innerHTML = `
      <td class="stack-cell">${escHtml(step.stack)}</td>
      <td class="input-cell">${escHtml(step.input)}</td>
      <td class="action-cell ${actionClass}">${escHtml(step.action)}</td>
      ${step.note ? `<td class="text-sm text-dim">${escHtml(step.note)}</td>` : ''}
    `;
    tbody.appendChild(tr);

    if (i === currentIdx) {
      tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
}

/* ============================================================
   HIGHLIGHT TABLE CELL
   Highlights a cell in the parsing table for the current step.
   ============================================================ */
function highlightTableCell(table, stateRow, col) {
  table.querySelectorAll('.cell-active').forEach(el => el.classList.remove('cell-active'));
  const rows = table.querySelectorAll('tbody tr');
  if (rows[stateRow]) {
    const cells = rows[stateRow].querySelectorAll('td');
    if (cells[col]) cells[col].classList.add('cell-active');
  }
}

/* ============================================================
   ESCAPE HTML
   ============================================================ */
function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ============================================================
   ANIMATE ELEMENT IN
   ============================================================ */
function animateIn(el, delay = 0) {
  el.style.opacity = '0';
  el.style.transform = 'translateY(12px)';
  setTimeout(() => {
    el.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
    el.style.opacity = '1';
    el.style.transform = 'translateY(0)';
  }, delay);
}

/* ============================================================
   BUILD ANIMATION CONTROLS HTML
   Returns HTML string for the standard control bar.
   ============================================================ */
function buildControlsHTML(id = '') {
  return `
    <div class="anim-controls">
      <button class="anim-btn" id="${id}reset">⏮ Reset</button>
      <button class="anim-btn" id="${id}prev">◀ Prev</button>
      <button class="anim-btn" id="${id}next">▶ Next</button>
      <button class="anim-btn" id="${id}play">⏵ Auto Play</button>
      <span class="speed-label">Speed:</span>
      <select class="speed-select" id="${id}speed">
        <option value="1800">Slow</option>
        <option value="1200" selected>Normal</option>
        <option value="700">Fast</option>
        <option value="300">Very Fast</option>
      </select>
      <span class="step-counter" id="${id}counter">Step 1 / 1</span>
    </div>
  `;
}

/* ============================================================
   EXPORTS (used as globals via script tags)
   ============================================================ */
window.StepAnimator    = StepAnimator;
window.simulateParse   = simulateParse;
window.renderSimTable  = renderSimTable;
window.highlightTableCell = highlightTableCell;
window.escHtml         = escHtml;
window.animateIn       = animateIn;
window.buildControlsHTML = buildControlsHTML;
