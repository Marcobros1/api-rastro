import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { cors } from "../src/cors";

const PORTFOLIO_ORIGIN = "https://marcobros1.github.io";
const RASTRO_WEB_ORIGIN = "https://rastro-web-marcodemiguel.netlify.app";
const LOCAL_ORIGIN = "http://localhost:5173";

// Monta el middleware con una ruta de prueba en un puerto libre
function serve(originSource: string | undefined) {
  const app = express();
  app.use(cors(originSource));
  app.get("/ping", (_req, res) => {
    res.json({ pong: true });
  });

  const server = app.listen(0);
  return new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
    server.on("listening", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      resolve({
        port,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

function get(port: number, origin?: string) {
  return fetch(`http://127.0.0.1:${port}/ping`, origin ? { headers: { Origin: origin } } : undefined);
}

test("permite al portafolio y a la web de Rastro con CORS_ORIGIN apuntando solo a la web de Rastro", async () => {
  const { port, close } = await serve(RASTRO_WEB_ORIGIN);
  try {
    const portfolio = await get(port, PORTFOLIO_ORIGIN);
    assert.equal(portfolio.status, 200);
    assert.equal(portfolio.headers.get("access-control-allow-origin"), PORTFOLIO_ORIGIN);

    const rastroWeb = await get(port, RASTRO_WEB_ORIGIN);
    assert.equal(rastroWeb.status, 200);
    assert.equal(rastroWeb.headers.get("access-control-allow-origin"), RASTRO_WEB_ORIGIN);
  } finally {
    await close();
  }
});

test("CORS_ORIGIN admite un origen o varios separados por comas, con o sin espacios", async (t) => {
  await t.test("varios orígenes separados por comas, con o sin espacio tras la coma", async () => {
    for (const source of [`${RASTRO_WEB_ORIGIN},${LOCAL_ORIGIN}`, `${RASTRO_WEB_ORIGIN}, ${LOCAL_ORIGIN}`]) {
      const { port, close } = await serve(source);
      try {
        for (const origin of [RASTRO_WEB_ORIGIN, LOCAL_ORIGIN, PORTFOLIO_ORIGIN]) {
          const res = await get(port, origin);
          assert.equal(res.headers.get("access-control-allow-origin"), origin);
        }
      } finally {
        await close();
      }
    }
  });

  await t.test("sin la variable o vacía se permite el origen de desarrollo local y el portafolio", async () => {
    for (const source of [undefined, ""]) {
      const { port, close } = await serve(source);
      try {
        const local = await get(port, LOCAL_ORIGIN);
        assert.equal(local.headers.get("access-control-allow-origin"), LOCAL_ORIGIN);

        const portfolio = await get(port, PORTFOLIO_ORIGIN);
        assert.equal(portfolio.headers.get("access-control-allow-origin"), PORTFOLIO_ORIGIN);

        const stranger = await get(port, "https://otro-ejemplo.example");
        assert.equal(stranger.headers.get("access-control-allow-origin"), null);
      } finally {
        await close();
      }
    }
  });
});

test("no envía Access-Control-Allow-Origin a orígenes no permitidos ni a peticiones sin Origin", async () => {
  const { port, close } = await serve(RASTRO_WEB_ORIGIN);
  try {
    const stranger = await get(port, "https://no-esta.example");
    assert.equal(stranger.status, 200);
    assert.equal(stranger.headers.get("access-control-allow-origin"), null);
    assert.deepEqual(await stranger.json(), { pong: true });

    const anonymous = await get(port);
    assert.equal(anonymous.status, 200);
    assert.equal(anonymous.headers.get("access-control-allow-origin"), null);
    assert.deepEqual(await anonymous.json(), { pong: true });

    const missingRoute = await fetch(`http://127.0.0.1:${port}/no-existe`, {
      headers: { Origin: "https://no-esta.example" },
    });
    assert.equal(missingRoute.status, 404);
    assert.equal(missingRoute.headers.get("access-control-allow-origin"), null);
  } finally {
    await close();
  }
});

test("todas las respuestas llevan Vary: Origin y las cabeceras CORS de siempre, y OPTIONS responde 204 sin cuerpo", async () => {
  const { port, close } = await serve(RASTRO_WEB_ORIGIN);
  try {
    for (const origin of [PORTFOLIO_ORIGIN, undefined]) {
      const res = await get(port, origin);
      assert.equal(res.headers.get("vary"), "Origin");
      assert.equal(res.headers.get("access-control-allow-methods"), "GET, POST, PATCH, DELETE");
      assert.equal(res.headers.get("access-control-allow-headers"), "Content-Type");
    }

    const preflight = await fetch(`http://127.0.0.1:${port}/ping`, {
      method: "OPTIONS",
      headers: { Origin: PORTFOLIO_ORIGIN },
    });
    assert.equal(preflight.status, 204);
    assert.equal(await preflight.text(), "");
    assert.equal(preflight.headers.get("vary"), "Origin");
    assert.equal(preflight.headers.get("access-control-allow-origin"), PORTFOLIO_ORIGIN);
    assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, POST, PATCH, DELETE");
    assert.equal(preflight.headers.get("access-control-allow-headers"), "Content-Type");
  } finally {
    await close();
  }
});
