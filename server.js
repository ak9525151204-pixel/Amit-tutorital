const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const vm = require("vm");

const ROOT_DIR = __dirname;
const DATA_FILE = path.join(ROOT_DIR, "data.js");
const START_PORT = Number(process.env.PORT) || 8090;
const activeTokens = new Set();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sha256(text) {
  return crypto.createHash("sha256").update(String(text)).digest("hex");
}

function readDataObject() {
  const raw = fs.readFileSync(DATA_FILE, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(raw, sandbox, { timeout: 500 });
  if (!sandbox.window || !sandbox.window.AMIT_TUTORIAL_DEFAULT_DATA) {
    throw new Error("Invalid data.js format");
  }
  return sandbox.window.AMIT_TUTORIAL_DEFAULT_DATA;
}

function writeDataObject(dataObj) {
  const serialized = "window.AMIT_TUTORIAL_DEFAULT_DATA = " + JSON.stringify(dataObj, null, 2) + ";\n";
  fs.writeFileSync(DATA_FILE, serialized, "utf8");
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) {
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function isTokenValid(req) {
  const token = req.headers["x-admin-token"];
  return typeof token === "string" && activeTokens.has(token);
}

async function handleApi(req, res, reqPath) {
  if (req.method === "GET" && reqPath === "/api/auth-status") {
    sendJson(res, 200, { ok: true, isAdmin: isTokenValid(req) });
    return;
  }

  if (req.method === "POST" && reqPath === "/api/login") {
    try {
      const body = JSON.parse((await readRequestBody(req)) || "{}");
      const dataObj = readDataObject();
      const adminConfig = dataObj.adminConfig || {
        username: "admin",
        passwordHash: sha256("amit123")
      };

      const usernameOk = String(body.username || "").trim() === adminConfig.username;
      const passwordOk = sha256(body.password || "") === adminConfig.passwordHash;

      if (!usernameOk || !passwordOk) {
        sendJson(res, 401, { ok: false, error: "Invalid admin username or password." });
        return;
      }

      const token = crypto.randomBytes(24).toString("hex");
      activeTokens.add(token);
      sendJson(res, 200, { ok: true, token });
    } catch {
      sendJson(res, 400, { ok: false, error: "Invalid login request." });
    }
    return;
  }

  if (req.method === "POST" && reqPath === "/api/logout") {
    const token = req.headers["x-admin-token"];
    if (typeof token === "string") {
      activeTokens.delete(token);
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && reqPath === "/api/save-data") {
    if (!isTokenValid(req)) {
      sendJson(res, 401, { ok: false, error: "Admin login required to modify links." });
      return;
    }
    try {
      const payload = JSON.parse((await readRequestBody(req)) || "{}");
      if (!payload || !payload.sections || !payload.siteInfo || !Array.isArray(payload.quickTiles)) {
        sendJson(res, 400, { ok: false, error: "Invalid portal data structure." });
        return;
      }
      writeDataObject(payload);
      sendJson(res, 200, { ok: true });
    } catch {
      sendJson(res, 400, { ok: false, error: "Could not save portal data." });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: "API route not found." });
}

function createServer() {
  return http.createServer((req, res) => {
    const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (reqPath.startsWith("/api/")) {
      handleApi(req, res, reqPath);
      return;
    }

    const safeRelative = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
    const filePath = path.resolve(ROOT_DIR, safeRelative);

    if (!filePath.startsWith(ROOT_DIR) || safeRelative === "server.js") {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(err.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(err.code === "ENOENT" ? "Not Found" : "Server Error");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const headers = { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" };
      if (safeRelative === "data.js" || safeRelative === "index.html") {
        headers["Cache-Control"] = "no-store";
      }
      res.writeHead(200, headers);
      res.end(content);
    });
  });
}

function startOnPort(port) {
  const server = createServer();
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      startOnPort(port + 1);
    } else {
      console.error("Server error:", err);
      process.exit(1);
    }
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Amit Tutorial Portal running at http://127.0.0.1:${port}/`);
  });
}

startOnPort(START_PORT);
