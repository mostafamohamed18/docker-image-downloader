const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const SERVER_STARTED_AT = new Date().toISOString();
const CGR_KNOWN_REPOS = [
    'chainguard/tomcat',
    'chainguard/nginx',
    'chainguard/redis',
    'chainguard/postgres',
    'chainguard/mysql',
    'chainguard/mariadb',
    'chainguard/node',
    'chainguard/python',
    'chainguard/java',
    'chainguard/jre',
    'chainguard/jdk',
    'chainguard/go',
    'chainguard/ruby',
    'chainguard/php',
    'chainguard/busybox',
    'chainguard/curl',
    'chainguard/git',
    'chainguard/kubectl',
    'chainguard/maven',
    'chainguard/gradle'
];

// --- Helper Functions ---
const mimeTypes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml'
};

function sendJson(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
}

function logDebug(context, details = {}) {
    const ts = new Date().toISOString();
    console.log(`[${ts}] [${context}] ${JSON.stringify(details)}`);
}

function httpsGetResponse(urlStr, headers = {}) {
    return new Promise((resolve, reject) => {
        logDebug('https.request.start', {
            url: urlStr,
            hasAuthorization: Boolean(headers.Authorization)
        });

        const urlObj = url.parse(urlStr);
        const options = {
            hostname: urlObj.hostname,
            path: urlObj.path,
            method: 'GET',
            headers: headers,
            rejectUnauthorized: false // Bypass SSL errors (self-signed certs)
        };

        const req = https.request(options, (res) => {
            let data = '';

            res.on('data', chunk => data += chunk);

            res.on('end', () => {
                logDebug('https.request.end', {
                    url: urlStr,
                    statusCode: res.statusCode,
                    bodySnippet: (data || '').substring(0, 180)
                });
                resolve({
                    statusCode: res.statusCode,
                    headers: res.headers,
                    body: data
                });
            });
        });

        req.on('error', e => {
            logDebug('https.request.error', {
                url: urlStr,
                error: e.message
            });
            reject(e);
        });
        req.end();
    });
}

function httpsGet(urlStr, headers = {}) {
    return httpsGetResponse(urlStr, headers)
        .then(response => {
            if (response.statusCode >= 400) {
                // Try to parse error message if JSON
                try {
                    const json = JSON.parse(response.body);
                    throw new Error(json.message || json.error || `HTTP ${response.statusCode}`);
                } catch (e) {
                    if (e instanceof Error && !e.message.startsWith('Unexpected token')) {
                        throw e;
                    }
                    throw new Error(`HTTP ${response.statusCode}: ${response.body.substring(0, 100)}`);
                }
            }
            return response.body;
        });
}

function parseWwwAuthenticateBearer(headerValue) {
    if (!headerValue) return null;
    const match = headerValue.match(/^Bearer\s+(.+)$/i);
    if (!match) return null;

    const params = {};
    const regex = /(\w+)="([^"]*)"/g;
    let pair;
    while ((pair = regex.exec(match[1])) !== null) {
        params[pair[1]] = pair[2];
    }

    return {
        realm: params.realm,
        service: params.service,
        scope: params.scope
    };
}

function stripTagOrDigest(imageName) {
    if (!imageName) return imageName;
    let normalized = imageName.split('@')[0];
    const lastSlash = normalized.lastIndexOf('/');
    const lastColon = normalized.lastIndexOf(':');
    if (lastColon > lastSlash) {
        normalized = normalized.substring(0, lastColon);
    }
    return normalized;
}

