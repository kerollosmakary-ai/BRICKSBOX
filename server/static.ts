import express, { type Express } from "express";
import fs from "fs";
import path from "path";

export function serveStatic(app: Express) {
  const candidateA = path.resolve(__dirname, "public");
  const candidateB = path.resolve(process.cwd(), "dist", "public");
  const distPath = fs.existsSync(candidateA) ? candidateA : candidateB;

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(
    express.static(distPath, {
      etag: true,
      lastModified: true,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );

  // fall through to index.html for SPA routes (never return HTML for unknown /api/* calls)
  app.use("/{*path}", (req, res) => {
    if (req.originalUrl === "/api" || req.originalUrl.startsWith("/api/")) {
      return res.status(404).json({ message: "API route not found" });
    }
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
