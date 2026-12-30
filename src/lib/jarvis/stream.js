// Claude's answer as it's being written (Step 279). The planner doesn't show half an answer, since a look-up or a
// change can still follow it, but it can already have the voice made for the first sentence.

/** An answer that stopped halfway. */
export class CutShort extends Error {}

/**
 * Puts the pieces together into the same { content, stop_reason, usage, model } as an answer that comes in one go.
 * onText(content) is called each time a sentence may have been finished.
 */
export async function readStream(body, onText = () => {}) {
  const content = []
  const typed = [] // what goes into each tool, still as text
  let usage = {}
  let stop_reason = null
  let model = ''
  let whole = false
  const take = (e) => {
    const block = content[e.index]
    if (e.type === 'message_start') {
      usage = { ...e.message?.usage }
      model = e.message?.model ?? ''
    }
    else if (e.type === 'content_block_start') {
      content[e.index] = structuredClone(e.content_block)
      typed[e.index] = ''
    } else if (e.type === 'content_block_delta') {
      const d = e.delta
      if (d.type === 'text_delta') {
        block.text += d.text
        if (/[.!?…\n\s]/.test(d.text)) onText(content)
      } else if (d.type === 'input_json_delta') typed[e.index] += d.partial_json
      else if (d.type === 'thinking_delta') block.thinking = (block.thinking ?? '') + d.thinking
      else if (d.type === 'signature_delta') block.signature = d.signature
      else if (d.type === 'citations_delta') block.citations = [...(block.citations ?? []), d.citation]
    } else if (e.type === 'content_block_stop') {
      if (typed[e.index]) block.input = JSON.parse(typed[e.index])
    } else if (e.type === 'message_delta') {
      stop_reason = e.delta?.stop_reason ?? stop_reason
      usage = { ...usage, ...e.usage }
    } else if (e.type === 'message_stop') whole = true
    else if (e.type === 'error') throw new CutShort(e.error?.type)
  }
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { done, value } = await reader.read()
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true })
    const lines = rest.split(/\r?\n/)
    rest = done ? '' : lines.pop()
    for (const line of lines) if (line.startsWith('data:')) take(JSON.parse(line.slice(5)))
    if (done) break
  }
  if (!whole) throw new CutShort('no end')
  return { content, stop_reason, usage, model }
}
