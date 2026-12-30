import type { NextFunction, Request, Response } from "express";

// El portafolio puede leer la respuesta siempre, además de lo que diga CORS_ORIGIN
const PORTFOLIO_ORIGIN = "https://marcobros1.github.io";

// CORS_ORIGIN admite varios orígenes separados por comas; sin valor o vacío, el de desarrollo local
function allowedOrigins(originSource: string | undefined): string[] {
  const configured = originSource?.trim() || "http://localhost:5173";
  const origins = configured.split(",").map((origin) => origin.trim()).filter((origin) => origin !== "");
  return [...origins, PORTFOLIO_ORIGIN];
}

export function cors(originSource: string | undefined) {
  const allowed = allowedOrigins(originSource);

  return (req: Request, res: Response, next: NextFunction) => {
    // Todas las respuestas dependen del origen, se permita o no
    res.setHeader("Vary", "Origin");

    const origin = req.headers.origin;
    const allowedOrigin = allowed.find((candidate) => candidate === origin);
    if (allowedOrigin !== undefined) {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    }

    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  };
}
