import test from "node:test";
import assert from "node:assert/strict";
import { createMockPbEnv, loadGojaHook } from "./pbHarness.mjs";

const metaHooks = loadGojaHook("ktab_meta.js");
const lib = loadGojaHook("ktab_lib.js");

const PNG_512_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8];
const ICO_32_BYTES = [0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x20, 0x20, 0, 0, 1, 0, 32, 0, 0, 0];

test("L3 handleFetchMeta prioritizes 512x512 Web App Manifest icons over monochrome mask-icon and low-res 32x32 favicons", () => {
  const env = createMockPbEnv();
  try {
    const requestedUrls = [];
    const mockHttp = {
      send(req) {
        requestedUrls.push(req.url);
        if (req.url === "https://linux.do/t/topic/1") {
          return {
            statusCode: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
            raw: `
              <!DOCTYPE html>
              <html>
                <head>
                  <title>LINUX DO - 新的理想型社区</title>
                  <link rel="icon" type="image/png" sizes="32x32" href="/small_32x32.png" />
                  <link rel="mask-icon" href="/safari-pinned-tab.svg" color="#000000" />
                  <link rel="manifest" href="/manifest.webmanifest" />
                </head>
              </html>
            `,
          };
        }
        if (req.url === "https://linux.do/manifest.webmanifest") {
          return {
            statusCode: 200,
            headers: { "Content-Type": "application/manifest+json" },
            raw: JSON.stringify({
              icons: [
                { src: "/icons/mono.svg", sizes: "any", type: "image/svg+xml", purpose: "monochrome" },
                { src: "/icons/logo-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
              ],
            }),
          };
        }
        if (req.url === "https://linux.do/icons/logo-512.png") {
          return {
            statusCode: 200,
            headers: { "Content-Type": "image/png" },
            body: PNG_512_BYTES,
          };
        }
        return { statusCode: 404, headers: {}, body: [] };
      },
    };

    const call = env.makeEvent({
      body: { url: "https://linux.do/t/topic/1" },
    });
    metaHooks.handleFetchMeta(call.e, {
      lib,
      http: mockHttp,
      os: { getenv: () => "" },
    });

    assert.equal(call.res.status, 200);
    assert.equal(call.res.body.title, "LINUX DO - 新的理想型社区");
    assert.equal(call.res.body.iconUrl, "https://linux.do/icons/logo-512.png");
    assert.ok(call.res.body.iconDataUrl.startsWith("data:image/png;base64,"));
  } finally {
    env.cleanup();
  }
});

test("L3 handleFetchMeta rejects SPA 200 OK text/html fallback on /apple-touch-icon.png and falls back to real /favicon.ico", () => {
  const env = createMockPbEnv();
  try {
    const spaFallbackHtml = Array.from(Buffer.from("<!DOCTYPE html><html><body>SPA</body></html>", "utf8"));
    const mockHttp = {
      send(req) {
        if (req.url === "https://spa.example.com/dashboard") {
          return {
            statusCode: 200,
            headers: { "Content-Type": "text/html" },
            raw: "<html><head><title>SPA Console</title></head><body></body></html>",
          };
        }
        if (req.url === "https://spa.example.com/apple-touch-icon.png") {
          // Nginx try_files $uri /index.html returning 200 OK HTML for missing .png!
          return {
            statusCode: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
            body: spaFallbackHtml,
          };
        }
        if (req.url === "https://spa.example.com/favicon.ico") {
          return {
            statusCode: 200,
            headers: { "Content-Type": "application/octet-stream" },
            body: ICO_32_BYTES,
          };
        }
        return { statusCode: 404, headers: {}, body: [] };
      },
    };

    const call = env.makeEvent({
      body: { url: "https://spa.example.com/dashboard" },
    });
    metaHooks.handleFetchMeta(call.e, {
      lib,
      http: mockHttp,
      os: { getenv: () => "" },
    });

    assert.equal(call.res.status, 200);
    assert.equal(call.res.body.title, "SPA Console");
    assert.equal(call.res.body.iconUrl, "https://spa.example.com/favicon.ico");
    assert.ok(call.res.body.iconDataUrl.startsWith("data:image/x-icon;base64,"));
  } finally {
    env.cleanup();
  }
});

test("L3 handleFetchMeta blocks private/intranet SSRF targets with 400", () => {
  const env = createMockPbEnv();
  try {
    const call = env.makeEvent({
      body: { url: "http://10.20.30.40:8080/admin" },
    });
    metaHooks.handleFetchMeta(call.e, {
      lib,
      http: { send: () => ({ statusCode: 200 }) },
      os: { getenv: () => "" },
    });
    assert.equal(call.res.status, 400);
  } finally {
    env.cleanup();
  }
});
