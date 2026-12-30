import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const API_PATH = "/api/operator/handoffs";
const PANEL_PATH = "/operator/handoffs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digest = (text) => createHash("sha256").update(text).digest();

const panel = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stream handoffs</title>
<style>
body{max-width:44rem;margin:auto;padding:1.5rem;font:1rem/1.5 system-ui,sans-serif;color:#152433}
fieldset{display:grid;gap:.6rem;margin:1rem 0;padding:1rem;border:1px solid #789}
input,select,button{font:inherit;padding:.35rem}input{max-width:100%}li{margin-bottom:.8rem;overflow-wrap:anywhere}
</style>
<h1>Stream handoffs</h1>
<p>Record a local handoff and return a separate review to the same record.</p>
<form id="access">
  <label>Operator access key <input id="key" type="password" required autocomplete="off"></label>
  <button>Load handoffs</button>
</form>
<form id="record" hidden>
  <fieldset>
    <legend>Record handoff</legend>
    <label>Obligation <input name="obligation" required maxlength="160"></label>
    <label>Agreed place <input name="place" required maxlength="160"></label>
    <label>Observation time <input name="observedAt" type="datetime-local" required></label>
    <label>Evidence reference <input name="evidence" required maxlength="240"></label>
    <button>Save observation</button>
  </fieldset>
</form>
<form id="review" hidden>
  <fieldset>
    <legend>Return review</legend>
    <label>Handoff <select name="id" required></select></label>
    <label>Decision <select name="decision"><option value="verified">Verify</option><option value="disputed">Dispute</option></select></label>
    <label>Review evidence or reason <input name="reason" required maxlength="240"></label>
    <button>Save review</button>
  </fieldset>
</form>
<p id="status" role="status"></p>
<h2>Handoff history</h2>
<ul id="history"></ul>
<script>
const access = document.querySelector('#access');
const key = document.querySelector('#key');
const record = document.querySelector('#record');
const review = document.querySelector('#review');
const statusLine = document.querySelector('#status');
const history = document.querySelector('#history');
const choices = review.elements.namedItem('id');
let credential = '';
let pendingRecord;

async function request(payload) {
  const headers = { Authorization: 'Bearer ' + credential };
  const options = { headers, cache: 'no-store' };
  if (payload) {
    headers['Content-Type'] = 'application/json';
    options.method = 'POST';
    options.body = JSON.stringify(payload);
  }
  const response = await fetch('/api/operator/handoffs', options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function refresh() {
  const { role, handoffs } = await request();
  record.hidden = role !== 'observer';
  review.hidden = role !== 'reviewer' || !handoffs.some(handoff => !handoff.review);
  history.replaceChildren();
  choices.replaceChildren();
  for (const handoff of handoffs) {
    const item = document.createElement('li');
    const observation = handoff.observation;
    const resolution = handoff.review
      ? handoff.review.decision + ' · ' + handoff.review.reason
      : 'Awaiting independent review';
    item.textContent = [observation.obligation, observation.place, observation.observedAt, observation.evidence, resolution].join(' · ');
    history.append(item);
    if (!handoff.review) choices.add(new Option(observation.obligation + ' · ' + observation.place, observation.id));
  }
}

function bind(form, action) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await action(Object.fromEntries(new FormData(form)));
    } catch (error) {
      statusLine.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

bind(access, async () => {
  credential = key.value;
  key.value = '';
  pendingRecord = undefined;
  record.hidden = true;
  review.hidden = true;
  history.replaceChildren();
  choices.replaceChildren();
  await refresh();
  statusLine.textContent = 'Handoffs loaded.';
});

bind(record, async (values) => {
  values.observedAt = new Date(values.observedAt).toISOString();
  const submission = JSON.stringify(values);
  if (pendingRecord?.submission !== submission) pendingRecord = { submission, id: crypto.randomUUID() };
  await request({ ...values, id: pendingRecord.id });
  pendingRecord = undefined;
  record.reset();
  await refresh();
  statusLine.textContent = 'Observation saved.';
});

bind(review, async (values) => {
  await request(values);
  review.reset();
  await refresh();
  statusLine.textContent = 'Review returned.';
});
</script>
</html>`;

function respond(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readEvent(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// Link a complete record into place without replacing an existing receipt.
function saveEvent(file, fields) {
  const temporary = path.join(path.dirname(file), "." + randomUUID());
  const record = { ...fields, recordedAt: new Date().toISOString() };
  const fd = fs.openSync(temporary, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(record));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    try {
      fs.linkSync(temporary, file);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const existing = readEvent(file);
      const matches = Object.entries(fields).every(([key, value]) => existing?.[key] === value);
      return matches ? { status: 200, record: existing } : { status: 409 };
    }
    const directory = fs.openSync(path.dirname(file), "r");
    try {
      fs.fsyncSync(directory);
    } finally {
      fs.closeSync(directory);
    }
    return { status: 201, record };
  } finally {
    fs.unlinkSync(temporary);
  }
}

const shortText = (value, limit) => typeof value === "string" && value.trim() && value.trim().length <= limit
  ? value.trim()
  : null;

export function createOperatorHandoffs(env = process.env) {
  const { OPERATOR_HANDOFF_DIR: directory, OPERATOR_OBSERVER_KEY: observer, OPERATOR_REVIEWER_KEY: reviewer } = env;
  const enabled = path.isAbsolute(directory || "") && observer?.length >= 32 &&
    reviewer?.length >= 32 && observer !== reviewer;
  const observerHash = enabled ? digest(observer) : null;
  const reviewerHash = enabled ? digest(reviewer) : null;
  const eventFile = (id, kind) => path.join(directory, id + "." + kind + ".json");
  const fail = (res, code, error) => respond(res, code, { error });

  return async (req, res, pathname, readJsonBody) => {
    if (pathname !== PANEL_PATH && pathname !== API_PATH) return false;
    if (!enabled) {
      fail(res, 404, "Operator handoffs are disabled.");
      return true;
    }

    if (pathname === PANEL_PATH && req.method === "GET") {
      respond(res, 200, panel, "text/html; charset=utf-8");
      return true;
    }

    const authorization = req.headers.authorization || "";
    const supplied = digest(authorization.startsWith("Bearer ") ? authorization.slice(7) : "");
    const role = timingSafeEqual(supplied, observerHash) ? "observer"
      : timingSafeEqual(supplied, reviewerHash) ? "reviewer" : null;
    if (!role) {
      fail(res, 401, "Operator access required.");
      return true;
    }

    try {
      if (pathname !== API_PATH || !["GET", "POST"].includes(req.method)) {
        fail(res, 405, "Method not allowed.");
        return true;
      }
      if (req.method === "GET") {
        const suffix = ".observation.json";
        const handoffs = fs.readdirSync(directory)
          .filter((name) => name.endsWith(suffix) && UUID.test(name.slice(0, -suffix.length)))
          .map((name) => {
            const id = name.slice(0, -suffix.length);
            return { observation: readEvent(eventFile(id, "observation")), review: readEvent(eventFile(id, "review")) };
          })
          .sort((a, b) => b.observation.recordedAt.localeCompare(a.observation.recordedAt));
        respond(res, 200, { role, handoffs });
        return true;
      }

      if (req.headers["content-type"] !== "application/json") {
        fail(res, 415, "Send application/json.");
        return true;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        fail(res, 400, "Invalid observation or review.");
        return true;
      }
      if (typeof body?.id !== "string" || !UUID.test(body.id)) {
        fail(res, 400, "A version 4 handoff ID is required.");
        return true;
      }
      const id = body.id.toLowerCase();
      let result;
      if (role === "observer") {
        const obligation = shortText(body.obligation, 160);
        const place = shortText(body.place, 160);
        const evidence = shortText(body.evidence, 240);
        const timestamp = typeof body.observedAt === "string" && Date.parse(body.observedAt);
        if (!obligation || !place || !evidence || !Number.isFinite(timestamp)) {
          fail(res, 400, "Obligation, place, observation time and evidence are required.");
          return true;
        }
        result = saveEvent(eventFile(id, "observation"), {
          id, obligation, place, evidence, observedAt: new Date(timestamp).toISOString(), role
        });
      } else {
        const reason = shortText(body.reason, 240);
        if (!reason || !["verified", "disputed"].includes(body.decision)) {
          fail(res, 400, "A review decision and evidence or reason are required.");
          return true;
        }
        if (!readEvent(eventFile(id, "observation"))) {
          fail(res, 404, "Handoff not found.");
          return true;
        }
        result = saveEvent(eventFile(id, "review"), { id, decision: body.decision, reason, role });
      }
      if (result.status === 409) fail(res, 409, "A different record already exists for this handoff.");
      else respond(res, result.status, result.record);
    } catch {
      fail(res, 503, "Handoff storage is unavailable.");
    }
    return true;
  };
}
