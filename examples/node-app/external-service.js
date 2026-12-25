import express from "express";

const app = express();
const port = Number(process.env.EXTERNAL_PORT ?? "3101");

app.get("/slow", async (_request, response) => {
  await new Promise(resolve => setTimeout(resolve, 700));
  response.json({
    service: "trevix-slow-dependency",
    status: "ok",
    delayMs: 700,
  });
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Slow external dependency listening on http://127.0.0.1:${port}`);
});
