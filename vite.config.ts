import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function createBuildMetadata() {
  const pkgPath = path.resolve(__dirname, 'package.json');
  let pkgVersion = '1.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    if (pkg.version && pkg.version !== '0.0.0') {
      pkgVersion = pkg.version;
    }
  } catch {
    // Fallback version
  }
  const version = process.env.VITE_APP_VERSION || pkgVersion;
  const rawSha =
    process.env.GITHUB_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_REF ||
    '';
  const commitSha = rawSha ? rawSha.slice(0, 7) : 'local';
  const builtAt = new Date().toISOString();
  const compactDate = builtAt.replace(/[-:TZ.]/g, '').slice(0, 14);
  const runNum = process.env.GITHUB_RUN_NUMBER;
  const buildId = runNum
    ? `${compactDate}-r${runNum}-${commitSha}`
    : `${compactDate}-${commitSha}`;
  const vercelRepo =
    process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG
      ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`
      : '';
  const releaseRepo =
    process.env.VITE_RELEASE_REPO ||
    process.env.GITHUB_REPOSITORY ||
    vercelRepo ||
    '';

  return {
    version,
    buildId,
    commitSha,
    builtAt,
    releaseRepo,
  };
}

export default defineConfig(() => {
  const buildMeta = createBuildMetadata();
  const buildMetaJson = JSON.stringify(buildMeta, null, 2);

  return {
    base: process.env.VITE_BASE_PATH || './',
    define: {
      __GITDROP_BUILD__: JSON.stringify(buildMeta),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'emit-version-manifest',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url && req.url.split('?')[0].endsWith('/version.json')) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
              res.end(buildMetaJson);
              return;
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, 'version.json'), buildMetaJson, 'utf8');
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      sourcemap: false,
      minify: 'oxc' as const,
      cssMinify: 'lightningcss' as const,
      rolldownOptions: {
        output: {
          entryFileNames: 'assets/[hash].js',
          chunkFileNames: 'assets/[hash].js',
          assetFileNames: 'assets/[hash][extname]',
          comments: false,
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
