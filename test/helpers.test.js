const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore } = require('../src/state');

const ev = (name, extra = {}) => ({ hook_event_name: name, session_id: 's1', project: 'p', ...extra });

test('sub-agents are not tracked unless the owner turns them on', () => {
  const s = createStore();
  s.apply(ev('UserPromptSubmit', { task: 'x' }), 0);
  s.apply(ev('SubagentStart', { agent_id: 'a1', agent_type: 'Explore' }), 1);
  assert.deepEqual(s.roster(2)[0].helpers, []);
});

test('lists each sub-agent with what it does, and it goes away after finishing', () => {
  const s = createStore();
  s.setHelpers(true);
  s.apply(ev('UserPromptSubmit', { task: 'x' }), 0);
  s.apply(ev('SubagentStart', { agent_id: 'a1', agent_type: 'Explore' }), 1000);
  s.apply(ev('PreToolUse', { agent_id: 'a1', tool_name: 'Read', tool_input: { file_path: 'C:/x/uno.js' } }), 2000);
  let h = s.roster(3000)[0].helpers;
  assert.equal(h.length, 1);
  assert.deepEqual([h[0].type, h[0].mood, h[0].line], ['Explore', 'working', 'Leyendo uno.js']);
  s.apply(ev('SubagentStop', { agent_id: 'a1' }), 4000);
  assert.equal(s.roster(5000)[0].helpers[0].mood, 'ended');
  s.tick(4000 + 21000);
  assert.deepEqual(s.roster(26000)[0].helpers, []);
});

test('a permission asked by a sub-agent is attributed to it, and only when it can be told', () => {
  const s = createStore();
  s.setHelpers(true);
  s.apply(ev('UserPromptSubmit', { task: 'x' }), 0);
  s.apply(ev('SubagentStart', { agent_id: 'a1', agent_type: 'Explore' }), 1);
  s.apply(ev('PreToolUse', { agent_id: 'a1', tool_name: 'Bash', detail: 'ls' }), 2);
  const shown = s.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }), 3);
  assert.equal(shown.mood, 'needs-you');
  assert.match(shown.line, /^Sub-agente Explore necesita tu permiso para usar Bash/);
  assert.equal(s.roster(4)[0].helpers[0].mood, 'asking');
  s.apply(ev('PostToolUse', { agent_id: 'a1', tool_name: 'Bash' }), 5);
  assert.equal(s.roster(6)[0].helpers[0].mood, 'working');
  // Two sub-agents with the same tool: it cannot be told, so the alert stays plain.
  const t = createStore();
  t.setHelpers(true);
  t.apply(ev('UserPromptSubmit', { task: 'x' }), 0);
  for (const id of ['a1', 'a2']) t.apply(ev('PreToolUse', { agent_id: id, tool_name: 'Bash' }), 1);
  const plain = t.apply(ev('Notification', { notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash' }), 2);
  assert.equal(plain.line, 'Necesito tu permiso para usar Bash');
});

test('turning the switch off forgets the sub-agents, and finishing the request clears them', () => {
  const s = createStore();
  s.setHelpers(true);
  s.apply(ev('UserPromptSubmit', { task: 'x' }), 0);
  s.apply(ev('SubagentStart', { agent_id: 'a1', agent_type: 'Plan' }), 1);
  s.apply(ev('Stop'), 2);
  assert.deepEqual(s.roster(3)[0].helpers, []);
  s.apply(ev('SubagentStart', { agent_id: 'a2', agent_type: 'Plan' }), 4);
  s.setHelpers(false);
  assert.deepEqual(s.roster(5)[0].helpers, []);
});
