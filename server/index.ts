import { createServer } from "node:http";
import { parse } from "node:url";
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

const app = next({ dev, hostname, port });

async function main() {
  await app.prepare();
  // getRequestHandler / getUpgradeHandler must be called after prepare().
  const handle = app.getRequestHandler();
  const upgrade = app.getUpgradeHandler();

  const hub = getHub();
  await hub.init();
  const heartbeat = hub.startHeartbeat();

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

  const server = createServer((req, res) => {
    handle(req, res, parse(req.url || "/", true)).catch((err) => {
      console.error("[next] request error:", err);
      res.statusCode = 500;
      res.end("Internal Server Error");
    });
  });

  server.on("upgrade", (req, socket, head) => {
    const { pathname } = parse(req.url || "/");
    if (pathname === "/ws") {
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
