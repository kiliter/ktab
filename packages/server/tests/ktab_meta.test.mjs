import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createMockPbEnv, loadGojaHook } from "./pbHarness.mjs";

const metaHooks = loadGojaHook("ktab_meta.js");
const lib = loadGojaHook("ktab_lib.js");

const PNG_512_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8,
]);
const ICO_32_BYTES = Buffer.from([
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x20, 0x20, 0, 0, 1, 0, 32, 0, 0, 0,
]);

function getCurlOpt(args, flag) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : "";
}

function writeCurlMockResponse(args, statusCode, headers, bodyBuf) {
  const hdrFile = getCurlOpt(args, "-D");
  const outFile = getCurlOpt(args, "-o");
  const hdrLines = [`HTTP/1.1 ${statusCode} OK`];
  for (const [k, v] of Object.entries(headers || {})) {
    hdrLines.push(`${k}: ${v}`);
  }
  hdrLines.push("", "");
  fs.writeFileSync(hdrFile, hdrLines.join("\r\n"), "utf8");
  fs.writeFileSync(
    outFile,
    Buffer.isBuffer(bodyBuf) ? bodyBuf : Buffer.from(String(bodyBuf ?? ""), "utf8")
  );
  return String(statusCode);
}

test("L3 handleFetchMeta prioritizes 512x512 Web App Manifest icons, enforces --proto =http,https, and gracefully works when getent is unavailable", () => {
  const seenCurlArgs = [];
  const env = createMockPbEnv({
    curlHandler(args) {
      seenCurlArgs.push(args);
      const url = args[args.length - 1];
      if (url === "https://linux.do/t/topic/1") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "text/html; charset=utf-8" },
          `
            <!DOCTYPE html>
            <html>
              <head>
                <title>LINUX DO - 新的理想型社区</title>
                <link rel="icon" type="image/png" sizes="32x32" href="/small_32x32.png" />
                <link rel="mask-icon" href="/safari-pinned-tab.svg" color="#000000" />
                <link rel="manifest" href="/manifest.webmanifest" />
              </head>
            </html>
          `
        );
      }
      if (url === "https://linux.do/manifest.webmanifest") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "application/manifest+json" },
          JSON.stringify({
            icons: [
              {
                src: "/icons/mono.svg",
                sizes: "any",
                type: "image/svg+xml",
                purpose: "monochrome",
              },
              {
                src: "/icons/logo-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
              },
            ],
          })
        );
      }
      if (url === "https://linux.do/icons/logo-512.png") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "image/png" },
          PNG_512_BYTES
        );
      }
      return writeCurlMockResponse(args, 404, {}, "");
    },
  });

  try {
    const call = env.makeEvent({
      body: { url: "https://linux.do/t/topic/1" },
    });
    metaHooks.handleFetchMeta(call.e, {
      lib,
      http: null,
      os: env.os,
    });

    assert.equal(call.res.status, 200);
    assert.equal(call.res.body.title, "LINUX DO - 新的理想型社区");
    assert.equal(call.res.body.iconUrl, "https://linux.do/icons/logo-512.png");
    assert.ok(call.res.body.iconDataUrl.startsWith("data:image/png;base64,"));

    assert.ok(seenCurlArgs.length >= 3);
    for (const args of seenCurlArgs) {
      assert.equal(getCurlOpt(args, "--proto"), "=http,https");
    }
  } finally {
    env.cleanup();
  }
});

