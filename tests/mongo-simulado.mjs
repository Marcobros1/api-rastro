// Para arrancar src/index.ts en las pruebas sin base de datos: conectar no hace nada
import { MongoClient } from "mongodb";

MongoClient.prototype.connect = async function () {
  return this;
};
