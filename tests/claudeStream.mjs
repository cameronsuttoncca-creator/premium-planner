// A made-up answer from Claude in the pieces it's sent in, for the automatic checks: letters come a few at a time.
const cut = (text, n = 7) => text.match(new RegExp(`[^]{1,${n}}`, 'g')) ?? []

export function claudeEvents({ content, stop_reason, usage = {}, model = 'claude-haiku-5-5' }) {
  const events = [{ type: 'message_start', message: { model, content: [], usage: { ...usage, output_tokens: 1, server_tool_use: undefined } } }]
  content.forEach((b, index) => {
    const add = (delta) => events.push({ type: 'content_block_delta', index, delta })
    const start = b.type === 'text' ? { type: 'text', text: '' } : b.type === 'thinking' ? { ...b, thinking: '', signature: '' } : /tool_use$/.test(b.type) ? { ...b, input: {} } : b
    events.push({ type: 'content_block_start', index, content_block: start })
    if (b.type === 'text') {
      for (const citation of b.citations ?? []) add({ type: 'citations_delta', citation })
      for (const text of cut(b.text)) add({ type: 'text_delta', text })
    } else if (b.type === 'thinking') {
      for (const thinking of cut(b.thinking)) add({ type: 'thinking_delta', thinking })
      add({ type: 'signature_delta', signature: b.signature })
    } else if (/tool_use$/.test(b.type)) for (const partial_json of cut(JSON.stringify(b.input))) add({ type: 'input_json_delta', partial_json })
    events.push({ type: 'content_block_stop', index })
  })
  return [...events, { type: 'ping' }, { type: 'message_delta', delta: { stop_reason }, usage }, { type: 'message_stop' }]
}

/** The same as a response. events: other ones to send instead. */
export function claudeStream(answer, events = claudeEvents(answer)) {
  const bytes = new TextEncoder().encode(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''))
  let at = 0
  // In pieces that don't keep to the lines, or even to whole letters.
  const body = new ReadableStream({ pull: (c) => (at < bytes.length ? c.enqueue(bytes.slice(at, (at += 97))) : c.close()) })
  return new Response(body, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } })
}
