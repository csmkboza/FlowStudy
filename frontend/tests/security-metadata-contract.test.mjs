import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const frontendRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...path) => readFileSync(join(frontendRoot, ...path), "utf8");

test("the frontend enforces the reviewed browser-security baseline", () => {
  const config = read("next.config.ts");

  for (const header of [
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "Referrer-Policy",
    "Permissions-Policy",
    "X-Content-Type-Options",
    "X-Frame-Options",
  ]) {
    assert.match(config, new RegExp(`key: ["']${header}["']`));
  }

  for (const directive of [
    "default-src 'self'",
    "script-src-attr 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ]) {
    assert.ok(config.includes(directive), `missing CSP directive: ${directive}`);
  }

  assert.match(config, /https:\/\/api\.flowstudy\.co\.uk/);
  assert.match(config, /https:\/\/challenges\.cloudflare\.com/);
  assert.match(config, /media-src[^\n]+https:\/\/radio\.loficafe\.net[^\n]+https:\/\/assets\.mixkit\.co/);
  assert.match(config, /NEXT_PUBLIC_API_URL must use HTTPS in production/);
});

test("the apex origin is canonical and www redirects permanently", () => {
  const config = read("next.config.ts");
  const metadata = read("lib", "metadata.ts");

  assert.match(metadata, /SITE_ORIGIN = "https:\/\/flowstudy\.co\.uk"/);
  assert.match(metadata, /alternates:\s*{\s*canonical:/);
  assert.match(metadata, /openGraph:/);
  assert.match(metadata, /twitter:/);
  assert.match(config, /value: "www\.flowstudy\.co\.uk"/);
  assert.match(config, /permanent: true/);
});

test("public routes have share metadata and private routes are noindex", () => {
  for (const route of ["about", "readme"]) {
    const layout = read("app", route, "layout.tsx");
    assert.match(layout, /publicPage: true/);
    assert.match(layout, new RegExp(`path: ["']/${route}["']`));
  }

  for (const route of [
    "assignments",
    "challenge",
    "dashboard",
    "feedback",
    "focus",
    "forgot-password",
    "login",
    "onboarding",
    "register",
    "timetable",
    "verify-registration",
  ]) {
    const layoutPath = join(frontendRoot, "app", route, "layout.tsx");
    assert.ok(existsSync(layoutPath), `${route} is missing route metadata`);
    const layout = readFileSync(layoutPath, "utf8");
    assert.match(layout, /createPageMetadata/);
    assert.match(layout, new RegExp(`path: ["']/${route}["']`));
    assert.doesNotMatch(layout, /publicPage: true/);
  }

  const metadata = read("lib", "metadata.ts");
  assert.match(metadata, /publicPage = false/);
  assert.match(metadata, /index: publicPage/);
  assert.match(metadata, /follow: publicPage/);
});

test("the sitemap contains only canonical indexable pages", () => {
  const sitemap = read("app", "sitemap.ts");
  const robots = read("app", "robots.ts");

  assert.match(sitemap, /SITE_ORIGIN/);
  assert.match(sitemap, /\/about/);
  assert.match(sitemap, /\/readme/);
  assert.doesNotMatch(sitemap, /\/login|\/register|\/dashboard/);
  assert.match(robots, /host: SITE_ORIGIN/);
  assert.match(robots, /\/dashboard/);
});
