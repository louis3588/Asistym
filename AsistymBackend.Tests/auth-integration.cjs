// Runs only against a disposable PostgreSQL cluster created by this script.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const assert = require('node:assert/strict');

const repo = path.resolve(__dirname, '..');
const backend = path.join(repo, 'AsistymBackend');
const pgBin = process.env.CATALYSTIC_TEST_PG_BIN || 'D:\\Program Files\\Postgres\\bin';
const dotnet = process.env.CATALYSTIC_TEST_DOTNET || path.join(os.homedir(), '.dotnet', 'dotnet.exe');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'catalystic-auth-test-'));
const legacyDll = process.env.ASISTYM_LEGACY_DLL;
const dbPort = 55439;
const webPort = 55440;
const firstEmail = 'test-admin@example.invalid';
const secondEmail = 'other-admin@example.invalid';
const dbEnv = {
    ...process.env,
    DOTNET_ROOT: path.dirname(dotnet),
    PATH: `${path.dirname(dotnet)}${path.delimiter}${process.env.PATH}`,
    PGHOST: `127.0.0.1:${dbPort}`,
    PGDATABASE: 'catalystic_auth_test',
    PGUSER: 'catalystic_test',
    PGPASSWORD: 'local-test-only',
    PGSSLMODE: 'disable',
    PGCHANNELBINDING: 'disable',
    ASPNETCORE_ENVIRONMENT: 'Development',
    ASPNETCORE_URLS: `https://localhost:${webPort}`,
};

function run(command, args, options = {}) {
    const result = spawnSync(command, args, { cwd: repo, env: dbEnv, encoding: 'utf8', ...options });
    if (result.error || result.status !== 0) {
        throw new Error(`${path.basename(command)} failed: ${result.error || result.stderr || result.stdout}`);
    }
    return result.stdout;
}

function pg(name) {
    return path.join(pgBin, `${name}.exe`);
}

