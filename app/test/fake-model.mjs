// A stand-in model server: Ollama plus the OpenAI-style API. Everything it receives is kept in seen
import http from 'node:http';
export function serve(port) {
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {}, out = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url === '/v1/models') return out({ object: 'list', data: [{ id: 'good-model:4b' }, { id: 'no-hands' }, { id: 'nomic-embed-text' }] });
    if (req.url === '/api/show') return out({ capabilities: body.model === 'no-hands' ? ['completion'] : ['completion', 'tools'] });
    if (req.url === '/api/ps') return out({ models: [{ name: 'good-model:4b', model: 'good-model:4b', context_length: 4096 }] });
    if (req.url !== '/v1/chat/completions') return out({}, 404);
    seen.push(body);
    const say = (content) => out({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] }), call = (name, args) => out({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c' + seen.length, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] });
    const m = body.messages.at(-1), text = m.content;
    // a real server rejects a conversation with an unanswered tool call
    for (const [i, x] of body.messages.entries()) for (const c of x.tool_calls || []) if (!body.messages.slice(i + 1).some((y) => y.tool_call_id === c.id)) return out({ error: { message: 'missing tool result' } }, 400);
    if (m.role === 'tool') return say('tool says: ' + text);
    if (/You are "Manager|\[From the office\]/.test(text)) { const id = (text.match(/delivered (T-\d+)/) || [])[1]; return say(id ? `Got it.\n<<accept ${id}>>` : 'Theo has it.\n<<assign Theo | Write a file>>\nWRITE\n<<end>>'); }
    if (/Stop now/.test(text)) return say('Stop now');
    if (/CALL \{/.test(text)) { const c = JSON.parse(text.match(/CALL (\{.*\})/)[1]); return call(c.name, c.args); }
    if (/NOTOOLS/.test(text)) return out({ error: { message: 'registry/x does not support tools' } }, 400);
    if (/TEXTTOOL/.test(text)) return say('<tool_call>{"name":"write_file"}</tool_call>');
    if (/WRITE/.test(text)) return call('write_file', { path: (text.match(/T-\d+/) || ['x'])[0] + '/a.txt', content: 'hello' });
    if (/THINK/.test(text)) return say('<think>Let me think</think>The answer');
    if (/LONG/.test(text)) return say('\u9577'.repeat(5500));
    if (/SLOW/.test(text)) return setTimeout(() => say('slow'), 8000).unref();
    say('model says: ' + text.split('\n').at(-1));
  });
  srv.listen(port, '127.0.0.1');
  return { seen, close: () => { srv.closeAllConnections(); srv.close(); } };
}
