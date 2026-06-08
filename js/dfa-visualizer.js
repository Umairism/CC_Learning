/**
 * dfa-visualizer.js — D3.js Force-Directed DFA Graph Renderer
 * Compiler Construction Visual Learning Project
 *
 * Requires D3.js v7 loaded before this script.
 *
 * Usage:
 *   const viz = new DFAVisualizer('#dfa-canvas', states, transitions, grammar);
 *   viz.render();
 *   viz.highlight(stateId);        // highlight a node
 *   viz.highlightEdge(from, sym);  // highlight a transition
 */

'use strict';

class DFAVisualizer {
  constructor(containerId, states, transitions, grammar) {
    this.containerId  = containerId;
    this.states       = states;
    this.transitions  = transitions;
    this.grammar      = grammar;
    this._svg         = null;
    this._sim         = null;
    this._nodes       = null;
    this._links       = null;
    this._labels      = null;
  }

  render() {
    const container = document.querySelector(this.containerId);
    if (!container) return;
    container.innerHTML = '';

    const W = container.clientWidth  || 700;
    const H = container.clientHeight || 480;

    const svg = d3.select(container)
      .append('svg')
      .attr('width',  '100%')
      .attr('height', '100%')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('font-family', "'JetBrains Mono', monospace");

    this._svg = svg;

    // Arrowhead marker definitions
    const defs = svg.append('defs');
    this._addMarker(defs, 'arrow-default', '#64748b');
    this._addMarker(defs, 'arrow-shift',   '#22c55e');
    this._addMarker(defs, 'arrow-goto',    '#3b82f6');
    this._addMarker(defs, 'arrow-active',  '#6c63ff');

    const g = svg.append('g').attr('class', 'graph-group');

    // Zoom + Pan
    const zoom = d3.zoom()
      .scaleExtent([0.3, 3])
      .on('zoom', (event) => g.attr('transform', event.transform));
    svg.call(zoom);

    // Build D3-friendly node/link arrays
    const nodeData = this.states.map(s => ({
      id:    s.id,
      label: `I${s.id}`,
      items: s.items,
      isAccept: s.items.some(it => LR.isComplete(it) && it.prod.lhs === this.grammar.start),
    }));

    // Deduplicate transitions with same from/to (combine labels)
    const edgeMap = new Map();
    for (const tr of this.transitions) {
      const key = `${tr.from}-${tr.to}`;
      if (!edgeMap.has(key)) edgeMap.set(key, { from: tr.from, to: tr.to, labels: [] });
      edgeMap.get(key).labels.push(tr.symbol);
    }
    const linkData = [...edgeMap.values()].map(e => ({
      source: e.from,
      target: e.to,
      labels: e.labels,
      isGoto: e.labels.every(l => this.grammar.nonTerminals.has(l)),
    }));

    // Force simulation
    const sim = d3.forceSimulation(nodeData)
      .force('link', d3.forceLink(linkData).id(d => d.id).distance(140).strength(0.5))
      .force('charge', d3.forceManyBody().strength(-400))
      .force('center', d3.forceCenter(W / 2, H / 2))
      .force('collide', d3.forceCollide(56));

    this._sim = sim;

    // Tooltip
    const tooltip = d3.select(container)
      .append('div')
      .attr('class', 'dfa-tooltip')
      .style('position', 'absolute')
      .style('pointer-events', 'none');

    // Draw edges
    const linkGroup = g.append('g').attr('class', 'links');
    const link = linkGroup.selectAll('.edge')
      .data(linkData)
      .enter()
      .append('g')
      .attr('class', 'edge');

    link.append('path')
      .attr('class', 'edge-path')
      .attr('fill', 'none')
      .attr('stroke', d => d.isGoto ? '#3b82f6' : '#64748b')
      .attr('stroke-width', 2)
      .attr('marker-end', d => `url(#${d.isGoto ? 'arrow-goto' : 'arrow-default'})`)
      .attr('id', (d, i) => `edge-path-${i}`);

    link.append('text')
      .attr('class', 'edge-label')
      .attr('dy', -5)
      .attr('text-anchor', 'middle')
      .style('font-size', '11px')
      .style('fill', d => d.isGoto ? '#3b82f6' : '#22c55e')
      .style('font-weight', '600')
      .each(function(d) {
        d3.select(this)
          .append('textPath')
          .attr('href', (_, i, nodes) => {
            // Find the index of this edge
            const idx = linkData.indexOf(d);
            return `#edge-path-${idx}`;
          })
          .attr('startOffset', '50%')
          .text(d.labels.join(', '));
      });

    // Draw nodes
    const nodeGroup = g.append('g').attr('class', 'nodes');
    const node = nodeGroup.selectAll('.node')
      .data(nodeData)
      .enter()
      .append('g')
      .attr('class', 'node')
      .attr('id', d => `dfa-node-${d.id}`)
      .call(d3.drag()
        .on('start', (event, d) => {
          if (!event.active) sim.alphaTarget(0.3).restart();
          d.fx = d.x; d.fy = d.y;
        })
        .on('drag',  (event, d) => { d.fx = event.x; d.fy = event.y; })
        .on('end',   (event, d) => {
          if (!event.active) sim.alphaTarget(0);
          d.fx = null; d.fy = null;
        })
      );

    // Node background circle
    node.append('circle')
      .attr('r', 36)
      .attr('fill', '#13131f')
      .attr('stroke', d => d.isAccept ? '#22c55e' : '#21213a')
      .attr('stroke-width', d => d.isAccept ? 3 : 1.5);

    // Accept state double ring
    node.filter(d => d.isAccept)
      .append('circle')
      .attr('r', 30)
      .attr('fill', 'none')
      .attr('stroke', '#22c55e')
      .attr('stroke-width', 1);

    // State label
    node.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .style('fill', '#e2e8f0')
      .style('font-size', '13px')
      .style('font-weight', '700')
      .text(d => d.label);

    // Hover tooltip showing items
    node
      .on('mouseover', (event, d) => {
        const itemLines = d.items.map(it => LR.itemStr(it)).join('<br>');
        tooltip
          .html(`<strong style="color:#6c63ff">State I${d.id}</strong><br>${itemLines}`)
          .style('left', (event.offsetX + 12) + 'px')
          .style('top',  (event.offsetY - 10) + 'px')
          .classed('visible', true);
      })
      .on('mousemove', (event) => {
        tooltip
          .style('left', (event.offsetX + 12) + 'px')
          .style('top',  (event.offsetY - 10) + 'px');
      })
      .on('mouseout', () => tooltip.classed('visible', false));

    // Tick
    sim.on('tick', () => {
      link.select('.edge-path').attr('d', d => this._edgePath(d));
      node.attr('transform', d => `translate(${d.x},${d.y})`);
    });

    this._nodes = node;
    this._links = link;

    return this;
  }

