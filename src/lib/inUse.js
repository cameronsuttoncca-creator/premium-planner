// Is someone in the middle of something? Used by what the planner does by itself while it's open: JARVIS
// speaking first (Step 283), and bringing in another device's changes (Step 288).

const TYPING = 'input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]'

/** True while a window is open or the cursor is in a field. */
export const isInUse = (doc = globalThis.document) => Boolean(doc.querySelector('[role="dialog"]')) || Boolean(doc.activeElement?.matches?.(TYPING))
