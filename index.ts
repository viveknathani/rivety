import express from "express";
import { createClient } from "rivetkit/client";
import type { registry } from "./runtime.js";

const app = express();
const port = 3000;
const rivet = createClient<typeof registry>("http://127.0.0.1:6420");

app.use(express.json());

const directory = () => rivet.userDirectory.getOrCreate(["all-users"]);
const userAgent = (name: string) => rivet.agent.getOrCreate([name]);

app.get("/api/users", async (_request, response, next) => {
  try { response.json(await directory().listUsers()); } catch (error) { next(error); }
});

app.post("/api/users", async (request, response, next) => {
  try {
    const name = await directory().addUser(String(request.body.name ?? ""));
    response.status(201).json(await userAgent(name).getProfile());
  } catch (error) { next(error); }
});

app.get("/api/users/:name", async (request, response, next) => {
  try { response.json(await userAgent(request.params.name).getProfile()); } catch (error) { next(error); }
});

app.post("/api/users/:name/topics", async (request, response, next) => {
  try {
    response.json(await userAgent(request.params.name).addTopic(String(request.body.topic ?? "")));
  } catch (error) { next(error); }
});

app.delete("/api/users/:name/topics", async (request, response, next) => {
  try {
    response.json(await userAgent(request.params.name).removeTopic(String(request.body.topic ?? "")));
  } catch (error) { next(error); }
});

app.post("/api/users/:name/research", async (request, response, next) => {
  try { response.json(await userAgent(request.params.name).researchNow()); } catch (error) { next(error); }
});

app.post("/api/users/:name/schedule", async (request, response, next) => {
  try {
    response.json(await userAgent(request.params.name).scheduleResearch(Number(request.body.delaySeconds)));
  } catch (error) { next(error); }
});

app.get("/", (_request, response) => response.type("html").send(page));

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(400).json({ error: error instanceof Error ? error.message : "Something went wrong" });
});

app.listen(port, () => console.log(`Research agents UI: http://127.0.0.1:${port}`));

