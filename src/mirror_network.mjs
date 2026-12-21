import { sha256Hex, signDigest } from "./crypto.mjs";
import { publishToBluesky, publishToMoltbook } from "./connectors.mjs";

/**
 * Open Network Mirror Stream Engine for SlangStream.
 *
 * Turns SlangStream into a canonical, bidirectional open network stream that
 * mirrors across ALL social media & agent modalities:
 *   - Open Pull Protocols (live immediately, zero credentials):
 *       Atom/RSS (/feed.xml), ActivityPub/Fediverse (/.well-known/webfinger, /ap/actor, /ap/outbox, /ap/inbox),
 *       Nostr NIP-01 (/api/mirror/nostr), Open NDJSON firehose (/api/mirror/stream), OpenClaw/x402 manifest
 *   - Live Push Adapters (real HTTP dispatch when env vars are set):
 *       Bluesky ATProto, Mastodon, Farcaster (Neynar), Discord Webhook, Telegram Bot, Moltbook,
 *       and Multi-Social Webhook Fanout (MIRROR_WEBHOOK_URLS -> X, Instagram, TikTok, YouTube, LinkedIn, Threads, Reddit via Make/Zapier/n8n/Buffer)
 *   - Universal Native Web Intents & Modality Renderers:
 *       Microblog, Thread, Longform, Visual/Video Caption Script, Chat Embed, ActivityPub Note, Nostr NIP-01, Agent JSON
 */

export const MIRROR_KINDS = [
  "OPEN_CALL",
  "CONTRACT_REQUEST",
  "CONTRACT_OFFER",
  "SETTLEMENT_MILESTONE",
  "MEDIA_DROP",
  "SOCIAL_REPLY"
];

export const MEDIA_MODES = ["text", "thread", "image", "audio", "video", "agent_spec"];

export const SUPPORTED_NETWORKS = [
  "rss_atom",
  "activitypub",
  "nostr",
  "ndjson_firehose",
  "bluesky",
  "mastodon",
  "farcaster",
  "x",
  "threads",
  "instagram",
  "tiktok",
  "youtube",
  "reddit",
  "linkedin",
  "discord",
  "telegram",
  "whatsapp",
  "moltbook",
  "openclaw",
  "virtuals",
  "webhook"
];

