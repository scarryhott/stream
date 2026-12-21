(function () {
  const statusEl = document.getElementById("mirror-live-status");
  const kpisEl = document.getElementById("mirror-kpis");
  const adapterGrid = document.getElementById("adapter-grid");
  const streamList = document.getElementById("mirror-stream-list");
  const broadcastForm = document.getElementById("broadcast-form");
  const ingestForm = document.getElementById("ingest-form");
  const btnPullBsky = document.getElementById("btn-pull-bsky");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3200);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function badgeClass(status) {
    if (status === "LIVE_OPEN" || status === "MIRRORED_LIVE" || status === "OPEN_FEED_LIVE") return "badge live";
    if (status === "PUSH_CONFIGURED") return "badge push";
    return "badge";
  }

  function renderMirror(m) {
    if (!m) return;
    const c = m.counts || {};
    statusEl.textContent = `${c.openPullProtocolsLive || 0} open protocols live · ${c.pushAdaptersConfigured || 0} push APIs configured · ${c.totalItems || 0} mirrored items`;
    kpisEl.textContent = `${c.outboundMirrors || 0} outbound · ${c.inboundMirrors || 0} inbound · ${c.livePushDispatches || 0} live push dispatches`;

    adapterGrid.innerHTML = (m.adapters || [])
      .map(
        (a) => `
          <div class="adapter-tile">
            <div class="adapter-top">
              <span class="adapter-name">${esc(a.label)}</span>
              <span class="${badgeClass(a.status)}">${esc(a.status)}</span>
            </div>
            <div style="font-family:var(--font-mono);font-size:10.5px;color:var(--ink-muted);">
              ${esc(a.modality)}${a.handle ? ` · ${esc(a.handle)}` : ""}${a.envVars ? ` · env: ${esc(a.envVars.join(", "))}` : ""}
            </div>
            <div style="font-size:12px;color:var(--ink-secondary);line-height:1.45;">${esc(a.description)}</div>
          </div>
        `
      )
      .join("");

    const items = m.recentItems || [];
    if (!items.length) {
      streamList.innerHTML = `
        <div class="stream-item" style="color:var(--ink-muted);">
          <div><strong>0 entries mirrored yet.</strong> Broadcast your first open contract call above, submit a real request on <a href="/join">/join</a>, or mirror an external social reply back into the stream.</div>
        </div>
      `;
      return;
    }

    streamList.innerHTML = items
      .map((item) => {
        const mod = item.modalities || {};
        const intents = item.intents || {};
        const delivHtml = (item.deliveries || [])
          .filter((d) => d.status === "MIRRORED_LIVE" || d.status === "OPEN_FEED_LIVE" || d.status === "DISPATCH_ERROR")
          .map((d) => `<span class="${badgeClass(d.status)}">${esc(d.network)}: ${esc(d.status)}</span>`)
          .join(" ");

        const intentLinks = Object.entries(intents)
          .map(
            ([net, url]) =>
              `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" class="intent-link">Mirror → ${esc(net)} ↗</a>`
          )
          .join("");

        return `
          <article class="stream-item ${item.direction === "INBOUND_MIRROR" ? "inbound" : ""}" id="${esc(item.id)}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="${badgeClass(item.direction === "INBOUND_MIRROR" ? "LIVE_OPEN" : "PUSH_CONFIGURED")}">${esc(item.direction === "INBOUND_MIRROR" ? `INBOUND · ${item.sourceNetwork}` : item.kind)}</span>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${esc(item.mediaType || "text")}${item.budgetUsdc ? ` · ${item.budgetUsdc} USDC` : ""} · by ${esc(item.author)}</span>
              </div>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted);">${esc((item.ts || "").slice(0, 16).replace("T", " "))} · ${esc((item.contentHash || "").slice(0, 12))}</span>
            </div>

            <div style="font-family:var(--font-serif);font-size:20px;color:var(--ink);line-height:1.25;">${esc(item.title)}</div>
            <div style="font-size:14px;color:var(--ink-secondary);line-height:1.55;white-space:pre-wrap;">${esc(item.body)}</div>
            ${item.mediaUrl ? `<div style="font-family:var(--font-mono);font-size:12px;"><a href="${esc(item.mediaUrl)}" target="_blank" rel="noopener noreferrer">Attached ${esc(item.mediaType)}: ${esc(item.mediaUrl)} ↗</a></div>` : ""}
            ${item.sourceUrl ? `<div style="font-family:var(--font-mono);font-size:12px;"><a href="${esc(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">Source post: ${esc(item.sourceUrl)} ↗</a></div>` : ""}

            <div style="display:flex;flex-wrap:wrap;gap:6px;">${delivHtml}</div>

            ${intentLinks ? `<div class="intent-strip">${intentLinks}</div>` : ""}

            <details class="mode-details">
              <summary>Inspect multi-modal mirror packs (Thread · Longform · IG/TikTok/YouTube Caption · Nostr NIP-01 · ActivityPub)</summary>
              <pre class="mode-pre">--- THREAD ---
${esc((mod.thread || []).join("\n\n"))}

--- VISUAL / SHORT VIDEO CAPTION (IG / TikTok / YouTube) ---
${esc(mod.visualCaption || "")}

--- LONGFORM (Reddit / LinkedIn / Moltbook) ---
${esc(mod.longform || "")}

--- NOSTR NIP-01 EVENT ---
${esc(JSON.stringify(mod.nostrEvent || {}, null, 2))}</pre>
            </details>
          </article>
        `;
      })
      .join("");
  }

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  broadcastForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btn-broadcast");
    btn.disabled = true;
    try {
      const out = await apiPost("/api/mirror/broadcast", {
        kind: document.getElementById("b-kind").value,
        mediaType: document.getElementById("b-media-type").value,
        title: document.getElementById("b-title").value.trim(),
        body: document.getElementById("b-body").value.trim(),
        mediaUrl: document.getElementById("b-media-url").value.trim() || null,
        budgetUsdc: document.getElementById("b-budget").value !== "" ? Number(document.getElementById("b-budget").value) : null,
        tags: document.getElementById("b-tags").value
      });
      document.getElementById("b-title").value = "";
      document.getElementById("b-body").value = "";
      document.getElementById("b-media-url").value = "";
      document.getElementById("b-budget").value = "";
      renderMirror(out.mirrorNetwork);
      showToast(`Mirrored across 4 open protocols + ${out.livePushCount} live push APIs (+ 1-click social intents ready)`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  ingestForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btn-ingest");
    btn.disabled = true;
    try {
      const out = await apiPost("/api/mirror/ingest", {
        sourceNetwork: document.getElementById("i-network").value,
        author: document.getElementById("i-author").value.trim(),
        sourceUrl: document.getElementById("i-url").value.trim() || null,
        body: document.getElementById("i-body").value.trim(),
        objection: document.getElementById("i-objection").value.trim()
      });
      document.getElementById("i-author").value = "";
      document.getElementById("i-url").value = "";
      document.getElementById("i-body").value = "";
      document.getElementById("i-objection").value = "";
      renderMirror(out.mirrorNetwork);
      showToast(`External reply mirrored into open stream & real sales feedback loop`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  btnPullBsky.addEventListener("click", async () => {
    btnPullBsky.disabled = true;
    try {
      const out = await apiPost("/api/mirror/pull", { query: "slangstream" });
      renderMirror(out.mirrorNetwork);
      showToast(`Synced Bluesky public mentions: ${out.fetched} scanned, ${out.newlyMirrored} newly mirrored`);
    } catch (err) {
      showToast(err.message);
    } finally {
      btnPullBsky.disabled = false;
    }
  });

  async function init() {
    const res = await fetch("/api/mirror");
    const data = await res.json();
    renderMirror(data);

    const ev = new EventSource("/api/events");
    ev.addEventListener("state", (msg) => {
      try {
        const parsed = JSON.parse(msg.data);
        if (parsed.state?.mirrorNetwork) {
          renderMirror(parsed.state.mirrorNetwork);
        }
      } catch {
        // Ignore malformed SSE
      }
    });
  }

  init();
})();
