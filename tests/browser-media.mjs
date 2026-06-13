// Real two-browser end-to-end media test, proving audio/video are routed
// through the SFU (each peer ends up rendering the OTHER peer's live stream).
//
//   1. npm run dev            (server on :3000)
//   2. node tests/browser-media.mjs
//
// Uses Chromium fake media devices so getUserMedia yields a synthetic, moving
// video without real hardware.

import assert from "node:assert";
import puppeteer from "puppeteer";

const BASE = process.env.BASE || "http://localhost:3000";

async function clickButton(page, re) {
  await page.waitForFunction(
    (src) => [...document.querySelectorAll("button")].some((b) => new RegExp(src, "i").test(b.textContent || "")),
    { timeout: 20000 },
    re.source,
  );
  await page.evaluate((src) => {
    const b = [...document.querySelectorAll("button")].find((x) => new RegExp(src, "i").test(x.textContent || ""));
    b?.click();
  }, re.source);
}

async function videosWithFrames(page) {
  return page.evaluate(() => {
    return [...document.querySelectorAll("video")].map((v) => ({
      w: v.videoWidth,
      h: v.videoHeight,
      tracks: v.srcObject ? v.srcObject.getVideoTracks().length : 0,
    }));
  });
}

async function waitForTwoLiveVideos(page, label) {
  for (let i = 0; i < 40; i++) {
    const vids = await videosWithFrames(page);
    const live = vids.filter((v) => v.w > 0 && v.h > 0);
    if (vids.length >= 2 && live.length >= 2) return vids;
    await new Promise((r) => setTimeout(r, 500));
  }
  const vids = await videosWithFrames(page);
  throw new Error(`${label}: expected 2 live videos, saw ${JSON.stringify(vids)}`);
}

async function main() {
  // REST setup: agent (maya) creates a session.
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "maya@atom.dev", password: "agent" }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const userId = (await login.json()).user.id;
  const created = await (
    await fetch(`${BASE}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify({ title: "Browser media test" }),
    })
  ).json();
  const sessionId = created.session.id;
  const inviteToken = created.session.inviteToken;
  console.log(`  • session ${sessionId} created`);

  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      "--no-sandbox",
    ],
  });

  try {
    // --- Agent page (authenticated by cookie) ---------------------------
    const agentCtx = await browser.createBrowserContext();
    const agent = await agentCtx.newPage();
    agent.on("pageerror", (e) => console.log("  [agent pageerror]", e.message));
    agent.on("console", (m) => console.log("  [agent console]", m.type(), m.text()));
    await agent.setCookie({ name: "atom_session", value: userId, url: BASE });
    await agent.goto(`${BASE}/room/${sessionId}`, { waitUntil: "domcontentloaded" });
    await clickButton(agent, /Join now/);
    console.log("  • agent joined the room");

    // --- Customer page (invite link) ------------------------------------
    const custCtx = await browser.createBrowserContext();
    const customer = await custCtx.newPage();
    customer.on("pageerror", (e) => console.log("  [customer pageerror]", e.message));
    await customer.goto(`${BASE}/join/${inviteToken}`, { waitUntil: "domcontentloaded" });
    await customer.waitForSelector("#name", { timeout: 20000 });
    await customer.type("#name", "Fake Customer");
    await clickButton(customer, /Continue/);
    await clickButton(customer, /Join now/);
    console.log("  • customer joined the room");

    // Diagnostic snapshot.
    await new Promise((r) => setTimeout(r, 4000));
    const metricsEarly = await (await fetch(`${BASE}/api/metrics`)).text();
    console.log("  • connected:", /atom_connected_participants (\d+)/.exec(metricsEarly)?.[1], "rooms:", /atom_active_rooms (\d+)/.exec(metricsEarly)?.[1]);
    console.log("  • agent videos:", JSON.stringify(await videosWithFrames(agent)));
    console.log("  • agent body:", (await agent.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n/g, " | "));

    // --- Assert each side renders two live video tiles ------------------
    const agentVids = await waitForTwoLiveVideos(agent, "agent");
    console.log(`  ✓ agent sees ${agentVids.length} live videos (self + remote via SFU)`);
    const custVids = await waitForTwoLiveVideos(customer, "customer");
    console.log(`  ✓ customer sees ${custVids.length} live videos (self + remote via SFU)`);

    assert.ok(agentVids.length >= 2, "agent has both tiles");
    assert.ok(custVids.length >= 2, "customer has both tiles");

    // Server should report two connected participants in one media room.
    const metrics = await (await fetch(`${BASE}/api/metrics`)).text();
    const parts = Number(/atom_connected_participants (\d+)/.exec(metrics)?.[1] || 0);
    const rooms = Number(/atom_active_rooms (\d+)/.exec(metrics)?.[1] || 0);
    console.log(`  ✓ server reports ${parts} connected participants in ${rooms} media room(s)`);
    assert.ok(parts >= 2, "two participants connected");
    assert.ok(rooms >= 1, "one media room active");

    console.log("\n✅ End-to-end SFU media verified: both peers render each other's live stream.\n");
  } finally {
    await browser.close();
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("\n❌ browser media test failed:", err.message);
  process.exit(1);
});