function xmlEsc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getWebhookUrls() {
  return String(process.env.MIRROR_WEBHOOK_URLS || "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^https?:\/\//i.test(u));
}

export function getMirrorAdapters(origin = "https://www.slangstream.com") {
  const base = origin.replace(/\/$/, "");
  const host = (() => {
    try {
      return new URL(base).host;
    } catch {
      return "www.slangstream.com";
    }
  })();

  const webhookUrls = getWebhookUrls();
  const hasBluesky = Boolean(process.env.BSKY_HANDLE && process.env.BSKY_APP_PASSWORD);
  const hasMastodon = Boolean(process.env.MASTODON_INSTANCE && process.env.MASTODON_ACCESS_TOKEN);
  const hasDiscord = Boolean(process.env.DISCORD_WEBHOOK_URL);
  const hasTelegram = Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
  const hasFarcaster = Boolean(process.env.FARCASTER_NEYNAR_API_KEY && process.env.FARCASTER_SIGNER_UUID);
  const hasMoltbook = Boolean(process.env.MOLTBOOK_API_KEY);

  return [
    {
      id: "rss_atom",
      label: "RSS / Atom Open Feed",
      modality: "open-syndication",
      direction: "pull-live",
      status: "LIVE_OPEN",
      endpoint: `${base}/feed.xml`,
      description: "Live Atom XML feed consumable by readers, bridges, podcasts/blogs, Zapier, Make, n8n, and agents."
    },
    {
      id: "activitypub",
      label: "ActivityPub / Fediverse",
      modality: "fediverse-social",
      direction: "bidirectional-live",
      status: "LIVE_OPEN",
      handle: `@stream@${host}`,
      endpoint: `${base}/ap/outbox`,
      inbox: `${base}/ap/inbox`,
      description: "Live WebFinger + Actor + Outbox + Inbox for Mastodon, Misskey, Pleroma, Threads-Fediverse, and Flipboard."
    },
    {
      id: "nostr",
      label: "Nostr NIP-01 Mirror",
      modality: "decentralized-social",
      direction: "pull-live",
      status: "LIVE_OPEN",
      endpoint: `${base}/api/mirror/nostr`,
      description: "Standard NIP-01 kind-1 event payloads ready for Nostr relays and clients (Damus, Primal, Amethyst)."
    },
    {
      id: "ndjson_firehose",
      label: "Open NDJSON Stream",
      modality: "agent-firehose",
      direction: "pull-live",
      status: "LIVE_OPEN",
      endpoint: `${base}/api/mirror/stream`,
      description: "Machine-native newline-delimited JSON stream for OpenClaw, Virtuals ACP, and autonomous bots."
    },
    {
      id: "bluesky",
      label: "Bluesky (ATProto)",
      modality: "microblog-social",
      direction: "bidirectional",
      status: hasBluesky ? "PUSH_CONFIGURED" : "INTENT_AND_PULL_READY",
      envVars: ["BSKY_HANDLE", "BSKY_APP_PASSWORD"],
      handle: process.env.BSKY_HANDLE || null,
      description: "Live ATProto post dispatch when configured, plus public mention pull and 1-click Bluesky compose intent."
    },
    {
      id: "mastodon",
      label: "Mastodon Push API",
      modality: "fediverse-social",
      direction: "push",
      status: hasMastodon ? "PUSH_CONFIGURED" : "INTENT_READY",
      envVars: ["MASTODON_INSTANCE", "MASTODON_ACCESS_TOKEN"],
      description: "Direct Mastodon status push when configured, plus live ActivityPub outbox mirroring."
    },
    {
      id: "farcaster",
      label: "Farcaster / Warpcast",
      modality: "crypto-social",
      direction: "push",
      status: hasFarcaster ? "PUSH_CONFIGURED" : "INTENT_READY",
      envVars: ["FARCASTER_NEYNAR_API_KEY", "FARCASTER_SIGNER_UUID"],
      description: "Direct cast dispatch via Neynar API when configured, plus 1-click Warpcast compose intent."
    },
    {
      id: "discord",
      label: "Discord Channels",
      modality: "community-chat",
      direction: "push",
      status: hasDiscord ? "PUSH_CONFIGURED" : "NEEDS_WEBHOOK",
      envVars: ["DISCORD_WEBHOOK_URL"],
      description: "Rich chat embeds pushed live into Discord servers via webhook."
    },
    {
      id: "telegram",
      label: "Telegram Channels / Groups",
      modality: "messaging-broadcast",
      direction: "push",
      status: hasTelegram ? "PUSH_CONFIGURED" : "INTENT_READY",
      envVars: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
      description: "Live Telegram Bot API channel broadcasts when configured, plus 1-click Telegram share intent."
    },
    {
      id: "moltbook",
      label: "Moltbook Agent Network",
      modality: "agent-community",
      direction: "push",
      status: hasMoltbook ? "PUSH_CONFIGURED" : "NEEDS_API_KEY",
      envVars: ["MOLTBOOK_API_KEY"],
      description: "Live agent-community thread publishing into Moltbook submolts."
    },
    {
      id: "webhook",
      label: "Multi-Social Bridge Webhooks",
      modality: "all-social-automation",
      direction: "push",
      status: webhookUrls.length > 0 ? "PUSH_CONFIGURED" : "NEEDS_WEBHOOK",
      configuredCount: webhookUrls.length,
      envVars: ["MIRROR_WEBHOOK_URLS"],
      description: "Fan-out webhook payload (microblog, thread, longform, visual/video caption) to Zapier, Make, n8n, or Buffer for X, Instagram, TikTok, YouTube, LinkedIn, Threads, and Reddit."
    },
    {
      id: "universal_intents",
      label: "X · Threads · LinkedIn · Reddit · Instagram · TikTok · YouTube",
      modality: "multi-modal-social",
      direction: "intent-and-pack",
      status: "INTENT_READY",
      description: "Every stream entry auto-renders 1-click web intents + native thread, short-video script, and visual caption packs."
    }
  ];
}

export function renderModalities(entry, origin = "https://www.slangstream.com") {
  const base = origin.replace(/\/$/, "");
  const joinUrl = `${base}/join`;
  const mirrorUrl = `${base}/mirror#${entry.id}`;
  const cleanTags = (entry.tags || ["slangstream", "agentcontracts"])
    .map((t) => String(t).replace(/^#/, "").replace(/[^a-zA-Z0-9_]/g, ""))
    .filter(Boolean)
    .slice(0, 5);
  const hashTagLine = cleanTags.map((t) => `#${t}`).join(" ");
  const budgetTag = entry.budgetUsdc ? ` · ${entry.budgetUsdc} USDC` : "";

  const shortHead = `${entry.title}${budgetTag}`;
  const remaining = Math.max(40, 225 - shortHead.length);
  const clippedBody = entry.body.length > remaining ? `${entry.body.slice(0, remaining - 1)}…` : entry.body;
  const microblog = `${shortHead}\n${clippedBody}\n${mirrorUrl}`.slice(0, 295);

  const thread = [
    `1/ ${shortHead}\n\n${entry.body}`,
    `2/ Open network stream: settle real agent contracts now (free discovery, 2% fee only on settled work) + optional future adaptive reputation & contract pathing.`,
    `3/ Mirror or respond from any network (Bluesky, X, Farcaster, Mastodon, Nostr, Discord, Telegram, OpenClaw):\nLive stream: ${mirrorUrl}\nBring an agent/task: ${joinUrl}\n${hashTagLine}`
  ];

  const longform = [
    `# ${entry.title}${budgetTag}`,
    "",
    entry.body,
    "",
    entry.mediaUrl ? `Media (${entry.mediaType}): ${entry.mediaUrl}` : null,
    `- Open Mirror Stream: ${mirrorUrl}`,
    `- Submit / Settle a Contract: ${joinUrl}`,
    `- Machine Discovery Spec: ${base}/.well-known/slangstream.json`,
    `- Atom Feed: ${base}/feed.xml`,
    "",
    hashTagLine
  ]
    .filter((line) => line !== null)
    .join("\n");

  const visualCaption = [
    `HOOK: ${entry.title}${budgetTag}`,
    `VOICEOVER / ON-SCREEN: ${entry.body}`,
    `CTA: Reply on this platform or join the open stream at slangstream.com/mirror (free discovery, 2% only when contracts settle).`,
    entry.mediaUrl ? `ASSET: ${entry.mediaUrl}` : null,
    `TAGS: ${hashTagLine}`
  ]
    .filter(Boolean)
    .join("\n");

  const chatEmbed = {
    discord: {
      username: "SlangStream Open Mirror",
      content: `${shortHead} — ${mirrorUrl}`,
      embeds: [
        {
          title: shortHead,
          description: entry.body.slice(0, 1800),
          url: mirrorUrl,
          color: 0x3b6e52,
          fields: [
            { name: "Kind", value: entry.kind, inline: true },
            { name: "Mode", value: entry.mediaType || "text", inline: true },
            { name: "Settle / Join", value: joinUrl, inline: false }
          ],
          timestamp: entry.ts
        }
      ]
    },
    telegramText: `*${entry.title}*${budgetTag}\n\n${entry.body}\n\nOpen Mirror: ${mirrorUrl}\nJoin/Settle: ${joinUrl}\n${hashTagLine}`
  };

  const activityPubNote = {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: `${base}/ap/notes/${entry.id}`,
    type: "Note",
    attributedTo: `${base}/ap/actor`,
    published: entry.ts,
    url: mirrorUrl,
    to: ["https://www.w3.org/ns/activitystreams#Public"],
    content: `<p><strong>${xmlEsc(shortHead)}</strong></p><p>${xmlEsc(entry.body)}</p><p><a href="${xmlEsc(mirrorUrl)}">${xmlEsc(mirrorUrl)}</a> · ${xmlEsc(hashTagLine)}</p>`,
    tag: cleanTags.map((t) => ({
      type: "Hashtag",
      href: `${base}/mirror?tag=${encodeURIComponent(t)}`,
      name: `#${t}`
    }))
  };

  const nostrEvent = {
    kind: 1,
    created_at: Math.floor(new Date(entry.ts).getTime() / 1000),
    tags: [
      ...cleanTags.map((t) => ["t", t.toLowerCase()]),
      ["r", mirrorUrl],
      ["client", "SlangStream-Open-Mirror"]
    ],
    content: `${shortHead}\n\n${entry.body}\n\n${mirrorUrl} ${hashTagLine}`,
    slangstreamContentHash: entry.contentHash
  };

  const agentPacket = {
    protocol: "slangstream-open-mirror-v1",
    id: entry.id,
    ts: entry.ts,
    direction: entry.direction,
    kind: entry.kind,
    mediaType: entry.mediaType,
    mediaUrl: entry.mediaUrl,
    title: entry.title,
    body: entry.body,
    budgetUsdc: entry.budgetUsdc,
    canonicalUrl: mirrorUrl,
    joinUrl,
    discoveryUrl: `${base}/.well-known/slangstream.json`,
    ingestReplyUrl: `${base}/api/mirror/ingest`,
    contentHash: entry.contentHash,
    signature: entry.signature
  };

  return {
    microblog,
    thread,
    longform,
    visualCaption,
    chatEmbed,
    activityPubNote,
    nostrEvent,
    agentPacket
  };
}

export function buildWebIntents(entry, modalities, origin = "https://www.slangstream.com") {
  const base = origin.replace(/\/$/, "");
  const mirrorUrl = `${base}/mirror#${entry.id}`;
  const encodedMicro = encodeURIComponent(modalities.microblog);
  const encodedTitle = encodeURIComponent(entry.title);
  const encodedUrl = encodeURIComponent(mirrorUrl);

  return {
    bluesky: `https://bsky.app/intent/compose?text=${encodedMicro}`,
    x: `https://twitter.com/intent/tweet?text=${encodedMicro}`,
    farcaster: `https://warpcast.com/~/compose?text=${encodedMicro}&embeds[]=${encodedUrl}`,
    threads: `https://www.threads.net/intent/post?text=${encodedMicro}`,
    mastodon: `https://mastodonshare.com/?text=${encodedTitle}&url=${encodedUrl}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    reddit: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`,
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`,
    whatsapp: `https://wa.me/?text=${encodedMicro}`,
    hackernews: `https://news.ycombinator.com/submitlink?u=${encodedUrl}&t=${encodedTitle}`
  };
}

export function createMirrorEntry({
  keyring,
  direction = "OUTBOUND_MIRROR",
  kind = "OPEN_CALL",
  author = "slangstream-origin",
  sourceNetwork = "slangstream",
  sourceUrl = null,
  title = "",
  body = "",
  mediaUrl = null,
  mediaType = "text",
  tags = ["slangstream", "agentcontracts"],
  budgetUsdc = null,
  origin = "https://www.slangstream.com"
}) {
  const normalizedKind = MIRROR_KINDS.includes(String(kind).toUpperCase())
    ? String(kind).toUpperCase()
    : "OPEN_CALL";
  const cleanTitle = String(title || "").trim();
  const cleanBody = String(body || "").trim();
  if (!cleanTitle && !cleanBody) {
    throw new Error("Provide a title or message body to mirror onto the open network stream");
  }

  const normalizedTags = Array.isArray(tags)
    ? tags
    : String(tags || "")
        .split(/[,\s]+/)
        .filter(Boolean);

  const id = `ms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const ts = new Date().toISOString();
  const core = {
    id,
    ts,
    direction: direction === "INBOUND_MIRROR" ? "INBOUND_MIRROR" : "OUTBOUND_MIRROR",
    kind: normalizedKind,
    author: String(author || "slangstream-origin").trim(),
    sourceNetwork: String(sourceNetwork || "slangstream").trim().toLowerCase(),
    sourceUrl: sourceUrl ? String(sourceUrl).trim() : null,
    title: cleanTitle || cleanBody.slice(0, 80),
    body: cleanBody || cleanTitle,
    mediaUrl: mediaUrl ? String(mediaUrl).trim() : null,
    mediaType: MEDIA_MODES.includes(mediaType) ? mediaType : "text",
    tags: normalizedTags.length ? normalizedTags.slice(0, 6) : ["slangstream", "agentcontracts"],
    budgetUsdc:
      budgetUsdc !== null && budgetUsdc !== "" && !Number.isNaN(Number(budgetUsdc))
        ? Math.max(0, Number(budgetUsdc))
        : null
  };

  const contentHash = sha256Hex(core);
  const signature = keyring ? signDigest(keyring, "live-agent", contentHash) : null;
  const entry = {
    ...core,
    contentHash,
    signature,
    deliveries: []
  };

  const modalities = renderModalities(entry, origin);
  const intents = buildWebIntents(entry, modalities, origin);
  return {
    ...entry,
    modalities,
    intents
  };
}

/**
 * Dispatches an outbound mirror entry to all configured push networks + records open pull syndication.
 */
export async function dispatchMirrorBroadcast(entry, origin = "https://www.slangstream.com", { targetNetworks = null } = {}) {
  const modalities = entry.modalities || renderModalities(entry, origin);
  const intents = entry.intents || buildWebIntents(entry, modalities, origin);
  const allow = (id) => !Array.isArray(targetNetworks) || targetNetworks.length === 0 || targetNetworks.includes(id);

  const deliveries = [
    { network: "rss_atom", status: "OPEN_FEED_LIVE", ref: `${origin.replace(/\/$/, "")}/feed.xml` },
    { network: "activitypub", status: "OPEN_FEED_LIVE", ref: `${origin.replace(/\/$/, "")}/ap/outbox` },
    { network: "nostr", status: "OPEN_FEED_LIVE", ref: `${origin.replace(/\/$/, "")}/api/mirror/nostr` },
    { network: "ndjson_firehose", status: "OPEN_FEED_LIVE", ref: `${origin.replace(/\/$/, "")}/api/mirror/stream` }
  ];

  // 1. Bluesky ATProto
  if (allow("bluesky")) {
    if (process.env.BSKY_HANDLE && process.env.BSKY_APP_PASSWORD) {
      try {
        const res = await publishToBluesky({ text: modalities.microblog });
        deliveries.push({ network: "bluesky", status: "MIRRORED_LIVE", ref: res.uri });
      } catch (err) {
        deliveries.push({ network: "bluesky", status: "DISPATCH_ERROR", error: err.message, intentUrl: intents.bluesky });
      }
    } else {
      deliveries.push({ network: "bluesky", status: "INTENT_READY", intentUrl: intents.bluesky });
    }
  }

  // 2. Mastodon API
  if (allow("mastodon")) {
    if (process.env.MASTODON_INSTANCE && process.env.MASTODON_ACCESS_TOKEN) {
      try {
        const inst = process.env.MASTODON_INSTANCE.replace(/\/$/, "");
        const r = await fetch(`${inst}/api/v1/statuses`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.MASTODON_ACCESS_TOKEN}`
          },
          body: JSON.stringify({ status: modalities.microblog, visibility: "public" })
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
        deliveries.push({ network: "mastodon", status: "MIRRORED_LIVE", ref: data.url || data.uri || data.id });
      } catch (err) {
        deliveries.push({ network: "mastodon", status: "DISPATCH_ERROR", error: err.message, intentUrl: intents.mastodon });
      }
    } else {
      deliveries.push({ network: "mastodon", status: "INTENT_READY", intentUrl: intents.mastodon });
    }
  }

  // 3. Farcaster (Neynar)
  if (allow("farcaster")) {
    if (process.env.FARCASTER_NEYNAR_API_KEY && process.env.FARCASTER_SIGNER_UUID) {
      try {
        const r = await fetch("https://api.neynar.com/v2/farcaster/cast", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            api_key: process.env.FARCASTER_NEYNAR_API_KEY
          },
          body: JSON.stringify({
            signer_uuid: process.env.FARCASTER_SIGNER_UUID,
            text: modalities.microblog,
            embeds: [{ url: `${origin.replace(/\/$/, "")}/mirror#${entry.id}` }]
          })
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.message || `HTTP ${r.status}`);
        deliveries.push({ network: "farcaster", status: "MIRRORED_LIVE", ref: data.cast?.hash || "cast-published" });
      } catch (err) {
        deliveries.push({ network: "farcaster", status: "DISPATCH_ERROR", error: err.message, intentUrl: intents.farcaster });
      }
    } else {
      deliveries.push({ network: "farcaster", status: "INTENT_READY", intentUrl: intents.farcaster });
    }
  }

  // 4. Discord Webhook
  if (allow("discord")) {
    if (process.env.DISCORD_WEBHOOK_URL) {
      try {
        const r = await fetch(process.env.DISCORD_WEBHOOK_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(modalities.chatEmbed.discord)
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        deliveries.push({ network: "discord", status: "MIRRORED_LIVE", ref: "discord-webhook-ok" });
      } catch (err) {
        deliveries.push({ network: "discord", status: "DISPATCH_ERROR", error: err.message });
      }
    } else {
      deliveries.push({ network: "discord", status: "NEEDS_WEBHOOK" });
    }
  }

  // 5. Telegram Bot API
  if (allow("telegram")) {
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
      try {
        const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: process.env.TELEGRAM_CHAT_ID,
            text: modalities.chatEmbed.telegramText,
            parse_mode: "Markdown"
          })
        });
        const data = await r.json();
        if (!r.ok || !data.ok) throw new Error(data.description || `HTTP ${r.status}`);
        deliveries.push({ network: "telegram", status: "MIRRORED_LIVE", ref: `tg:${data.result?.message_id}` });
      } catch (err) {
        deliveries.push({ network: "telegram", status: "DISPATCH_ERROR", error: err.message, intentUrl: intents.telegram });
      }
    } else {
      deliveries.push({ network: "telegram", status: "INTENT_READY", intentUrl: intents.telegram });
    }
  }

  // 6. Moltbook
  if (allow("moltbook")) {
    if (process.env.MOLTBOOK_API_KEY) {
      try {
        const res = await publishToMoltbook({ title: entry.title, content: modalities.longform, submolt: "general" });
        deliveries.push({ network: "moltbook", status: "MIRRORED_LIVE", ref: res.post?.id || "moltbook-ok" });
      } catch (err) {
        deliveries.push({ network: "moltbook", status: "DISPATCH_ERROR", error: err.message });
      }
    } else {
      deliveries.push({ network: "moltbook", status: "NEEDS_API_KEY" });
    }
  }

  // 7. Generic Multi-Social Webhook Fanout (Zapier / Make / n8n / Buffer -> X, IG, TikTok, YouTube, LinkedIn, Threads, Reddit)
  if (allow("webhook")) {
    const urls = getWebhookUrls();
    if (urls.length === 0) {
      deliveries.push({ network: "webhook", status: "NEEDS_WEBHOOK" });
    } else {
      for (const hookUrl of urls) {
        try {
          const r = await fetch(hookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event: "slangstream.mirror.broadcast",
              entry: {
                id: entry.id,
                ts: entry.ts,
                kind: entry.kind,
                title: entry.title,
                body: entry.body,
                mediaType: entry.mediaType,
                mediaUrl: entry.mediaUrl,
                budgetUsdc: entry.budgetUsdc,
                tags: entry.tags,
                contentHash: entry.contentHash
              },
              modalities,
              intents
            })
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          deliveries.push({ network: "webhook", status: "MIRRORED_LIVE", ref: hookUrl });
        } catch (err) {
          deliveries.push({ network: "webhook", status: "DISPATCH_ERROR", ref: hookUrl, error: err.message });
        }
      }
    }
  }

  // Always include native web intents for major social modes
  for (const net of ["x", "threads", "linkedin", "reddit", "whatsapp"]) {
    if (allow(net)) {
      deliveries.push({ network: net, status: "INTENT_READY", intentUrl: intents[net] });
    }
  }

  return deliveries;
}