function waitForOutput(child, needle) {
    return new Promise((resolve, reject) => {
        let output = '';
        const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${needle}: ${output}`)), 30000);
        const collect = chunk => {
            output += chunk.toString();
            if (output.includes(needle)) {
                clearTimeout(timer);
                resolve();
            }
        };
        child.stdout.on('data', collect);
        child.stderr.on('data', collect);
        child.once('exit', code => {
            clearTimeout(timer);
            reject(new Error(`Process exited ${code}: ${output}`));
        });
    });
}

function bootstrap(email) {
    return new Promise(resolve => {
        const child = spawn(dotnet, [path.join(backend, 'bin', 'Release', 'net10.0', 'AsistymBackend.dll'), 'bootstrap-admin'],
            { cwd: backend, env: dbEnv, stdio: ['pipe', 'pipe', 'pipe'] });
        let stdout = '';
        child.stdout.on('data', chunk => { stdout += chunk; });
        child.stderr.resume();
        child.on('exit', code => resolve({ code, email, secret: stdout.match(/\b[A-F0-9]{48}\b/)?.[0] }));
        child.stdin.end(`${email}\n`);
    });
}

function client() {
    const cookies = new Map();
    return {
        async request(method, route, body, token) {
            const payload = body === undefined ? undefined : JSON.stringify(body);
            return new Promise((resolve, reject) => {
                const headers = {};
                if (payload) headers['Content-Type'] = 'application/json';
                if (token) headers['X-CSRF-TOKEN'] = token;
                if (cookies.size) headers.Cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ');
                const request = https.request({ hostname: 'localhost', port: webPort, path: route, method,
                    rejectUnauthorized: false, agent: false, headers }, response => {
                    for (const cookie of response.headers['set-cookie'] || []) {
                        const pair = cookie.split(';', 1)[0];
                        const split = pair.indexOf('=');
                        cookies.set(pair.slice(0, split), pair.slice(split + 1));
                    }
                    let result = '';
                    response.on('data', chunk => { result += chunk; });
                    response.on('end', () => resolve({ status: response.statusCode, body: result }));
                });
                request.on('error', reject);
                if (payload) request.write(payload);
                request.end();
            });
        },
        async token() {
            const response = await this.request('GET', '/api/auth/csrf');
            assert.equal(response.status, 200);
            return JSON.parse(response.body).token;
        },
    };
}

(async () => {
    let postgres;
    let server;
    try {
        run(pg('initdb'), ['-D', dataDir, '-U', 'catalystic_test', '--auth=trust', '--no-locale', '--encoding=UTF8']);
        if (legacyDll) {
            fs.mkdirSync(path.join(dataDir, 'CatalysticBackend'));
            fs.mkdirSync(path.join(dataDir, 'AsistymBackend'));
            dbEnv.LOCALAPPDATA = dataDir;
        }
        postgres = spawn(pg('postgres'), ['-D', dataDir, '-h', '127.0.0.1', '-p', String(dbPort)],
            { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] });
        await waitForOutput(postgres, 'ready to accept connections');
        run(pg('createdb'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', 'catalystic_auth_test']);
        run(dotnet, ['ef', 'database', 'update', '20261125160749_AddWellnessAssessments', '--configuration', 'Release', '--project', path.join(backend, 'AsistymBackend.csproj')]);
        const seedLegacy = `WITH u AS (INSERT INTO "Users" ("FirstName", "Email", "PasswordHash", "PhoneNumber", "City", "ProfileImageUrl", "IsActive", "IsEmailVerified", "IsPhoneNumberVerified", "MustChangePassword", "SessionVersion", "Role") VALUES ('Migration Test', 'migration@example.invalid', '', '', '', '', false, false, false, false, gen_random_uuid(), 'Client') RETURNING "Id") INSERT INTO "WellnessAssessments" ("ClientId", "AssessmentDate", "Physical", "Dietary", "Social", "Emotional", "Intellectual", "Habitual", "Financial", "PREOS", "CreatedAt") SELECT "Id", '2029-01-01', 1, 2, 3, 4, 5, 6, 7, 8, now() FROM u;`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', seedLegacy]);
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', `INSERT INTO "ClientTasks" ("ClientId", "Title", "Description", "Pillar", "CreatedAt") SELECT "Id", 'Legacy task', '', 'Physical', now() FROM "Users" WHERE "Email" = 'migration@example.invalid'`]);
        const legacyLabel = `WITH p AS (INSERT INTO "BlogPosts" ("Title", "Content", "ReleaseTime", "CreatedAt", "UpdatedAt", "IsPublished") VALUES ('Legacy', 'Text', now(), now(), now(), false) RETURNING "Id") INSERT INTO "BlogLabel" ("BlogId", "Name", "Description", "Colour") SELECT "Id", 'Legacy label', '', '#123456' FROM p;`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', legacyLabel]);
        const seedStates = `INSERT INTO "Users" ("FirstName", "Email", "PasswordHash", "PhoneNumber", "City", "ProfileImageUrl", "IsActive", "IsEmailVerified", "IsPhoneNumberVerified", "MustChangePassword", "SessionVersion", "Role") VALUES ('Active', 'state-active@example.invalid', 'hash', '', '', '', true, false, false, false, gen_random_uuid(), 'Client'), ('Dormant', 'state-dormant@example.invalid', 'hash', '', '', '', false, false, false, false, gen_random_uuid(), 'Client');`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', seedStates]);
        run(dotnet, ['ef', 'database', 'update', '--configuration', 'Release', '--project', path.join(backend, 'AsistymBackend.csproj')]);
        const migratedTask = run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc', `SELECT count(*) FROM "ClientTasks" WHERE "Title" = 'Legacy task' AND "EventType" = 'Task' AND "Pillar" = 'Physical'`]).trim();
        assert.equal(migratedTask, '1', 'existing tasks remain task events');
        const migrated = run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc', `SELECT count(*) FROM "WellnessAssessments" a JOIN "ClientData" c ON c."Id" = a."ClientDataId" JOIN "Users" u ON u."Id" = c."UserId" WHERE u."Email" = 'migration@example.invalid' AND c."FirstName" = 'Migration Test' AND a."PREOS" = 8`]).trim();
        assert.equal(migrated, '1', 'migration preserves and relinks existing assessments');
        const migratedLabels = run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc', `SELECT count(*) FROM "BlogLabelBlogPost" j JOIN "BlogLabels" l ON l."Id" = j."LabelsId" JOIN "BlogPosts" p ON p."Id" = j."PostsId" WHERE l."Name" = 'Legacy label' AND p."Title" = 'Legacy'`]).trim();
        assert.equal(migratedLabels, '1', 'existing label assignments survive migration');
        const states = run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc', `SELECT string_agg("AccountState"::text, ',' ORDER BY "Email") FROM "Users" WHERE "Email" IN ('migration@example.invalid', 'state-active@example.invalid', 'state-dormant@example.invalid')`]).trim();
        assert.equal(states, '0,1,2', 'migration preserves inactive, active and dormant states');
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', `DELETE FROM "Users" WHERE "Email" IN ('state-active@example.invalid', 'state-dormant@example.invalid')`]);
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', `DELETE FROM "Users" WHERE "Email" = 'migration@example.invalid'`]);
        const sql = `INSERT INTO "Users" ("FirstName", "Email", "PasswordHash", "PhoneNumber", "City", "DateOfBirth", "ProfileImageUrl", "AccountState", "IsEmailVerified", "IsPhoneNumberVerified", "MustChangePassword", "SessionVersion") VALUES ('Test', '${firstEmail}', '', '', '', '2000-01-01Z', '', 0, false, false, false, '00000000-0000-0000-0000-000000000000'), ('Test', '${secondEmail}', '', '', '', '2000-01-01Z', '', 0, false, false, false, '00000000-0000-0000-0000-000000000000')`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', sql]);
        const attempts = await Promise.all([bootstrap(firstEmail), bootstrap(secondEmail)]);
        assert.equal(attempts.filter(attempt => attempt.code === 0).length, 1, 'only one bootstrap may succeed');
        const winner = attempts.find(attempt => attempt.code === 0);
        const { email, secret } = winner;
        assert.ok(secret, 'bootstrap must emit a test credential');
        const bootstrapState = run(pg('psql'), [
            '-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test',
            '-d', 'catalystic_auth_test', '-tAc',
            'SELECT "AccountState" = 1 AND "IsEmailVerified" AND "IsPhoneNumberVerified" AND "MustChangePassword" AND "Role" = \'Admin\' AND "BootstrapExpiresAt" > now() AND "PasswordHash" <> \'\' FROM "Users" WHERE "Role" = \'Admin\'',
        ]).trim();
        assert.equal(bootstrapState, 't', 'bootstrap must set administrator state');
        server = spawn(dotnet, [legacyDll || path.join(backend, 'bin', 'Release', 'net10.0', 'AsistymBackend.dll')],
            { cwd: backend, env: legacyDll ? { ...dbEnv, ASPNETCORE_CONTENTROOT: path.join(dataDir, 'CatalysticBackend') } : dbEnv, stdio: ['ignore', 'pipe', 'pipe'] });
        await waitForOutput(server, 'Application started');
        const first = client();
        let token = await first.token();
        const enquiry = { name: 'Test Visitor', email: 'visitor@example.invalid', contactPreference: 'Email', service: 4, message: 'A test enquiry', consent: true, website: '' };
        assert.equal((await first.request('POST', '/api/enquiries', enquiry)).status, 400);
        assert.equal((await first.request('POST', '/api/enquiries', { ...enquiry, consent: false }, token)).status, 400);
        assert.equal((await first.request('POST', '/api/enquiries', enquiry, token)).status, 201);
        assert.equal((await first.request('GET', '/api/admin/enquiries/')).status, 401);
        const credentials = { email, password: secret };
        assert.equal((await first.request('POST', '/api/auth/login', credentials)).status, 400);
        assert.equal((await first.request('POST', '/api/auth/login', credentials, 'wrong')).status, 400);
        let response = await first.request('POST', '/api/auth/login', credentials, token);
        assert.equal(response.status, 200);
        assert.equal(JSON.parse(response.body).passwordChangeRequired, true);
        assert.equal((await first.request('POST', '/api/auth/logout', {}, token)).status, 401);
        const newPassword = 'Initial test password 123!';
        response = await first.request('POST', '/api/auth/bootstrap-password', { ...credentials, newPassword }, token);
        assert.equal(response.status, 204, `bootstrap password update: ${response.body}`);
        assert.equal((await first.request('POST', '/api/auth/bootstrap-password', { ...credentials, newPassword }, token)).status, 401);
        response = await first.request('POST', '/api/auth/login', { email, password: newPassword }, token);
        assert.equal(response.status, 200);
        assert.equal(JSON.parse(response.body).passwordChangeRequired, false);
        const lastLogin = run(pg('psql'), [
            '-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test',
            '-d', 'catalystic_auth_test', '-tAc',
            `SELECT "LastLogin" IS NOT NULL FROM "Users" WHERE "Email" = '${email}'`,
        ]).trim();
        assert.equal(lastLogin, 't', 'successful login must persist LastLogin');
        const received = await first.request('GET', '/api/admin/enquiries/');
        assert.equal(received.status, 200);
        const enquiries = JSON.parse(received.body);
        assert.equal(enquiries.length, 1);
        assert.equal(enquiries[0].message, enquiry.message);
        token = await first.token();
        assert.equal((await first.request('PATCH', `/api/admin/enquiries/${enquiries[0].id}`, { status: 'Consultation requested' }, token)).status, 204);
        const second = client();
        let secondToken = await second.token();
        assert.equal((await second.request('POST', '/api/auth/login', { email, password: newPassword }, secondToken)).status, 200);
        token = await first.token();
        secondToken = await second.token();
        assert.equal((await first.request('POST', '/api/auth/logout', {}, 'wrong')).status, 400);
        assert.equal((await first.request('POST', '/api/auth/logout', {}, token)).status, 204);
        assert.equal((await second.request('POST', '/api/auth/logout', {}, secondToken)).status, 401);

        token = await first.token();
        assert.equal((await first.request('POST', '/api/auth/login', { email, password: newPassword }, token)).status, 200);
        const third = client();
        let thirdToken = await third.token();
        assert.equal((await third.request('POST', '/api/auth/login', { email, password: newPassword }, thirdToken)).status, 200);
        token = await first.token();
        thirdToken = await third.token();
        const changedPassword = 'Updated test password 456!';
        assert.equal((await first.request('POST', '/api/auth/password', {
            currentPassword: newPassword,
            newPassword: changedPassword,
        }, token)).status, 204);
        assert.equal((await third.request('POST', '/api/auth/logout', {}, thirdToken)).status, 401);

        let survivingSession;
        if (legacyDll) {
            await new Promise(resolve => { server.once('exit', resolve); server.kill(); });
            server = spawn(dotnet, [legacyDll],
                { cwd: backend, env: { ...dbEnv, ASPNETCORE_CONTENTROOT: path.join(dataDir, 'CatalysticBackend') }, stdio: ['ignore', 'pipe', 'pipe'] });
            await waitForOutput(server, 'Application started');
            survivingSession = client();
            const sessionToken = await survivingSession.token();
            assert.equal((await survivingSession.request('POST', '/api/auth/login', { email, password: changedPassword }, sessionToken)).status, 200);
        }

        // Restart to reset the process-local login rate limiter for the remaining checks.
        await new Promise(resolve => {
            server.once('exit', resolve);
            server.kill();
        });
        server = spawn(dotnet, [path.join(backend, 'bin', 'Release', 'net10.0', 'AsistymBackend.dll')],
            { cwd: backend, env: legacyDll ? { ...dbEnv, ASPNETCORE_CONTENTROOT: path.join(dataDir, 'AsistymBackend') } : dbEnv, stdio: ['ignore', 'pipe', 'pipe'] });
        await waitForOutput(server, 'Application started');
        if (survivingSession) {
            assert.equal((await survivingSession.request('GET', '/api/admin/enquiries/')).status, 200, 'an existing legacy cookie survives the application rename');
            console.log('Legacy authentication cookie survived the renamed backend.');
        }
        const afterChange = client();
        const afterChangeToken = await afterChange.token();
        assert.equal((await afterChange.request('POST', '/api/auth/login', { email, password: newPassword }, afterChangeToken)).status, 401);
        assert.equal((await afterChange.request('POST', '/api/auth/login', { email, password: changedPassword }, afterChangeToken)).status, 200);

        // Create two synthetic clients in the disposable database, never in Neon.
        const seedClients = `INSERT INTO "Users" ("FirstName", "Email", "PasswordHash", "PhoneNumber", "City", "DateOfBirth", "ProfileImageUrl", "AccountState", "IsEmailVerified", "IsPhoneNumberVerified", "MustChangePassword", "SessionVersion", "Role") SELECT name, address, "PasswordHash", '', '', '2000-01-01Z', '', 1, true, false, false, gen_random_uuid(), 'Client' FROM "Users" CROSS JOIN (VALUES ('Client One', 'client-one@example.invalid'), ('Client Two', 'client-two@example.invalid')) AS clients(name, address) WHERE "Role" = 'Admin'`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', seedClients]);
        const directory = await afterChange.request('GET', '/api/admin/clients/');
        assert.equal(directory.status, 200);
        const clients = JSON.parse(directory.body);
        assert.equal(clients.length, 2);
        const clientOne = clients.find(item => item.email === 'client-one@example.invalid');
        const clientTwo = clients.find(item => item.email === 'client-two@example.invalid');
        const adminToken = await afterChange.token();
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientOne.id}/private-notes`, { content: 'Private observation' })).status, 400);
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientOne.id}/private-notes`, { content: 'Private observation' }, adminToken)).status, 201);
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientOne.id}/shared-notes`, { content: 'Shared observation' }, adminToken)).status, 201);
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientOne.id}/tasks`, { title: 'Test task', description: 'A task', pillar: 'Physical', dueAt: null }, adminToken)).status, 201);
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientTwo.id}/shared-notes`, { content: 'Other client note' }, adminToken)).status, 201);
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientOne.id}/tasks`, { title: 'Invalid', pillar: 'Unknown' }, adminToken)).status, 400);
        const owner = client();
        const ownerToken = await owner.token();
        assert.equal((await owner.request('POST', '/api/auth/login', { email: clientOne.email, password: changedPassword }, ownerToken)).status, 200);
        const assessment = { assessmentDate: '2030-01-01', physical: 6, dietary: 5, social: 4, emotional: 7, intellectual: 8, habitual: 3, financial: 5, preos: 6 };
        const assessmentPath = `/api/admin/clients/${clientOne.id}/assessments/`;
        assert.equal((await client().request('GET', assessmentPath)).status, 401);
        assert.equal((await owner.request('GET', assessmentPath)).status, 403);
        assert.equal((await afterChange.request('POST', assessmentPath, assessment, adminToken)).status, 405);
        const seedAssessment = `WITH c AS (INSERT INTO "ClientData" ("UserId", "FirstName") VALUES (${clientOne.id}, 'Client One') RETURNING "Id") INSERT INTO "WellnessAssessments" ("ClientDataId", "AssessmentDate", "Physical", "Dietary", "Social", "Emotional", "Intellectual", "Habitual", "Financial", "PREOS", "CreatedAt") SELECT "Id", '2030-01-01', 6, 5, 4, 7, 8, 3, 5, 6, now() FROM c`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', seedAssessment]);
        const assessments = JSON.parse((await afterChange.request('GET', assessmentPath)).body);
        assert.equal(assessments[0].total, 44);
        assert.equal(assessments[0].mean, 5.5);
        assert.equal(assessments[0].preos, 6);
        const clientAssessments = JSON.parse((await owner.request('GET', '/api/client/assessments')).body);
        assert.equal(clientAssessments.length, 1);
        assert.ok(Math.abs(clientAssessments[0].score - 38 / 7) < 0.0001);
        assert.equal(Object.hasOwn(clientAssessments[0], 'preos'), false);
        const nextReviewDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
        const weekly = { nextReviewDate, physical: 5, dietary: 5, social: 5, emotional: 5, intellectual: 5, habitual: 5, financial: 5 };
        const weeklyToken = await owner.token();
        assert.equal((await owner.request('POST', '/api/client/weekly-reviews/', weekly)).status, 400);
        assert.equal((await owner.request('POST', '/api/client/weekly-reviews/', { ...weekly, physical: 10.01 }, weeklyToken)).status, 400);
        assert.equal((await owner.request('POST', '/api/client/weekly-reviews/', { ...weekly, dietary: 1.234 }, weeklyToken)).status, 400);
        assert.equal((await owner.request('POST', '/api/client/weekly-reviews/', { ...weekly, nextReviewDate: new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10) }, weeklyToken)).status, 400);
        assert.equal((await owner.request('POST', '/api/client/weekly-reviews/', weekly, weeklyToken)).status, 201);
        assert.equal((await owner.request('POST', '/api/client/weekly-reviews/', weekly, weeklyToken)).status, 409);
        assert.equal(JSON.parse((await owner.request('GET', '/api/client/work/')).body).nextReviewDate, nextReviewDate);
        const reviewsPath = `/api/admin/clients/${clientOne.id}/weekly-reviews/`;
        assert.equal((await owner.request('GET', reviewsPath)).status, 403);
        const reviews = JSON.parse((await afterChange.request('GET', reviewsPath)).body);
        assert.equal(reviews[0].status, 'PendingContact');
        const reviewPath = `${reviewsPath}${reviews[0].id}`;
        assert.equal((await afterChange.request('POST', `${reviewPath}/complete`, { preos: 6 }, adminToken)).status, 409);
        assert.equal((await afterChange.request('POST', `/api/admin/clients/${clientTwo.id}/weekly-reviews/${reviews[0].id}/contacted`, {}, adminToken)).status, 409);
        assert.equal((await afterChange.request('POST', `${reviewPath}/contacted`, {}, adminToken)).status, 204);
        assert.equal((await afterChange.request('POST', `${reviewPath}/complete`, { preos: 10.01 }, adminToken)).status, 400);
        assert.equal(JSON.parse((await afterChange.request('GET', reviewsPath)).body)[0].status, 'Contacted');
        assert.equal((await afterChange.request('POST', `${reviewPath}/complete`, { preos: 6 }, adminToken)).status, 204);
        assert.equal((await afterChange.request('POST', `${reviewPath}/complete`, { preos: 6 }, adminToken)).status, 409);
        assert.equal(JSON.parse((await owner.request('GET', '/api/client/assessments')).body).length, 2);
        const retainedCheck = `DELETE FROM "Users" WHERE "Id" = ${clientOne.id}; SELECT count(*) FROM "WellnessAssessments" a JOIN "ClientData" c ON c."Id" = a."ClientDataId" WHERE c."UserId" IS NULL AND c."FirstName" = 'Client One' AND a."PREOS" = 6 AND a."AssessmentDate" = '2030-01-01';`;
        const blog = { title: 'Test article', content: '<script>text only</script>', isPublished: true, releaseTime: null };
        assert.equal((await owner.request('POST', '/api/admin/blog/labels', { name: 'Habits', colour: '#228844' }, ownerToken)).status, 403);
        assert.equal((await afterChange.request('POST', '/api/admin/blog/labels', { name: 'Habits', colour: '#228844' })).status, 400);
        assert.equal((await afterChange.request('POST', '/api/admin/blog/labels', { name: 'Bad', colour: 'red' }, adminToken)).status, 400);
        const label = JSON.parse((await afterChange.request('POST', '/api/admin/blog/labels', { name: 'Habits', colour: '#228844' }, adminToken)).body);
        blog.labelIds = [label.id];
        assert.equal((await client().request('POST', '/api/admin/blog/', blog)).status, 401);
        assert.equal((await owner.request('POST', '/api/admin/blog/', blog, ownerToken)).status, 403);
        assert.equal((await afterChange.request('POST', '/api/admin/blog/', blog)).status, 400);
        const createdBlog = await afterChange.request('POST', '/api/admin/blog/', blog, adminToken);
        assert.equal(createdBlog.status, 200);
        const blogId = JSON.parse(createdBlog.body).id;
        assert.equal(JSON.parse((await client().request('GET', `/api/blog/?labelId=${label.id}`)).body).length, 1);
        assert.equal((await afterChange.request('PUT', `/api/admin/blog/labels/${label.id}`, { name: 'Habits updated', colour: '#FF0011' }, adminToken)).status, 200);
        assert.equal(JSON.parse((await client().request('GET', `/api/blog/${blogId}`)).body).labels[0].name, 'Habits updated');
        assert.equal((await afterChange.request('PUT', `/api/admin/blog/${blogId}`, { ...blog, labelIds: [] }, adminToken)).status, 200);
        assert.equal(JSON.parse((await client().request('GET', `/api/blog/?labelId=${label.id}`)).body).length, 0);
        assert.equal((await client().request('GET', `/api/blog/${blogId}`)).status, 200);
        assert.equal((await afterChange.request('PUT', `/api/admin/blog/${blogId}`, { ...blog, isPublished: false }, adminToken)).status, 200);
        assert.equal((await client().request('GET', `/api/blog/${blogId}`)).status, 404);
        assert.equal((await afterChange.request('DELETE', `/api/admin/blog/${blogId}`, {}, adminToken)).status, 204);
        const forbiddenDirectory = await owner.request('GET', '/api/admin/clients/');
        assert.equal(forbiddenDirectory.status, 403, forbiddenDirectory.body);
        assert.equal((await owner.request('GET', `/api/admin/clients/${clientTwo.id}`)).status, 403);
        assert.equal((await owner.request('POST', `/api/admin/clients/${clientTwo.id}/private-notes`, { content: 'Forbidden' }, ownerToken)).status, 403);
        const ownerWork = await owner.request('GET', '/api/client/work/');
        assert.equal(ownerWork.status, 200);
        const work = JSON.parse(ownerWork.body);
        assert.deepEqual(work.notes.map(note => note.content), ['Shared observation']);
        assert.deepEqual(work.tasks.map(task => task.title), ['Test task']);
        assert.ok(!ownerWork.body.includes('Private observation'));
        assert.ok(!ownerWork.body.includes('Other client note'));
        const manipulatedWork = await owner.request('GET', `/api/client/work/?clientId=${clientTwo.id}`);
        assert.deepEqual(JSON.parse(manipulatedWork.body).notes.map(note => note.content), ['Shared observation']);
        const other = client();
        const otherToken = await other.token();
        assert.equal((await other.request('POST', '/api/auth/login', { email: clientTwo.email, password: changedPassword }, otherToken)).status, 200);
        const otherWork = await other.request('GET', '/api/client/work/');
        assert.equal(otherWork.status, 200);
        assert.deepEqual(JSON.parse(otherWork.body).notes.map(note => note.content), ['Other client note']);
        assert.deepEqual(JSON.parse(otherWork.body).tasks, []);
        const calendarPath = `/api/admin/clients/${clientOne.id}/calendar`;
        assert.equal((await client().request('GET', '/api/admin/calendar')).status, 401);
        assert.equal((await owner.request('GET', '/api/admin/calendar')).status, 403);
        assert.equal((await client().request('GET', '/api/client/calendar/')).status, 401);
        assert.equal((await owner.request('GET', `${calendarPath}/`)).status, 403);
        assert.equal((await owner.request('POST', '/api/client/calendar/requests', { message: 'Please call' })).status, 400);
        assert.equal((await owner.request('POST', '/api/client/calendar/requests', { message: 'Please call' }, weeklyToken)).status, 201);
        assert.equal((await owner.request('POST', '/api/client/calendar/requests', { message: '   ' }, weeklyToken)).status, 400);
        const requests = JSON.parse((await afterChange.request('GET', `${calendarPath}/`)).body).requests;
        assert.equal(requests[0].status, 'Pending');
        const appointment = { type: 'Call', title: 'Review call', description: 'Discuss progress', startsAt: '2099-02-01T10:00:00Z', endsAt: '2099-02-01T11:00:00Z', callRequestId: requests[0].id };
        assert.equal((await owner.request('POST', `${calendarPath}/events`, appointment, ownerToken)).status, 403);
        assert.equal((await afterChange.request('POST', `${calendarPath}/events`, appointment)).status, 400);
        assert.equal((await afterChange.request('POST', `${calendarPath}/events`, { ...appointment, endsAt: appointment.startsAt }, adminToken)).status, 400);
        assert.equal((await afterChange.request('POST', `${calendarPath}/events`, appointment, adminToken)).status, 201);
        const ownEvents = JSON.parse((await owner.request('GET', '/api/client/calendar/')).body);
        assert.equal(ownEvents[0].title, 'Review call');
        const adminCalendar = JSON.parse((await afterChange.request('GET', '/api/admin/calendar')).body);
        assert.ok(adminCalendar.clients.some(item => item.id === clientOne.id));
        assert.ok(adminCalendar.appointments.some(item => item.title === 'Review call' && item.clientId === clientOne.id));
        assert.equal(JSON.parse((await afterChange.request('GET', `${calendarPath}/`)).body).requests[0].status, 'Scheduled');
        assert.equal((await other.request('GET', `/api/client/calendar/events/${ownEvents[0].id}/file`)).status, 404);
        assert.equal((await client().request('GET', `/api/client/calendar/events/${ownEvents[0].id}/file`)).status, 401);
        assert.equal((await afterChange.request('GET', `/api/admin/clients/${clientTwo.id}/calendar/events/${ownEvents[0].id}/file`)).status, 404);
        assert.match((await owner.request('GET', `/api/client/calendar/events/${ownEvents[0].id}/file`)).body, /BEGIN:VCALENDAR/);
        assert.deepEqual(JSON.parse((await other.request('GET', '/api/client/calendar/')).body), []);
        assert.equal((await afterChange.request('POST', `${calendarPath}/requests/${requests[0].id}/decline`, {}, adminToken)).status, 404);
        const concurrent = { type: 'Meeting', title: 'Meeting', description: '', startsAt: '2099-02-01T12:00:00Z', endsAt: '2099-02-01T13:00:00Z' };
        const attemptsAtSameTime = await Promise.all([
            afterChange.request('POST', `${calendarPath}/events`, concurrent, adminToken),
            afterChange.request('POST', `/api/admin/clients/${clientTwo.id}/calendar/events`, concurrent, adminToken),
        ]);
        assert.deepEqual(attemptsAtSameTime.map(result => result.status).sort(), [201, 400]);
        assert.equal((await afterChange.request('PATCH', `/api/admin/clients/${clientOne.id}/access`, { active: false }, adminToken)).status, 204);
        assert.equal((await owner.request('GET', '/api/client/work/')).status, 401);
        assert.equal((await afterChange.request('PATCH', `/api/admin/clients/${clientOne.id}/access`, { active: true }, adminToken)).status, 204);
        assert.equal((await client().request('GET', '/api/client/work/')).status, 401);

        const invite = { firstName: 'Invited', lastName: 'Client', email: 'invited@example.invalid', manuallyApproved: true };
        assert.equal((await client().request('POST', '/api/admin/invitations', invite)).status, 401);
        assert.equal((await other.request('POST', '/api/admin/invitations', invite, otherToken)).status, 403);
        assert.equal((await afterChange.request('POST', '/api/admin/invitations', { ...invite, manuallyApproved: false }, adminToken)).status, 400);
        const concurrentInvites = await Promise.all([
            afterChange.request('POST', '/api/admin/invitations', invite, adminToken),
            afterChange.request('POST', '/api/admin/invitations', invite, adminToken),
        ]);
        assert.equal(concurrentInvites.filter(result => result.status === 200).length, 1);
        assert.equal(concurrentInvites.filter(result => result.status === 409).length, 1, `statuses: ${concurrentInvites.map(result => result.status).join(', ')}`);
        const inviteToken = JSON.parse(concurrentInvites.find(result => result.status === 200).body).token;
        const storedHash = run(pg('psql'), [
            '-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc',
            'SELECT "TokenHash" FROM "ClientInvitations" WHERE "NormalizedEmail" = \'INVITED@EXAMPLE.INVALID\'',
        ]).trim();
        assert.notEqual(storedHash, inviteToken);
        assert.equal(storedHash, require('node:crypto').createHash('sha256').update(inviteToken).digest('hex').toUpperCase());
        const pendingDirectory = await afterChange.request('GET', '/api/admin/clients/');
        assert.equal(JSON.parse(pendingDirectory.body).find(item => item.email === invite.email).isActive, false);
        const invitedClient = client();
        const invitedCsrf = await invitedClient.token();
        const setup = { token: inviteToken, password: 'A test client password!' };
        assert.equal((await invitedClient.request('POST', '/api/invitations/accept', setup)).status, 400);
        const acceptances = await Promise.all([
            invitedClient.request('POST', '/api/invitations/accept', setup, invitedCsrf),
            invitedClient.request('POST', '/api/invitations/accept', setup, invitedCsrf),
        ]);
        assert.deepEqual(acceptances.map(result => result.status).sort(), [204, 400].sort());
        assert.equal((await invitedClient.request('POST', '/api/invitations/accept', setup, invitedCsrf)).status, 400);
        assert.equal((await invitedClient.request('POST', '/api/auth/login', { email: invite.email, password: setup.password }, invitedCsrf)).status, 200);
        assert.equal((await invitedClient.request('GET', '/api/client/work/')).status, 200);
        assert.equal((await invitedClient.request('GET', '/api/admin/clients/')).status, 403);
        const invitedDirectory = await afterChange.request('GET', '/api/admin/clients/');
        const invitedAccount = JSON.parse(invitedDirectory.body).find(item => item.email === invite.email);
        assert.equal(invitedAccount.isActive, true);
        const emailVerified = run(pg('psql'), [
            '-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc',
            'SELECT "IsEmailVerified" FROM "Users" WHERE "Email" = \'invited@example.invalid\'',
        ]).trim();
        assert.equal(emailVerified, 't');
        assert.equal((await afterChange.request('PATCH', `/api/admin/clients/${invitedAccount.id}/access`, { active: false }, adminToken)).status, 204);
        assert.equal((await invitedClient.request('GET', '/api/client/work/')).status, 401);
        assert.equal((await afterChange.request('PATCH', `/api/admin/clients/${invitedAccount.id}/access`, { active: true }, adminToken)).status, 204);
        const expiredInvite = await afterChange.request('POST', '/api/admin/invitations', { ...invite, email: 'expired@example.invalid' }, adminToken);
        assert.equal(expiredInvite.status, 200);
        const expireSql = `UPDATE "ClientInvitations" SET "ExpiresAt" = now() - interval '1 second' WHERE "NormalizedEmail" = 'EXPIRED@EXAMPLE.INVALID'`;
        run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-v', 'ON_ERROR_STOP=1', '-c', expireSql]);
        const expiredClient = client();
        const expiredCsrf = await expiredClient.token();
        assert.equal((await expiredClient.request('POST', '/api/invitations/accept', { token: JSON.parse(expiredInvite.body).token, password: setup.password }, expiredCsrf)).status, 400);
        const retained = run(pg('psql'), ['-h', '127.0.0.1', '-p', String(dbPort), '-U', 'catalystic_test', '-d', 'catalystic_auth_test', '-tAc', retainedCheck]).trim();
        assert.equal(retained.split(/\s+/).pop(), '1', 'assessment and name survive account deletion without a user link');
        console.log('PostgreSQL invitation, authentication, enquiries, client ownership, notes, tasks, assessments and retention relationship checks passed.');
    } finally {
        if (server) server.kill();
        if (postgres) {
            spawnSync(pg('pg_ctl'), ['-D', dataDir, '-m', 'fast', '-w', 'stop'], { encoding: 'utf8' });
        }
        fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
