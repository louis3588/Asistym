using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.Interface;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Security;

public static partial class AccountEndpoints
{

    public static void MapAccountEndpoints(this WebApplication app)
    {
        var group = app.MapGroup("/api/auth");
        group.MapGet("/session", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(new
            {
                authenticated = context.User.Identity?.IsAuthenticated == true,
                role = context.User.FindFirstValue(ClaimTypes.Role)
            });
        }).AllowAnonymous();
        group.MapGet("/csrf", (HttpContext context, IAntiforgery antiforgery) =>
        {
            // The antiforgery system applies its own no-cache headers when it
            // issues a token. Setting Cache-Control here first only causes the
            // framework to log that it had to overwrite the header.
            return Results.Ok(new { token = antiforgery.GetAndStoreTokens(context).RequestToken });
        }).AllowAnonymous();

        group.MapPost("/forgot-password", async (Requests.AccountEndpoints.AccountEndpoints.ForgotPassword request,
            HttpContext context, IAntiforgery csrf, AsistymDbContext db, IEmailSender emailSender,
            IConfiguration configuration, IHostEnvironment environment, TimeProvider clock) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();

            var account = await FindAsync(db, request.Email);
            if (account is { AccountState: AccountState.Activated } && !string.IsNullOrWhiteSpace(account.PasswordHash))
            {
                var now = clock.GetUtcNow().UtcDateTime;
                await db.PasswordResetTokens
                    .Where(token => token.UserId == account.Id && token.UsedAt == null)
                    .ExecuteUpdateAsync(update => update.SetProperty(token => token.UsedAt, now), context.RequestAborted);

                var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
                var resetToken = new PasswordResetToken
                {
                    UserId = account.Id,
                    TokenHash = Hash(secret),
                    CreatedAt = now,
                    ExpiresAt = now.AddMinutes(15),
                };
                db.PasswordResetTokens.Add(resetToken);
                await db.SaveChangesAsync(context.RequestAborted);

                var baseUrl = GetPublicBaseUrl(configuration, environment);
                await emailSender.SendPasswordResetAsync(account.Email, account.FirstName,
                    $"{baseUrl}/forgot-password#{secret}", resetToken.ExpiresAt, context.RequestAborted);
            }

            // This response is intentionally identical for known and unknown addresses.
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting("authentication");

        group.MapPost("/reset-password", async (Requests.AccountEndpoints.AccountEndpoints.ResetPassword request,
            HttpContext context, IAntiforgery csrf, AsistymDbContext db, IPasswordHasher<User> hasher, TimeProvider clock) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (request.Token is not { Length: 64 } || !request.Token.All(Uri.IsHexDigit) || !ValidPassword(request.NewPassword))
                return Results.BadRequest(new { error = "The reset link is invalid or the password is not valid." });

            var now = clock.GetUtcNow().UtcDateTime;
            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            var token = await db.PasswordResetTokens.Include(item => item.User)
                .SingleOrDefaultAsync(item => item.TokenHash == Hash(request.Token.ToUpperInvariant()) &&
                    item.UsedAt == null && item.ExpiresAt > now, context.RequestAborted);
            if (token?.User is not { AccountState: AccountState.Activated })
                return Results.BadRequest(new { error = "The reset link is invalid or has expired." });

            var consumed = await db.PasswordResetTokens
                .Where(item => item.Id == token.Id && item.UsedAt == null && item.ExpiresAt > now)
                .ExecuteUpdateAsync(update => update.SetProperty(item => item.UsedAt, now), context.RequestAborted);
            if (consumed != 1) return Results.BadRequest(new { error = "The reset link is invalid or has expired." });

            token.User.PasswordHash = hasher.HashPassword(token.User, request.NewPassword!);
            token.User.MustChangePassword = false;
            token.User.BootstrapExpiresAt = null;
            token.User.SessionVersion = Guid.NewGuid();
            await db.SaveChangesAsync(context.RequestAborted);
            await transaction.CommitAsync(context.RequestAborted);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting("authentication");

        group.MapPost("/login", async (Requests.AccountEndpoints.AccountEndpoints.Credentials request, HttpContext context, IAntiforgery csrf,
            AsistymDbContext db, IPasswordHasher<User> hasher, TimeProvider clock) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var account = await FindAsync(db, request.Email);
            if (!Verify(account, request.Password, hasher)) return Results.Unauthorized();
            if (account!.Role == "Client" && !account.IsEmailVerified) return Results.Unauthorized();
            if (account!.MustChangePassword)
            {
                if (account.BootstrapExpiresAt <= DateTime.UtcNow || account.BootstrapExpiresAt == null)
                    return Results.Unauthorized();
                return Results.Ok(new { passwordChangeRequired = true });
            }
            if (account.SessionVersion == Guid.Empty || (account.Role != "Admin" && account.Role != "Client"))
                return Results.Unauthorized();

            account.LastLogin = clock.GetUtcNow().UtcDateTime;
            await db.SaveChangesAsync(context.RequestAborted);

            var claims = new[] { new Claim(ClaimTypes.NameIdentifier, account.Id.ToString()),
                new Claim(ClaimTypes.Role, account.Role), new Claim("session_version", account.SessionVersion.ToString()) };
            await context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme,
                new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)));
            return Results.Ok(new { passwordChangeRequired = false, role = account.Role });
        }).AllowAnonymous().RequireRateLimiting("authentication");

        group.MapPost("/bootstrap-password", async (Requests.AccountEndpoints.AccountEndpoints.BootstrapChange request, HttpContext context, IAntiforgery csrf,
            AsistymDbContext db, IPasswordHasher<User> hasher) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var account = await FindAsync(db, request.Email);
            if (!Verify(account, request.Password, hasher) || account!.Role != "Admin" || !account.MustChangePassword ||
                account.BootstrapExpiresAt == null || account.BootstrapExpiresAt <= DateTime.UtcNow)
                return Results.Unauthorized();
            if (!ValidPassword(request.NewPassword)) return Results.BadRequest(new { error = "Password must be 12 to 256 characters." });
            var oldHash = account.PasswordHash;
            var newHash = hasher.HashPassword(account, request.NewPassword!);
            var now = DateTime.UtcNow;
            var changed = await db.Users.Where(user => user.Id == account.Id && user.AccountState == AccountState.Activated && user.MustChangePassword &&
                    user.PasswordHash == oldHash && user.BootstrapExpiresAt > now)
                .ExecuteUpdateAsync(update => update.SetProperty(user => user.PasswordHash, newHash)
                    .SetProperty(user => user.MustChangePassword, false)
                    .SetProperty(user => user.BootstrapExpiresAt, (DateTime?)null)
                    .SetProperty(user => user.SessionVersion, Guid.NewGuid()));
            return changed == 1 ? Results.NoContent() : Results.Unauthorized();
        }).AllowAnonymous().RequireRateLimiting("authentication");

        group.MapPost("/password", async (Requests.AccountEndpoints.AccountEndpoints.PasswordChange request, HttpContext context, IAntiforgery csrf,
            AsistymDbContext db, IPasswordHasher<User> hasher) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return Results.Unauthorized();
            var account = await db.Users.SingleOrDefaultAsync(user => user.Id == id);
            if (!Verify(account, request.CurrentPassword, hasher)) return Results.Unauthorized();
            if (!ValidPassword(request.NewPassword)) return Results.BadRequest(new { error = "Password must be 12 to 256 characters." });
            var oldHash = account!.PasswordHash;
            var hash = hasher.HashPassword(account, request.NewPassword!);
            var changed = await db.Users.Where(user => user.Id == id && user.AccountState == AccountState.Activated && user.PasswordHash == oldHash)
                .ExecuteUpdateAsync(update => update.SetProperty(user => user.PasswordHash, hash)
                    .SetProperty(user => user.SessionVersion, Guid.NewGuid()));
            await context.SignOutAsync();
            return changed == 1 ? Results.NoContent() : Results.Unauthorized();
        }).RequireAuthorization().RequireRateLimiting("authentication");

        group.MapPost("/logout", async (HttpContext context, IAntiforgery csrf, AsistymDbContext db) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return Results.Unauthorized();
            await db.Users.Where(user => user.Id == id).ExecuteUpdateAsync(update =>
                update.SetProperty(user => user.SessionVersion, Guid.NewGuid()));
            await context.SignOutAsync();
            return Results.NoContent();
        }).RequireAuthorization();
    }

    private static bool ValidPassword(string? password) => password is { Length: >= 12 and <= 256 };

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private static string GetPublicBaseUrl(IConfiguration configuration, IHostEnvironment environment)
    {
        var configured = configuration["App:PublicBaseUrl"] ?? configuration["APP_PUBLIC_BASE_URL"];
        return string.IsNullOrWhiteSpace(configured)
            ? environment.IsDevelopment() ? "http://localhost:3000" : "https://asistym.co.uk"
            : configured.TrimEnd('/');
    }

    private static bool Verify(User? user, string? password, IPasswordHasher<User> hasher)
    {
        if (user is not { AccountState: AccountState.Activated } || string.IsNullOrEmpty(user.PasswordHash) ||
            password is not { Length: > 0 and <= 256 }) return false;

        try
        {
            return hasher.VerifyHashedPassword(user, user.PasswordHash, password) != PasswordVerificationResult.Failed;
        }
        catch (FormatException)
        {
            // Legacy or malformed hashes are never valid credentials.
            return false;
        }
    }

    private static async Task<User?> FindAsync(AsistymDbContext db, string? email)
    {
        if (string.IsNullOrWhiteSpace(email) || email.Length > 256) return null;
        var normalized = email.Trim().ToUpperInvariant();
        return await db.Users.SingleOrDefaultAsync(user => user.NormalizedEmail == normalized);
    }

    private static async Task<bool> ValidCsrf(HttpContext context, IAntiforgery antiforgery)
    {
        try { await antiforgery.ValidateRequestAsync(context); return true; }
        catch (AntiforgeryValidationException) { return false; }
    }
}