const page = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Research Agents</title>
  <style>
    :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; background: #090b10; color: #f7f7f8; }
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; background: radial-gradient(circle at 75% 0%, #19233c 0, transparent 34%), #090b10; }
    button, input { font: inherit; } button { cursor: pointer; }
    .shell { min-height: 100vh; display: grid; grid-template-columns: 280px 1fr; }
    aside { padding: 28px 20px; border-right: 1px solid #242832; background: rgba(12, 14, 20, .86); }
    .brand { margin: 0 0 6px; font-size: 18px; letter-spacing: -.02em; }
    .brand { margin-bottom: 24px; }
    form { display: flex; gap: 8px; }
    input { width: 100%; border: 1px solid #303642; border-radius: 10px; padding: 11px 12px; color: white; background: #11151d; outline: none; }
    input:focus { border-color: #778cff; box-shadow: 0 0 0 3px rgba(119, 140, 255, .12); }
    .primary { border: 0; border-radius: 10px; padding: 11px 14px; color: #090b10; background: #9ef0c0; font-weight: 700; }
    .users { margin-top: 22px; display: grid; gap: 6px; }
    .user { width: 100%; border: 0; border-radius: 10px; padding: 11px 12px; text-align: left; color: #b9bfca; background: transparent; }
    .user:hover, .user.active { color: white; background: #1b202b; }
    main { padding: 52px clamp(24px, 5vw, 72px); }
    .empty { min-height: 65vh; display: grid; place-content: center; text-align: center; color: #858b98; }
    .empty h2 { color: white; margin-bottom: 8px; }
    .header { display: flex; align-items: end; justify-content: space-between; gap: 20px; margin-bottom: 28px; }
    h1 { margin: 0; font-size: clamp(34px, 5vw, 58px); letter-spacing: -.055em; }
    .status { display: inline-flex; gap: 8px; align-items: center; color: #9ef0c0; font-size: 13px; }
    .status::before { content: ''; width: 8px; height: 8px; border-radius: 99px; background: currentColor; box-shadow: 0 0 16px currentColor; }
    .panel { padding: 20px; border: 1px solid #262c38; border-radius: 16px; background: rgba(17, 21, 29, .78); }
    .toolbar { display: grid; grid-template-columns: minmax(260px, 1fr) auto auto; gap: 10px; }
    .secondary { border: 1px solid #333a48; border-radius: 10px; padding: 10px 14px; color: white; background: #191e28; }
    .secondary:hover { border-color: #6577d5; }
    .secondary:disabled, .primary:disabled { cursor: wait; opacity: .55; }
    .topics { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
    .topic { border: 1px solid #344239; border-radius: 99px; padding: 7px 11px; color: #b9e6ca; background: #14231b; }
    .metrics { display: flex; gap: 28px; margin: 22px 0 14px; color: #8f96a3; font-size: 13px; }
    .metrics strong { display: block; color: white; font-size: 22px; }
    .findings { display: grid; gap: 12px; margin-top: 24px; }
    .finding { display: grid; grid-template-columns: 58px 1fr; gap: 18px; padding: 20px; border: 1px solid #252b36; border-radius: 14px; background: #0f131a; }
    .score { width: 52px; height: 52px; display: grid; place-items: center; border-radius: 14px; color: #9ef0c0; background: #17271e; font-size: 18px; font-weight: 800; }
    .finding h3 { margin: 0 0 7px; font-size: 17px; } .finding a { color: inherit; text-decoration: none; } .finding a:hover { color: #9ef0c0; }
    .meta { color: #767e8c; font-size: 12px; text-transform: uppercase; letter-spacing: .08em; }
    .summary { color: #b3bac6; line-height: 1.55; } .why { margin-bottom: 0; color: #8f9fb9; font-size: 13px; }
    .notice { min-height: 22px; margin-top: 12px; color: #f2b98c; font-size: 13px; }
    @media (max-width: 760px) { .shell { grid-template-columns: 1fr; } aside { border-right: 0; border-bottom: 1px solid #242832; } main { padding-top: 30px; } .toolbar { grid-template-columns: 1fr; } .finding { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <div class="shell">
    <aside>
      <h2 class="brand">Research Agents</h2>
      <form id="create-user-form"><input id="new-user" placeholder="New user name" autocomplete="off" /><button class="primary" title="Create user">+</button></form>
      <nav id="users" class="users"></nav>
    </aside>
    <main id="main"><div class="empty"><div><h2>No agent selected</h2><p>Create a user to spawn their research agent.</p></div></div></main>
  </div>
  <script>
    const state = { users: [], selected: null, profile: null, busy: false };
    const usersEl = document.querySelector('#users');
    const mainEl = document.querySelector('#main');
    async function api(path, options = {}) {
      const response = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...options });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Request failed');
      return body;
    }
    function escapeHtml(value) {
      return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
    }
    function renderUsers() {
      usersEl.innerHTML = state.users.map(name => '<button class="user ' + (name === state.selected ? 'active' : '') + '" data-user="' + encodeURIComponent(name) + '">' + escapeHtml(name) + '</button>').join('');
    }
    function renderProfile() {
      if (!state.profile) return;
      const p = state.profile;
      const findings = (p.findings || []).map(finding => '<article class="finding"><div class="score">' + Math.round(finding.relevanceScore || 0) + '</div><div><div class="meta">' + escapeHtml(finding.kind) + ' · ' + escapeHtml(finding.topic) + '</div><h3><a href="' + escapeHtml(finding.url) + '" target="_blank" rel="noreferrer">' + escapeHtml(finding.title) + '</a></h3><p class="summary">' + escapeHtml(finding.aiSummary || finding.summary) + '</p><p class="why"><strong>Why it matters:</strong> ' + escapeHtml(finding.whyItMatters || 'Not analyzed yet') + '</p></div></article>').join('');
      mainEl.innerHTML = '<section><div class="header"><div><div class="status">' + escapeHtml(p.status) + '</div><h1>' + escapeHtml(p.userId) + '</h1></div></div><div class="panel"><form id="topic-form" class="toolbar"><input id="topic" placeholder="Add a research topic" /><button class="primary" ' + (state.busy ? 'disabled' : '') + '>Add topic</button><button type="button" class="secondary" id="research" ' + (state.busy ? 'disabled' : '') + '>Research now</button></form><div class="topics">' + p.topics.map(topic => '<button class="topic" data-topic="' + encodeURIComponent(topic) + '" title="Remove topic">' + escapeHtml(topic) + ' ×</button>').join('') + '</div><div class="metrics"><span><strong>' + p.researchRuns + '</strong>runs</span><span><strong>' + (p.findings || []).length + '</strong>findings</span></div><div id="notice" class="notice"></div></div><div class="findings">' + findings + '</div></section>';
    }
    async function selectUser(name) {
      state.selected = name;
      state.profile = await api('/api/users/' + encodeURIComponent(name));
      renderUsers(); renderProfile();
    }
    async function run(action) {
      state.busy = true; renderProfile();
      try { await action(); await selectUser(state.selected); }
      catch (error) { const notice = document.querySelector('#notice'); if (notice) notice.textContent = error.message; }
      finally { state.busy = false; renderProfile(); }
    }
    document.querySelector('#create-user-form').addEventListener('submit', async event => {
      event.preventDefault();
      const input = document.querySelector('#new-user'); const name = input.value.trim(); if (!name) return;
      const profile = await api('/api/users', { method: 'POST', body: JSON.stringify({ name }) });
      input.value = ''; state.users = await api('/api/users'); state.profile = profile; state.selected = profile.userId; renderUsers(); renderProfile();
    });
    usersEl.addEventListener('click', event => { const button = event.target.closest('[data-user]'); if (button) selectUser(decodeURIComponent(button.dataset.user)); });
    mainEl.addEventListener('submit', event => {
      if (event.target.id !== 'topic-form') return; event.preventDefault();
      const topic = document.querySelector('#topic').value.trim();
      if (topic) run(() => api('/api/users/' + encodeURIComponent(state.selected) + '/topics', { method: 'POST', body: JSON.stringify({ topic }) }));
    });
    mainEl.addEventListener('click', event => {
      if (event.target.id === 'research') run(() => api('/api/users/' + encodeURIComponent(state.selected) + '/research', { method: 'POST' }));
      const topic = event.target.closest('[data-topic]');
      if (topic) run(() => api('/api/users/' + encodeURIComponent(state.selected) + '/topics', { method: 'DELETE', body: JSON.stringify({ topic: decodeURIComponent(topic.dataset.topic) }) }));
    });
    api('/api/users').then(users => { state.users = users; renderUsers(); if (users[0]) selectUser(users[0]); });
  </script>
</body>
</html>`;