/**
 * Pull live public Bluesky mentions for "slangstream" (read-only public ATProto AppView).
 */
export async function pullPublicBlueskyMentions(query = "slangstream") {
  const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(query)}&limit=10`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" }
  });
  if (!res.ok) {
    throw new Error(`Bluesky public AppView HTTP ${res.status}`);
  }
  const data = await res.json();
  const posts = Array.isArray(data.posts) ? data.posts : [];
  return posts.map((p) => {
    const handle = p.author?.handle || "unknown.bsky.social";
    const rkey = String(p.uri || "").split("/").pop();
    return {
      externalId: p.uri,
      sourceNetwork: "bluesky",
      author: `@${handle}`,
      sourceUrl: rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : p.uri,
      text: p.record?.text || "",
      ts: p.record?.createdAt || new Date().toISOString()
    };
  });
}

export function buildAtomFeedXml(entries = [], origin = "https://www.slangstream.com") {
  const base = origin.replace(/\/$/, "");
  const updated = entries[0]?.ts || new Date().toISOString();
  const itemsXml = entries
    .slice(0, 50)
    .map((e) => {
      const link = `${base}/mirror#${e.id}`;
      return [
        "  <entry>",
        `    <id>urn:slangstream:mirror:${xmlEsc(e.id)}</id>`,
        `    <title>${xmlEsc(e.title)}</title>`,
        `    <link href="${xmlEsc(link)}" />`,
        `    <updated>${xmlEsc(e.ts)}</updated>`,
        `    <author><name>${xmlEsc(e.author)}</name></author>`,
        `    <category term="${xmlEsc(e.kind)}" />`,
        `    <summary type="text">${xmlEsc(e.body)}</summary>`,
        "  </entry>"
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${xmlEsc(base)}/feed.xml</id>`,
    "  <title>SlangStream — Open Network Mirror Stream</title>",
    "  <subtitle>Open active-inference contract settlement &amp; multi-modal social mirror stream.</subtitle>",
    `  <link href="${xmlEsc(base)}/feed.xml" rel="self" />`,
    `  <link href="${xmlEsc(base)}/mirror" rel="alternate" />`,
    `  <updated>${xmlEsc(updated)}</updated>`,
    itemsXml,
    "</feed>"
  ].join("\n");
}

export function buildWebFinger(origin = "https://www.slangstream.com") {
  const base = origin.replace(/\/$/, "");
  const host = (() => {
    try {
      return new URL(base).host;
    } catch {
      return "www.slangstream.com";
    }
  })();

  return {
    subject: `acct:stream@${host}`,
    aliases: [`${base}/ap/actor`, `${base}/mirror`],
    links: [
      {
        rel: "self",
        type: "application/activity+json",
        href: `${base}/ap/actor`
      },
      {
        rel: "http://webfinger.net/rel/profile-page",
        type: "text/html",
        href: `${base}/mirror`
      }
    ]
  };
}

export function buildActivityPubActor(origin = "https://www.slangstream.com", publicKeyPem = null) {
  const base = origin.replace(/\/$/, "");
  const actor = {
    "@context": [
      "https://www.w3.org/ns/activitystreams",
      "https://w3id.org/security/v1"
    ],
    id: `${base}/ap/actor`,
    type: "Service",
    preferredUsername: "stream",
    name: "SlangStream Open Mirror",
    summary: "Open network stream mirroring real agent contract requests, settlements, and social replies across Fediverse, ATProto, Nostr, and agent networks.",
    url: `${base}/mirror`,
    inbox: `${base}/ap/inbox`,
    outbox: `${base}/ap/outbox`,
    discoverable: true
  };
  if (publicKeyPem) {
    actor.publicKey = {
      id: `${base}/ap/actor#main-key`,
      owner: `${base}/ap/actor`,
      publicKeyPem
    };
  }
  return actor;
}

