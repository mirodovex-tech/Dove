import { Hono } from 'hono';

/**
 * Serves the interactive API docs at /docs.
 *
 * When running under Node with `swagger-ui-dist` on disk, serves local assets
 * offline; in Cloudflare Workers (where `node_modules` isn't on disk), falls
 * back to unpkg CDN assets cleanly.
 */

const ASSETS: Record<string, string> = {
  'swagger-ui.css': 'text/css; charset=utf-8',
  'swagger-ui-bundle.js': 'text/javascript; charset=utf-8',
  'swagger-ui-standalone-preset.js': 'text/javascript; charset=utf-8',
  'favicon-32x32.png': 'image/png',
  'favicon-16x16.png': 'image/png',
};

function renderDocsHtml(localAssetsAvailable: boolean) {
  const prefix = localAssetsAvailable
    ? '/docs/assets'
    : 'https://unpkg.com/swagger-ui-dist@5.17.14';
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Dove API Docs</title>
    <link rel="icon" type="image/png" href="${prefix}/favicon-32x32.png" sizes="32x32" />
    <link rel="stylesheet" href="${prefix}/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="${prefix}/swagger-ui-bundle.js"></script>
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
}

async function resolveAssetsDir(): Promise<string | null> {
  try {
    const [{ createRequire }, { dirname }] = await Promise.all([
      import('node:module'),
      import('node:path'),
    ]);
    const req = createRequire(import.meta.url);
    return dirname(req.resolve('swagger-ui-dist/package.json'));
  } catch {
    return null;
  }
}

export function createDocsRoutes() {
  const app = new Hono();
  const cache = new Map<string, Uint8Array<ArrayBuffer>>();
  let resolvedDirPromise: Promise<string | null> | null = null;

  const getAssetsDir = () => {
    if (!resolvedDirPromise) resolvedDirPromise = resolveAssetsDir();
    return resolvedDirPromise;
  };

  app.get('/docs', async (c) => {
    const dir = await getAssetsDir();
    return c.html(renderDocsHtml(Boolean(dir)));
  });

  app.get('/docs/assets/:file', async (c) => {
    const file = c.req.param('file');
    const contentType = ASSETS[file];
    if (!contentType) {
      return c.notFound();
    }

    const dir = await getAssetsDir();
    if (!dir) {
      return c.redirect(`https://unpkg.com/swagger-ui-dist@5.17.14/${file}`);
    }

    let body = cache.get(file);
    if (!body) {
      const [{ readFileSync }, { join }] = await Promise.all([
        import('node:fs'),
        import('node:path'),
      ]);
      body = new Uint8Array(readFileSync(join(dir, file)));
      cache.set(file, body);
    }

    return c.body(body, 200, {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
    });
  });

  return app;
}
