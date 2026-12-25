import express from "express";
import mysql from "mysql2/promise";

const app = express();
const port = Number(process.env.PORT ?? "3100");
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST ?? "127.0.0.1",
  port: Number(process.env.MYSQL_PORT ?? "3306"),
  user: process.env.MYSQL_USER ?? "trevix",
  password: process.env.MYSQL_PASSWORD ?? "trevix",
  database: process.env.MYSQL_DATABASE ?? "trevix",
  waitForConnections: true,
  connectionLimit: 5,
});

app.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "trevix-node-example" });
});

app.get("/fast", async (_request, response, next) => {
  try {
    await pool.query("SELECT 1");
    response.json({ endpoint: "/fast", status: "ok" });
  } catch (error) {
    next(error);
  }
});

app.get("/slow", async (_request, response, next) => {
  try {
    await pool.query("SELECT SLEEP(0.65)");
    response.json({ endpoint: "/slow", status: "ok", databaseDelayMs: 650 });
  } catch (error) {
    next(error);
  }
});

app.get("/orders", async (_request, response, next) => {
  try {
    for (let index = 0; index < 12; index += 1) {
      await pool.query("SELECT SLEEP(0.08)");
    }
    response.json({
      endpoint: "/orders",
      status: "ok",
      databaseQueries: 12,
      note: "The repeated database calls intentionally simulate an N+1 pattern.",
    });

    app.get("/error", (_request, response) => {
      response.status(500).json({
        endpoint: "/error",
        status: "controlled-error",
        message: "Synthetic controlled 500 response",
      });
    });

    app.get("/external-slow", async (_request, response, next) => {
      try {
        const externalUrl = process.env.EXTERNAL_SERVICE_URL ?? "http://127.0.0.1:3101/slow";
        const externalResponse = await fetch(externalUrl);
        const externalBody = await externalResponse.json();
        response.json({
          endpoint: "/external-slow",
          status: "ok",
          externalStatus: externalResponse.status,
          externalBody,
        });
      } catch (error) {
        next(error);
      }
    });
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  response.status(500).json({
    status: "error",
    message: error instanceof Error ? error.message : "Request failed",
  });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Trevix example API listening on http://127.0.0.1:${port}`);
});