test("L3 handleFetchMeta rejects SPA 200 OK text/html fallback, sniffs <svg within 1024B header window, and never falls back to unsafe $http.send for external targets", () => {
  const longCommentSvg = Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?>\n<!-- ${"Copyright Notice ".repeat(26)} -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28"/></svg>`,
    "utf8"
  );
  // Ensure <svg tag starts well past the legacy 256B boundary (around ~480B)
  assert.ok(longCommentSvg.toString("utf8").indexOf("<svg") > 300);

  const env = createMockPbEnv({
    curlHandler(args) {
      const url = args[args.length - 1];
      if (url === "https://spa.example.com/dashboard") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "text/html" },
          '<html><head><title>SPA Console</title><link rel="icon" href="/brand-logo" /></head><body></body></html>'
        );
      }
      if (url === "https://spa.example.com/brand-logo") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "application/octet-stream" },
          longCommentSvg
        );
      }
      return writeCurlMockResponse(args, 404, {}, "");
    },
  });

  try {
    let httpSendCalled = false;
    const trapHttp = {
      send() {
        httpSendCalled = true;
        throw new Error("Unsafe $http.send fallback must NOT be invoked for external URLs");
      },
    };

    const call = env.makeEvent({
      body: { url: "https://spa.example.com/dashboard" },
    });
    metaHooks.handleFetchMeta(call.e, {
      lib,
      http: trapHttp,
      os: env.os,
    });

    assert.equal(call.res.status, 200);
    assert.equal(call.res.body.title, "SPA Console");
    assert.equal(call.res.body.iconUrl, "https://spa.example.com/brand-logo");
    assert.ok(
      call.res.body.iconDataUrl.startsWith("data:image/svg+xml;base64,"),
      "SVG with >300B leading XML comment must be detected by 1024B sniff window"
    );
    assert.equal(httpSendCalled, false);

    // Also verify when os lacks curl and KTAB_CF_WORKER_URL is unconfigured, trapHttp is STILL not called (returns 504 instead of unsafe redirect-following http.send)
    const noCurlCall = env.makeEvent({
      body: { url: "https://spa.example.com/dashboard" },
    });
    metaHooks.handleFetchMeta(noCurlCall.e, {
      lib,
      http: trapHttp,
      os: { getenv: () => "" },
    });
    assert.equal(noCurlCall.res.status, 504);
    assert.equal(httpSendCalled, false);
  } finally {
    env.cleanup();
  }
});

test("L3 handleFetchMeta blocks DNS Rebinding / private DNS A-records via getent ahosts and pins public IP with curl --resolve", () => {
  let curlCount = 0;
  const seenResolves = [];

  const env = createMockPbEnv({
    getentHandler(args) {
      const host = args[1];
      if (host === "rebind.nip.io") {
        // Malicious dual record: one public IP + one cloud metadata / loopback IP
        return "93.184.216.34 STREAM rebind.nip.io\n169.254.169.254 STREAM\n";
      }
      if (host === "safe.example.com") {
        return "93.184.216.34   STREAM safe.example.com\n2606:2800:220:1:248:1893:25c8:1946 STREAM\n";
      }
      return "";
    },
    curlHandler(args) {
      curlCount++;
      seenResolves.push(getCurlOpt(args, "--resolve"));
      const url = args[args.length - 1];
      if (url === "https://safe.example.com/") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "text/html" },
          "<html><head><title>Safe Pinned Site</title></head></html>"
        );
      }
      if (url === "https://safe.example.com/favicon.ico") {
        return writeCurlMockResponse(
          args,
          200,
          { "Content-Type": "image/x-icon" },
          ICO_32_BYTES
        );
      }
      return writeCurlMockResponse(args, 404, {}, "");
    },
  });

  try {
    // 1. Domain resolving to private/metadata IP MUST be blocked with HTTP 400 before invoking curl!
    const rebindCall = env.makeEvent({
      body: { url: "https://rebind.nip.io/secret" },
    });
    metaHooks.handleFetchMeta(rebindCall.e, {
      lib,
      http: null,
      os: env.os,
    });
    assert.equal(rebindCall.res.status, 400);
    assert.equal(curlCount, 0, "curl must never execute when DNS resolves to private IP");

    // 2. Domain resolving to public IPs pins curl connection via --resolve host:port:ip
    const safeCall = env.makeEvent({
      body: { url: "https://safe.example.com/" },
    });
    metaHooks.handleFetchMeta(safeCall.e, {
      lib,
      http: null,
      os: env.os,
    });
    assert.equal(safeCall.res.status, 200);
    assert.equal(safeCall.res.body.title, "Safe Pinned Site");
    assert.ok(seenResolves.includes("safe.example.com:443:93.184.216.34"));

    // 3. Direct literal private IP is blocked immediately with 400
    const directSsrf = env.makeEvent({
      body: { url: "http://10.20.30.40:8080/admin" },
    });
    metaHooks.handleFetchMeta(directSsrf.e, {
      lib,
      http: null,
      os: env.os,
    });
    assert.equal(directSsrf.res.status, 400);
  } finally {
    env.cleanup();
  }
});