function sanitizeImageInput(imageName) {
    if (!imageName) return imageName;
    let sanitized = imageName.trim();
    sanitized = sanitized.replace(/^(docker|podman)\s+pull\s+/i, '');
    sanitized = sanitized.replace(/^https?:\/\//i, '');
    sanitized = sanitized.replace(/^['\"]+|['\"]+$/g, '');
    sanitized = sanitized.split(/\s+/)[0];
    sanitized = sanitized.replace(/^['\"]+|['\"]+$/g, '');
    return sanitized;
}

function isValidRepoName(repoName, registry) {
    if (!repoName) return false;

    const cgrPattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)+$/i;
    const dockerPattern = /^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*$/i;

    if (registry === 'cgr') {
        return cgrPattern.test(repoName);
    }
    return dockerPattern.test(repoName);
}

function levenshteinDistance(a, b) {
    const source = (a || '').toLowerCase();
    const target = (b || '').toLowerCase();
    const matrix = Array.from({ length: source.length + 1 }, () => Array(target.length + 1).fill(0));

    for (let i = 0; i <= source.length; i += 1) matrix[i][0] = i;
    for (let j = 0; j <= target.length; j += 1) matrix[0][j] = j;

    for (let i = 1; i <= source.length; i += 1) {
        for (let j = 1; j <= target.length; j += 1) {
            const cost = source[i - 1] === target[j - 1] ? 0 : 1;
            matrix[i][j] = Math.min(
                matrix[i - 1][j] + 1,
                matrix[i][j - 1] + 1,
                matrix[i - 1][j - 1] + cost
            );
        }
    }

    return matrix[source.length][target.length];
}

function findBestCgrRepoMatch(inputRepo) {
    const normalized = (inputRepo || '').toLowerCase();
    const inputLeaf = normalized.split('/').pop() || normalized;

    let best = null;
    for (const repo of CGR_KNOWN_REPOS) {
        const repoLower = repo.toLowerCase();
        const repoLeaf = repoLower.split('/').pop();
        const fullDistance = levenshteinDistance(normalized, repoLower);
        const leafDistance = levenshteinDistance(inputLeaf, repoLeaf);
        const score = Math.min(fullDistance, leafDistance);

        if (!best || score < best.score) {
            best = { repo, score };
        }
    }

    if (!best) return null;
    if (best.score <= 2) return best.repo;
    return null;
}

function buildCgrCandidates(imageName) {
    const rawRepo = stripTagOrDigest(imageName.replace(/^cgr\.dev\//i, ''));
    const candidates = [];

    if (rawRepo.includes('/')) {
        candidates.push(rawRepo);
    } else {
        candidates.push(`chainguard/${rawRepo}`);
    }

    const bestMatch = findBestCgrRepoMatch(rawRepo);
    if (bestMatch && !candidates.includes(bestMatch)) {
        candidates.push(bestMatch);
    }

    return {
        rawRepo,
        candidates: [...new Set(candidates)]
    };
}

function resolveRegistry(imageName, requestedRegistry) {
    const normalized = sanitizeImageInput(imageName).toLowerCase();
    if (normalized.startsWith('cgr.dev/')) return 'cgr';
    if (normalized.startsWith('docker.io/') || normalized.startsWith('registry-1.docker.io/')) return 'dockerhub';
    return requestedRegistry;
}

function fetchDockerHubTags(imageName) {
    let repo = stripTagOrDigest(imageName);
    repo = repo.replace(/^docker\.io\//i, '').replace(/^registry-1\.docker\.io\//i, '');
    if (!repo.includes('/')) repo = `library/${repo}`;

    if (!isValidRepoName(repo, 'dockerhub')) {
        throw new Error('Invalid Docker Hub image name format');
    }

    logDebug('dockerhub.tags.start', { input: imageName, repo });

    // 1. Get Auth Token
    const authUrl = `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repo}:pull`;
    
    return httpsGet(authUrl)
        .then(authData => {
            try {
                const token = JSON.parse(authData).token;
                if (!token) throw new Error('No token in auth response');
                return token;
            } catch (e) {
                throw new Error('Auth parse failed: ' + e.message);
            }
        })
        .then(token => {
            // 2. Get Tags
            const tagsUrl = `https://registry-1.docker.io/v2/${repo}/tags/list`;
            logDebug('dockerhub.tags.fetch', { repo, tagsUrl });
            return httpsGet(tagsUrl, { 'Authorization': `Bearer ${token}` });
        })
        .then(tagsData => {
            try {
                const json = JSON.parse(tagsData);
                return { tags: json.tags || [], resolvedImage: repo };
            } catch (e) {
                throw new Error('Tags parse failed');
            }
        });
}

function fetchCgrTagsForRepo(repo) {
    const tagsUrl = `https://cgr.dev/v2/${repo}/tags/list`;
    return httpsGetResponse(tagsUrl)
        .then(response => {
            if (response.statusCode < 400) {
                return response.body;
            }

            if (response.statusCode !== 401) {
                logDebug('cgr.tags.unexpectedStatus', {
                    repo,
                    statusCode: response.statusCode,
                    bodySnippet: (response.body || '').substring(0, 180)
                });
                throw new Error(`HTTP ${response.statusCode}: ${response.body.substring(0, 100)}`);
            }

            const challenge = parseWwwAuthenticateBearer(response.headers['www-authenticate']);
            if (!challenge || !challenge.realm) {
                throw new Error('cgr.dev auth challenge missing or invalid');
            }

            const authUrlObj = url.parse(challenge.realm, true);
            authUrlObj.query = authUrlObj.query || {};
            if (challenge.service) authUrlObj.query.service = challenge.service;
            if (challenge.scope) {
                authUrlObj.query.scope = challenge.scope;
            } else {
                authUrlObj.query.scope = `repository:${repo}:pull`;
            }
            delete authUrlObj.search;
            const authUrl = url.format(authUrlObj);
            logDebug('cgr.auth.challenge', {
                repo,
                realm: challenge.realm,
                service: challenge.service,
                scope: authUrlObj.query.scope
            });

            return httpsGet(authUrl)
                .then(authData => {
                    let token;
                    try {
                        const authJson = JSON.parse(authData);
                        token = authJson.token || authJson.access_token;
                    } catch (e) {
                        throw new Error('Auth parse failed');
                    }

                    if (!token) {
                        throw new Error('No token in cgr.dev auth response');
                    }

                    logDebug('cgr.tags.fetch', { repo, tagsUrl, hasToken: true });
                    return httpsGet(tagsUrl, { 'Authorization': `Bearer ${token}` });
                });
        });
}

function fetchCgrTags(imageName) {
    const { rawRepo, candidates } = buildCgrCandidates(imageName);
    if (!rawRepo) {
        throw new Error('Invalid cgr.dev image name');
    }

    logDebug('cgr.tags.start', { input: imageName, rawRepo, candidates });

    let sequence = Promise.reject(new Error('No cgr candidates to try'));

    candidates.forEach((candidateRepo) => {
        sequence = sequence.catch(() => {
            if (!isValidRepoName(candidateRepo, 'cgr')) {
                throw new Error(`Invalid cgr.dev image name format: ${candidateRepo}`);
            }

            return fetchCgrTagsForRepo(candidateRepo)
                .then(tagsData => {
                    const json = JSON.parse(tagsData);
                    return {
                        tags: json.tags || [],
                        resolvedImage: candidateRepo,
                        autoCorrected: candidateRepo.toLowerCase() !== rawRepo.toLowerCase()
                    };
                });
        });
    });

    return sequence.catch((err) => {
        throw new Error(err.message || 'Failed to fetch cgr.dev tags');
    });
}

function fetchTags(imageName, registry = 'dockerhub') {
    const sanitizedImageName = sanitizeImageInput(imageName);
    logDebug('tags.dispatch', { imageName, sanitizedImageName, registry });
    if (registry === 'cgr') {
        return fetchCgrTags(sanitizedImageName);
    }
    return fetchDockerHubTags(sanitizedImageName);
}

// --- HTTP Server ---
const server = http.createServer((req, res) => {
    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    const parsedUrl = url.parse(req.url, true);
    let pathname = parsedUrl.pathname;

    if (pathname === '/api/health') {
        sendJson(res, 200, {
            ok: true,
            service: 'docker-image-downloader',
            startedAt: SERVER_STARTED_AT,
            now: new Date().toISOString(),
            uptimeSeconds: Math.round(process.uptime())
        });
        return;
    }

    if (pathname === '/api/debug/ping') {
        sendJson(res, 200, {
            ok: true,
            method: req.method,
            url: req.url,
            query: parsedUrl.query,
            headers: {
                host: req.headers.host,
                origin: req.headers.origin || null,
                referer: req.headers.referer || null,
                userAgent: req.headers['user-agent'] || null
            },
            now: new Date().toISOString()
        });
        return;
    }

    // API: /api/tags
    if (pathname === '/api/tags') {
        const image = parsedUrl.query.image;
        const sanitizedImage = sanitizeImageInput(image);
        const requestedRegistry = (parsedUrl.query.registry || 'dockerhub').toLowerCase();
        const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        logDebug('api.tags.request', {
            requestId,
            image,
            sanitizedImage,
            requestedRegistry,
            rawQuery: parsedUrl.query
        });

        if (!sanitizedImage) {
            sendJson(res, 400, { error: 'Image name required' });
            return;
        }

        if (!['dockerhub', 'cgr'].includes(requestedRegistry)) {
            sendJson(res, 400, { error: 'Unsupported registry' });
            return;
        }

        const registry = resolveRegistry(sanitizedImage, requestedRegistry);
        logDebug('api.tags.resolved', { requestId, registry, requestedRegistry, image, sanitizedImage });

        fetchTags(sanitizedImage, registry)
            .then(data => {
                logDebug('api.tags.success', {
                    requestId,
                    registry,
                    tagCount: Array.isArray(data.tags) ? data.tags.length : 0
                });
                sendJson(res, 200, data);
            })
            .catch(err => {
                logDebug('api.tags.error', {
                    requestId,
                    registry,
                    error: err.message
                });
                // Return empty list on error so UI can still function manually
                sendJson(res, 200, { tags: [], error: err.message });
            });
        return;
    }

    // Serve Static Files
    if (pathname === '/') pathname = '/index.html';
    
    // Prevent directory traversal
    const safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safePath);

    fs.readFile(filePath, (err, content) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404);
                res.end('<h1>404 Not Found</h1>');
            } else {
                res.writeHead(500);
                res.end(`Server Error: ${err.code}`);
            }
        } else {
            const ext = path.extname(filePath);
            const contentType = mimeTypes[ext] || 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content);
        }
    });

});

// Start Server
server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log('Mode: Zero-Dependency (using built-in http/https)');
});

server.on('error', (err) => {
    logDebug('server.error', {
        code: err.code,
        message: err.message,
        port: PORT
    });
    console.error('Server failed to start:', err.message);
});

process.on('uncaughtException', (err) => {
    logDebug('process.uncaughtException', {
        message: err.message,
        stack: err.stack
    });
});

process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : null;
    logDebug('process.unhandledRejection', { message, stack });
});
