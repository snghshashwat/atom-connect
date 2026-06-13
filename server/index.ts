import { loadEnvConfig } from "@next/env";
// Load .env / .env.local / .env.development.local etc. into process.env
// BEFORE any module that reads them (the SFU hub, the email sender, etc.).
// `next dev` does this automatically; our custom server doesn't, so we call
// the same loader Next.js uses.
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

import { createServer, type IncomingMessage } from "node:http";
import next from "next";
import { WebSocketServer } from "ws";
import { getHub } from "../lib/rtc/hub";

// Single-process custom server: it runs the Next.js app (UI + REST route
// handlers) AND the WebSocket signaling channel AND the mediasoup SFU. Keeping
// them in one process lets the route handlers and the live media layer share
// the globalThis Hub instance directly.

const port = parseInt(process.env.PORT || "3000", 10);
const hostname = process.env.HOST || "0.0.0.0";
const dev = process.env.NODE_ENV !== "production";

const appRef: { current?: ReturnType<typeof next> } = {};

function pathnameFor(req: IncomingMessage): string {
  try {
    return new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
  } catch {
    return "/";
  }
}

const server = createServer((req, res) => {
  const app = appRef.current;
  if (!app) {
    res.statusCode = 503;
    res.end("Server starting");
    return;
  }
  app
    .getRequestHandler()(req, res)
    .catch((err) => {
      console.error("[next] request error:", err);
      res.statusCode = 500;
      res.end("Internal Server Error");
    });
});

const app = next({ dev, hostname, port, httpServer: server });
appRef.current = app;

async function main() {
  await app.prepare();
  // getUpgradeHandler must be called after prepare().
  const upgrade = app.getUpgradeHandler();

  const hub = getHub();
  await hub.init();
  const heartbeat = hub.startHeartbeat();

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  server.on("upgrade", (req, socket, head) => {
    if (pathnameFor(req) === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => hub.handleConnection(ws));
    } else {
      // Everything else (e.g. Next.js HMR in dev) goes to Next.
      upgrade(req, socket, head).catch(() => socket.destroy());
    }
  });

  server.listen(port, hostname, () => {
    console.log(`\n  ▸ Atom Connect ready on http://localhost:${port}  (${dev ? "dev" : "production"})`);
    console.log(`  ▸ Signaling WS at ws://localhost:${port}/ws`);
    console.log(
      `  ▸ SFU announced address: ${process.env.MEDIASOUP_ANNOUNCED_IP || "127.0.0.1"} (set MEDIASOUP_ANNOUNCED_IP for LAN/remote)\n`,
    );
  });

  const shutdown = () => {
    console.log("\n[server] shutting down…");
    clearInterval(heartbeat);
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[server] fatal:", err);
  process.exit(1);
});