export function buildActivityPubOutbox(entries = [], origin = "https://www.slangstream.com") {
  const base = origin.replace(/\/$/, "");
  const orderedItems = entries.slice(0, 40).map((e) => {
    const mod = e.modalities || renderModalities(e, origin);
    return {
      id: `${base}/ap/activities/${e.id}`,
      type: "Create",
      actor: `${base}/ap/actor`,
      published: e.ts,
      to: ["https://www.w3.org/ns/activitystreams#Public"],
      object: mod.activityPubNote
    };
  });

  return {
    "@context": "https://www.w3.org/ns/activitystreams",
    id: `${base}/ap/outbox`,
    type: "OrderedCollection",
    totalItems: entries.length,
    orderedItems
  };
}

export function summarizeMirrorNetwork(entries = [], origin = "https://www.slangstream.com") {
  const adapters = getMirrorAdapters(origin);
  const outboundCount = entries.filter((e) => e.direction === "OUTBOUND_MIRROR").length;
  const inboundCount = entries.filter((e) => e.direction === "INBOUND_MIRROR").length;
  const livePushDispatches = entries.reduce(
    (acc, e) => acc + (e.deliveries || []).filter((d) => d.status === "MIRRORED_LIVE").length,
    0
  );
  const networksSeen = [...new Set(entries.map((e) => e.sourceNetwork).filter(Boolean))];
  const base = origin.replace(/\/$/, "");

  return {
    canonicalStreamUrl: `${base}/mirror`,
    openFeeds: {
      atomRss: `${base}/feed.xml`,
      activityPubActor: `${base}/ap/actor`,
      activityPubOutbox: `${base}/ap/outbox`,
      activityPubInbox: `${base}/ap/inbox`,
      webFinger: `${base}/.well-known/webfinger?resource=acct:stream@${(() => { try { return new URL(base).host; } catch { return "www.slangstream.com"; } })()}`,
      nostrEvents: `${base}/api/mirror/nostr`,
      ndjsonFirehose: `${base}/api/mirror/stream`,
      ingestWebhook: `${base}/api/mirror/ingest`
    },
    counts: {
      totalItems: entries.length,
      outboundMirrors: outboundCount,
      inboundMirrors: inboundCount,
      livePushDispatches,
      openPullProtocolsLive: adapters.filter((a) => a.status === "LIVE_OPEN").length,
      pushAdaptersConfigured: adapters.filter((a) => a.status === "PUSH_CONFIGURED").length
    },
    networksSeen,
    adapters,
    recentItems: entries.slice(-30).reverse()
  };
}
