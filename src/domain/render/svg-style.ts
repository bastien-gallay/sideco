/**
 * The style of a drawn board (out of svg.ts, T445): one sheet for the static
 * export and the live page. Colours of the chrome are CSS variables with
 * fallbacks: standalone files get the light theme, the page overrides them.
 */
export const SVG_STYLE = `
.sideco-board { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.band-rule { stroke: var(--sideco-rule, #E3E6EA); stroke-width: 1; }
.band-label { fill: var(--sideco-muted, #59636E); font-size: 12px; font-weight: 600; }
.heads-backbone-strip, .heads-activity { display: none; }
.shows-backbone .step-caption, .shows-backbone .heads-backbone-strip, .shows-backbone .heads-activity { display: inline; }
.heads-activity-span { fill-opacity: 0.22; stroke: var(--sideco-rule, #E3E6EA); }
.heads-activity-label { fill: var(--sideco-ink, #1F2328); font-size: 11px; font-weight: 700; }
.heads-activity-tally { fill: var(--sideco-muted, #59636E); font-size: 11px; text-anchor: end; }
.heads-activity-fold { fill: var(--sideco-muted, #59636E); font-size: 16px; text-anchor: end; cursor: pointer; user-select: none; }
.step-caption { display: none; fill: var(--sideco-muted, #59636E); font-size: 11px; text-anchor: middle; }
.band-step-label { fill: var(--sideco-muted, #59636E); font-size: 11px; text-anchor: middle; }
.activity-span { fill-opacity: 0.14; stroke: none; }
.slice-rule { stroke: var(--sideco-ink, #1F2328); stroke-width: 2; stroke-dasharray: 8 4; }
.slice-label { fill: var(--sideco-ink, #1F2328); font-size: 12px; font-weight: 700; }
.slice-tally, .activity-tally { fill: var(--sideco-muted, #59636E); font-size: 11px; }
.lane-bg { fill: var(--sideco-lane, #F3F4F6); }
.slice-head { fill: var(--sideco-lane, #F3F4F6); pointer-events: none; }
.lane-label { fill: var(--sideco-ink, #1F2328); font-size: 13px; font-weight: 600; }
.lane-count { fill: var(--sideco-muted, #59636E); font-size: 12px; text-anchor: end; }
.lane-count.is-folded { text-anchor: middle; }
.lane-fold { fill: var(--sideco-muted, #59636E); font-size: 16px; text-anchor: end; cursor: pointer; }
.lane-fold.is-shut { text-anchor: middle; }
.is-folded .lane-bg { cursor: pointer; }
.axis-bound { fill: var(--sideco-muted, #59636E); font-size: 11px; }
.axis-bound.is-high { text-anchor: end; }
.axis-label { fill: var(--sideco-muted, #59636E); font-size: 12px; font-weight: 600; text-anchor: middle; letter-spacing: 0.04em; }
.lane-hint { fill: var(--sideco-muted, #59636E); font-size: 11px; }
.conn path, .card-arrow { fill: none; stroke: var(--sideco-conn, #6E7781); stroke-width: 1.5; }
.conn-label { fill: var(--sideco-muted, #59636E); font-size: 11px; paint-order: stroke; stroke: var(--sideco-bg, #FFFFFF); stroke-width: 4px; stroke-linejoin: round; }
.conn-label-ground { fill: var(--sideco-bg, #FFFFFF); }
.sideco-arrow { fill: var(--sideco-conn, #6E7781); }
.card-shape { stroke: rgba(0, 0, 0, 0.2); stroke-width: 1; }
.card-id { font-size: 10px; font-weight: 700; }
.card-label { font-size: 13px; text-anchor: middle; }
.card-detail { font-size: 11px; text-anchor: end; }
.card-done { font-size: 11px; font-weight: 700; }
.card-kin { font-size: 10px; opacity: 0.75; }
.card-blurb { font-size: 11px; text-anchor: middle; }
.card-blurb.is-list { text-anchor: start; }
.card-rule { stroke: currentColor; stroke-opacity: 0.35; stroke-width: 1; }
.card-label-chip { stroke: rgba(0, 0, 0, 0.15); stroke-width: 1; }
.card-label-text { font-size: 10px; font-weight: 600; text-anchor: middle; }
.card-label-done { text-decoration: line-through; opacity: 0.65; }
.card-notes circle { fill: #1A6FAE; stroke: var(--sideco-bg, #FFFFFF); stroke-width: 2; }
.card-notes text { fill: #FFFFFF; font-size: 10px; font-weight: 700; text-anchor: middle; }
.card-sheet.is-more { stroke-dasharray: 3 2; }
.card-pile-count circle { fill: var(--sideco-ink, #1F2328); stroke: var(--sideco-bg, #FFFFFF); stroke-width: 2; }
.card-pile-count text { fill: var(--sideco-bg, #FFFFFF); font-size: 10px; font-weight: 700; text-anchor: middle; }
.card-kind { font-size: 11px; text-anchor: middle; }
.frame-heading { fill: var(--sideco-ink, #1F2328); font-size: 15px; font-weight: 700; }
.frame-key text { fill: var(--sideco-ink, #1F2328); font-size: 12px; }
.card-outline .card-shape { fill: var(--sideco-bg, #FFFFFF); fill-opacity: 1; stroke: light-dark(var(--tone-light), var(--tone-dark)); stroke-width: 2; }
.card-outline > text, .card-outline .card-strip > text { fill: light-dark(var(--tone-light), var(--tone-dark)); opacity: 1; }
.card-outline .card-shape.is-shaded { fill: color-mix(in srgb, light-dark(var(--tone-light), var(--tone-dark)) 12%, var(--sideco-bg, #FFFFFF)); }
.card-outline .card-label { font-weight: 600; }
.card-frame { stroke-width: 2; stroke-dasharray: 8 4; }
.card-outline .card-frame { stroke: light-dark(var(--tone-light), var(--tone-dark)); }
.card-frame-name { font-size: 13px; font-weight: 700; }
.card-frame-name .card-kind { font-weight: 400; text-anchor: start; }
`;