  _addMarker(defs, id, color) {
    defs.append('marker')
      .attr('id', id)
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 44)
      .attr('refY', 0)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-5L10,0L0,5')
      .attr('fill', color);
  }

  _edgePath(d) {
    const sx = d.source.x, sy = d.source.y;
    const tx = d.target.x, ty = d.target.y;

    if (d.source.id === d.target.id) {
      // Self-loop
      const r = 36;
      return `M${sx},${sy - r} C${sx + 60},${sy - 90} ${sx - 60},${sy - 90} ${sx},${sy - r}`;
    }

    // Slight curve for aesthetics
    const mx = (sx + tx) / 2;
    const my = (sy + ty) / 2;
    const dx = tx - sx, dy = ty - sy;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const offset = 20;
    const cx = mx - dy / len * offset;
    const cy = my + dx / len * offset;
    return `M${sx},${sy} Q${cx},${cy} ${tx},${ty}`;
  }

  highlight(stateId) {
    if (!this._nodes) return;
    this._nodes.select('circle:first-of-type')
      .attr('stroke', d =>
        d.id === stateId ? '#6c63ff' :
        d.isAccept       ? '#22c55e' : '#21213a'
      )
      .attr('stroke-width', d =>
        d.id === stateId ? 4 :
        d.isAccept       ? 3 : 1.5
      );
  }

  reset() {
    if (!this._nodes) return;
    this._nodes.select('circle:first-of-type')
      .attr('stroke', d => d.isAccept ? '#22c55e' : '#21213a')
      .attr('stroke-width', d => d.isAccept ? 3 : 1.5);
    if (this._links) {
      this._links.select('.edge-path')
        .attr('stroke', d => d.isGoto ? '#3b82f6' : '#64748b');
    }
  }
}

window.DFAVisualizer = DFAVisualizer;
