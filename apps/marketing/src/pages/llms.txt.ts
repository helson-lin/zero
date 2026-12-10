import type { APIRoute } from "astro";

import { RELEASES_URL } from "../lib/releases";
import { absoluteUrl } from "../lib/seo";
import { GITHUB_REPOSITORY_URL } from "../lib/site";

export const GET: APIRoute = () =>
  new Response(
    `# Zero

Zero is an unofficial, independently maintained fork of T3 Code. It is unaffiliated with T3 Tools, Inc.

- [Desktop releases](${RELEASES_URL})
- [Source code](${GITHUB_REPOSITORY_URL})
- [Documentation](${absoluteUrl("/docs")})
`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
