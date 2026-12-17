const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const dotenv = require("dotenv");

const rootDirectory = path.resolve(__dirname, "../..");
const environmentPath = path.join(rootDirectory, "AsistymBackend", ".env.neon-test");

if (!fs.existsSync(environmentPath)) {
  throw new Error("AsistymBackend/.env.neon-test is required for integration data setup.");
}

const environment = dotenv.parse(fs.readFileSync(environmentPath));
const required = ["PGHOST", "PGDATABASE", "PGUSER", "PGPASSWORD", "PGSSLMODE"];
const missing = required.filter(name => !environment[name]);
if (missing.length > 0) {
  throw new Error(`Missing test database settings: ${missing.join(", ")}`);
}

// ASP.NET Core Identity's version 3 password format. Keeping this fixture
// local to the test branch gives the HTTP integration suite a stable client
// credential without storing a plaintext password in PostgreSQL.
const crypto = require("node:crypto");
const integrationPassword = "Integration client password 123!";
const salt = Buffer.from("asistym-neon-test");
const passwordKey = crypto.pbkdf2Sync(integrationPassword, salt, 100000, 32, "sha512");
const passwordHash = Buffer.concat([
  Buffer.from([1]),
  Buffer.from([0, 0, 0, 2]),
  Buffer.from([0, 1, 134, 160]),
  Buffer.from([0, 0, 0, salt.length]),
  salt,
  passwordKey,
]).toString("base64");

const integrationEmail = "integration-client@asistym.invalid";
const secondIntegrationEmail = "integration-other-client@asistym.invalid";
const escapedPasswordHash = passwordHash.replaceAll("'", "''");

const sql = `
UPDATE "Users"
SET "FirstName" = 'Integration', "LastName" = 'Client', "NormalizedEmail" = UPPER(BTRIM("Email")), "PasswordHash" = '${escapedPasswordHash}',
    "PhoneNumber" = '', "City" = '', "DateOfBirth" = '1990-01-01T00:00:00Z', "ProfileImageUrl" = '',
    "AccountState" = 1, "MustChangePassword" = FALSE, "Role" = 'Client',
    "SessionVersion" = gen_random_uuid(), "IsEmailVerified" = FALSE, "IsPhoneNumberVerified" = FALSE,
    "ComfirmationTokenHash" = '', "ConformationTokenExpiry" = NULL, "LastLogin" = NULL
WHERE "Email" = '${integrationEmail}';

INSERT INTO "Users" ("FirstName", "LastName", "Email", "NormalizedEmail", "PasswordHash", "PhoneNumber", "City", "DateOfBirth", "ProfileImageUrl", "AccountState", "MustChangePassword", "Role", "SessionVersion", "IsEmailVerified", "IsPhoneNumberVerified", "ComfirmationTokenHash")
SELECT 'Integration', 'Client', '${integrationEmail}', UPPER('${integrationEmail}'), '${escapedPasswordHash}', '', '', '1990-01-01T00:00:00Z', '', 1, FALSE, 'Client', gen_random_uuid(), FALSE, FALSE, ''
WHERE NOT EXISTS (SELECT 1 FROM "Users" WHERE "Email" = '${integrationEmail}');

INSERT INTO "ClientData" ("UserId", "FirstName", "LastName")
SELECT "Id", 'Integration', 'Client' FROM "Users" WHERE "Email" = '${integrationEmail}'
  AND NOT EXISTS (SELECT 1 FROM "ClientData" data INNER JOIN "Users" user_record ON user_record."Id" = data."UserId" WHERE user_record."Email" = '${integrationEmail}');

DELETE FROM "WeeklyReviews" WHERE "ClientDataId" IN (SELECT data."Id" FROM "ClientData" data INNER JOIN "Users" user_record ON user_record."Id" = data."UserId" WHERE user_record."Email" = '${integrationEmail}');
DELETE FROM "CallRequests" WHERE "ClientId" IN (SELECT "Id" FROM "Users" WHERE "Email" = '${integrationEmail}');
DELETE FROM "ClientTasks" WHERE "ClientId" IN (SELECT "Id" FROM "Users" WHERE "Email" = '${integrationEmail}') AND "Title" = 'Integration task';
DELETE FROM "SharedClientNotes" WHERE "ClientId" IN (SELECT "Id" FROM "Users" WHERE "Email" = '${integrationEmail}') AND "Content" = 'Integration shared note';
DELETE FROM "Enquiries" WHERE "Email" = 'integration-visitor@asistym.invalid';

INSERT INTO "ClientTasks" ("ClientId", "Title", "Description", "Pillar", "DueAt", "CompletedAt", "CreatedAt", "EventType")
SELECT "Id", 'Integration task', 'A task loaded from Neon.', 'Physical', NULL, NULL, NOW(), 'Task'
FROM "Users" WHERE "Email" = '${integrationEmail}';

INSERT INTO "SharedClientNotes" ("ClientId", "Content", "SharedAt")
SELECT "Id", 'Integration shared note', NOW() FROM "Users" WHERE "Email" = '${integrationEmail}';

INSERT INTO "WellnessAssessments" ("ClientDataId", "AssessmentDate", "Physical", "Dietary", "Social", "Emotional", "Intellectual", "Habitual", "Financial", "PREOS", "CreatedAt")
SELECT data."Id", '2020-01-01', 6, 5, 4, 7, 8, 3, 5, 6, NOW()
FROM "ClientData" data INNER JOIN "Users" user_record ON user_record."Id" = data."UserId"
WHERE user_record."Email" = '${integrationEmail}'
  AND NOT EXISTS (SELECT 1 FROM "WellnessAssessments" assessment WHERE assessment."ClientDataId" = data."Id" AND assessment."AssessmentDate" = '2020-01-01');

INSERT INTO "BlogPosts" ("Title", "Content", "IsPublished", "ReleaseTime", "CreatedAt", "UpdatedAt")
SELECT 'Integration test article', 'Content loaded from the Neon integration branch.', TRUE, NOW(), NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "BlogPosts" WHERE "IsPublished" AND "ReleaseTime" <= NOW()
);

INSERT INTO "AboutAdminRecords" ("Subheader", "Description", "Position", "CreatedAt", "UpdatedAt", "IsPublic")
SELECT 'Integration test introduction', 'Introduction loaded from the Neon integration branch.',
       (SELECT COALESCE(MAX("Position"), -1) + 1 FROM "AboutAdminRecords"), NOW(), NOW(), TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM "AboutAdminRecords" WHERE "Subheader" = 'Integration test introduction'
);
`;

const result = spawnSync("psql", ["--no-password", "--command", sql], {
  cwd: rootDirectory,
  env: { ...process.env, ...environment, PGPASSWORD: environment.PGPASSWORD },
  stdio: "inherit",
});

if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
