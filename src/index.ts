import { app } from "./app";
import { connectDb } from "./db";

const PORT = process.env.PORT ?? 3000;

async function start() {
  await connectDb();

  // Express pasa al callback el error de escuchar (p. ej. puerto ocupado): se recoge abajo
  await new Promise<void>((resolve, reject) => {
    app.listen(PORT, (error) => (error ? reject(error) : resolve()));
  });
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
}

start().catch((error: unknown) => {
  // Solo el motivo: el error completo es muy largo para leerlo en el registro
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`No se pudo arrancar el servidor: ${reason}`);
  process.exit(1);
});