import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import type { AddressInfo, Server } from "node:net";
import path from "node:path";
import { Collection, MongoClient } from "mongodb";

// src/db.ts exige MONGODB_URI al importarse, pero no se conecta hasta connectDb
process.env.MONGODB_URI = "mongodb://127.0.0.1:1";

let server: Server;
let base: string;

before(async () => {
  const { app } = await import("../src/app");
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

// Un puerto que estaba libre y queda cerrado
async function closedPort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => probe.once("listening", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

test("ninguna respuesta lleva la cabecera X-Powered-By", async (t) => {
  t.mock.method(console, "log", () => {});
  const requests: [string, RequestInit?][] = [
    ["/no-existe"],
    ["/api/listings/no-valido"],
    ["/api/listings?maxPrice=abc"],
    ["/api/listings", { method: "OPTIONS" }],
    ["/api/listings", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" }],
  ];

  for (const [route, init] of requests) {
    const res = await fetch(base + route, init);
    assert.equal(res.headers.get("x-powered-by"), null, route);
  }
});

test("cada petición deja una sola línea MÉTODO /ruta en la consola, sin saltos de línea", async (t) => {
  const log = t.mock.method(console, "log", () => {});

  await fetch(`${base}/no-existe%0D%0Afalsa?a=1`, { method: "DELETE" });

  assert.deepEqual(
    log.mock.calls.map((call) => call.arguments),
    [["DELETE /no-existe%0D%0Afalsa?a=1"]]
  );
});

test("maxPrice vacío, repetido o con texto da 400 con el mismo mensaje", async (t) => {
  t.mock.method(console, "log", () => {});

  for (const query of ["maxPrice=", "maxPrice=%20", "maxPrice=abc", "maxPrice=1&maxPrice=2"]) {
    const res = await fetch(`${base}/api/listings?${query}`);
    assert.equal(res.status, 400, query);
    assert.deepEqual(await res.json(), { error: "maxPrice debe ser un número" }, query);
  }
});

test("maxPrice numérico filtra por precio", async (t) => {
  t.mock.method(console, "log", () => {});
  // Sin base de datos: se simula el driver y se observa el filtro que recibe
  t.mock.method(MongoClient.prototype, "connect", async function (this: MongoClient) {
    return this;
  });
  const cursor = { project: () => cursor, sort: () => cursor, toArray: async () => [] };
  const find = t.mock.method(Collection.prototype, "find", () => cursor);
  const { connectDb } = await import("../src/db");
  await connectDb();

  const res = await fetch(`${base}/api/listings?maxPrice=50`);

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), []);
  assert.deepEqual(find.mock.calls[0].arguments, [{ price: { $lte: 50 } }]);
});

// Arranca src/index.ts como proceso aparte y espera a que termine
async function runIndex(env: Record<string, string>, nodeArgs: string[] = []) {
  const child = spawn(process.execPath, [...nodeArgs, "--import", "tsx", path.join("src", "index.ts")], {
    env: { ...process.env, ...env },
    timeout: 30000,
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.on("data", (chunk) => (stderr += chunk));

  const code = await new Promise((resolve) => child.once("close", resolve));
  return { code, stdout, stderr };
}

test("si MongoDB no responde al arrancar, avisa en español, sale con código 1 y no escucha", async () => {
  const uri = `mongodb://usuario:clave-secreta@127.0.0.1:${await closedPort()}/?authSource=admin`;
  const { code, stdout, stderr } = await runIndex({ MONGODB_URI: uri, PORT: "0" });

  assert.equal(code, 1);
  assert.match(stderr, /^No se pudo arrancar el servidor: .*ECONNREFUSED/);
  assert.doesNotMatch(stdout, /Servidor escuchando/);
  assert.doesNotMatch(stdout + stderr, /clave-secreta|mongodb:\/\//);
});

test("si el puerto está ocupado, avisa en español, sale con código 1 y no dice que escucha", async () => {
  const occupant = createServer().listen(0);
  await new Promise((resolve) => occupant.once("listening", resolve));
  const { port } = occupant.address() as AddressInfo;
  try {
    const { code, stdout, stderr } = await runIndex({ PORT: String(port) }, ["--import", "./tests/mongo-simulado.mjs"]);

    assert.match(stderr, /^No se pudo arrancar el servidor: .*EADDRINUSE/);
    assert.equal(code, 1);
    assert.doesNotMatch(stdout, /Servidor escuchando/);
  } finally {
    occupant.close();
  }
});
