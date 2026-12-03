import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Hono } from 'hono';

/**
 * Serves the interactive API docs at /docs.
 *
 * Swagger UI's files are served from this app rather than a CDN, so the docs
 * work offline and behind firewalls. They are read once, on first request.
 */

const require = createRequire(import.meta.url);
const assetsDir = dirname(require.resolve('swagger-ui-dist/package.json'));

const ASSETS: Record<string, string> = {
  'swagger-ui.css': 'text/css; charset=utf-8',
  'swagger-ui-bundle.js': 'text/javascript; charset=utf-8',
  'swagger-ui-standalone-preset.js': 'text/javascript; charset=utf-8',
  'favicon-32x32.png': 'image/png',
  'favicon-16x16.png': 'image/png',
};

const DOCS_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Habit Tracker API</title>
    <link rel="icon" type="image/png" href="/docs/assets/favicon-32x32.png" sizes="32x32" />
    <link rel="stylesheet" href="/docs/assets/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/docs/assets/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => {
        window.ui = SwaggerUIBundle({
          url: '/openapi.json',
          dom_id: '#swagger-ui',
          deepLinking: true,
          persistAuthorization: true,
        });
      };
    </script>
  </body>
</html>
`;

export function createDocsRoutes() {
  const app = new Hono();
  const cache = new Map<string, Uint8Array<ArrayBuffer>>();

  app.get('/docs', (c) => c.html(DOCS_HTML));

  app.get('/docs/assets/:file', (c) => {
    const file = c.req.param('file');
    const contentType = ASSETS[file];
    if (!contentType) {
      return c.notFound();
    }

    let body = cache.get(file);
    if (!body) {
      // Copied into a plain Uint8Array, which is what Hono accepts as a body.
      body = new Uint8Array(readFileSync(join(assetsDir, file)));
      cache.set(file, body);
    }

    return c.body(body, 200, {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
    });
  });

  return app;
}
