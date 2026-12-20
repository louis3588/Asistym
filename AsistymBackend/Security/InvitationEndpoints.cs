using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.Email;
using AsistymBackend.Service.Interface;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AsistymBackend.Security;

public static partial class InvitationEndpoints
{

    public static void MapInvitationEndpoints(this WebApplication app)
    {
        app.MapPost("/api/admin/invitations", async (Requests.InvitationEndpoints.InvitationEndpoints.InviteRequest request, HttpContext context,
            IAntiforgery csrf, AsistymDbContext db, IEmailSender emailSender, IConfiguration configuration, IHostEnvironment environment) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var adminId) || adminId <= 0)
                return Results.Unauthorized();

            var firstName = request.FirstName?.Trim() ?? "";
            var lastName = request.LastName?.Trim();
            var email = request.Email?.Trim() ?? "";
            if (!request.ManuallyApproved || firstName.Length is < 1 or > 64 || lastName?.Length > 64 ||
                email.Length is < 1 or > 254 || !new EmailAddressAttribute().IsValid(email))
                return Results.BadRequest(new { error = "Please check the invitation details and approval." });

            var normalized = email.ToUpperInvariant();
            var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            var hash = Hash(secret);
            var now = DateTime.UtcNow;
            var expires = now.AddHours(48);

            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, context.RequestAborted);
            if (await db.Users.AnyAsync(user => user.NormalizedEmail == normalized, context.RequestAborted) ||
                await db.ClientInvitations.AnyAsync(invitation => invitation.NormalizedEmail == normalized, context.RequestAborted))
                return Results.Conflict(new { error = "An account or invitation already exists for this email." });

            var client = new User { FirstName = firstName, LastName = lastName, Email = email, NormalizedEmail = normalized, Role = "Client", AccountState = AccountState.Unactivated };
            db.Users.Add(client);
            db.ClientData.Add(new ClientData { User = client, FirstName = firstName, LastName = lastName });
            var invitation = new ClientInvitation
            {
                Client = client,
                IssuedById = adminId,
                NormalizedEmail = normalized,
                TokenHash = hash,
                CreatedAt = now,
                ExpiresAt = expires,
            };
            db.ClientInvitations.Add(invitation);

            try
            {
                await db.SaveChangesAsync(context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
            }
            catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                return Results.Conflict(new { error = "An account or invitation already exists for this email." });
            }
            catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure })
            {
                return Results.Conflict(new { error = "The invitation could not be created. Please try again." });
            }
            catch (PostgresException error) when (error.SqlState == PostgresErrorCodes.SerializationFailure)
            {
                return Results.Conflict(new { error = "The invitation could not be created. Please try again." });
            }
            catch (InvalidOperationException error) when (IsSerializationFailure(error))
            {
                return Results.Conflict(new { error = "The invitation could not be created. Please try again." });
            }

            var delivery = await SendInvitationEmailAsync(db, emailSender, configuration, environment, client, invitation, secret, context.RequestAborted);
            // The raw token is retained only for local development compatibility.
            return Results.Ok(new
            {
                invitationId = invitation.Id,
                token = environment.IsDevelopment() ? secret : null,
                expiresAt = expires,
                delivery = delivery.Accepted ? "sent" : "failed",
                deliveryError = delivery.Accepted ? null : "We couldn't send the invitation email. Please try again."
            });
        }).RequireAuthorization("Admin");

        app.MapPost("/api/admin/invitations/{id:long}/resend", async (long id, HttpContext context,
            IAntiforgery csrf, AsistymDbContext db, IEmailSender emailSender, IConfiguration configuration, IHostEnvironment environment) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var invitation = await db.ClientInvitations
                .Include(item => item.Client)
                .SingleOrDefaultAsync(item => item.Id == id && item.AcceptedAt == null, context.RequestAborted);
            if (invitation is null) return Results.NotFound();

            var secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            invitation.TokenHash = Hash(secret);
            invitation.CreatedAt = DateTime.UtcNow;
            invitation.ExpiresAt = invitation.CreatedAt.AddHours(48);
            invitation.EmailStatus = InvitationEmailStatus.Pending;
            invitation.EmailLastError = null;
            await db.SaveChangesAsync(context.RequestAborted);

            var delivery = await SendInvitationEmailAsync(db, emailSender, configuration, environment, invitation.Client, invitation, secret, context.RequestAborted);
            return Results.Ok(new
            {
                invitationId = invitation.Id,
                token = environment.IsDevelopment() ? secret : null,
                expiresAt = invitation.ExpiresAt,
                delivery = delivery.Accepted ? "sent" : "failed",
                deliveryError = delivery.Accepted ? null : "We couldn't send the invitation email. Please try again."
            });
        }).RequireAuthorization("Admin");

        app.MapPost("/api/invitations/accept", async (Requests.InvitationEndpoints.InvitationEndpoints.AcceptRequest request, HttpContext context,
            IAntiforgery csrf, AsistymDbContext db, IPasswordHasher<User> hasher) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (request.Token is not { Length: 64 } || !request.Token.All(Uri.IsHexDigit) ||
                request.Password is not { Length: >= 12 and <= 256 }) return Results.BadRequest();

            var hash = Hash(request.Token.ToUpperInvariant());
            var now = DateTime.UtcNow;
            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            var invitation = await db.ClientInvitations.AsNoTracking()
                .SingleOrDefaultAsync(item => item.TokenHash == hash, context.RequestAborted);
            if (invitation is null) return Results.BadRequest(new { error = "The invitation is invalid or expired." });
            var client = await db.Users.SingleOrDefaultAsync(user => user.Id == invitation.ClientId && user.Role == "Client", context.RequestAborted);
            if (client is null || client.AccountState != AccountState.Unactivated || !string.IsNullOrEmpty(client.PasswordHash))
                return Results.BadRequest(new { error = "The invitation is invalid or expired." });

            var accepted = await db.ClientInvitations.Where(item => item.Id == invitation.Id && item.AcceptedAt == null && item.ExpiresAt > now)
                .ExecuteUpdateAsync(update => update.SetProperty(item => item.AcceptedAt, now), context.RequestAborted);
            if (accepted != 1) return Results.BadRequest(new { error = "The invitation is invalid or expired." });

            client.PasswordHash = hasher.HashPassword(client, request.Password);
            // The invitation link is delivered to the account email address and
            // is the email-verification event for this onboarding flow.
            client.IsEmailVerified = true;
            client.AccountState = AccountState.Activated;
            client.SessionVersion = Guid.NewGuid();
            await db.SaveChangesAsync(context.RequestAborted);
            await transaction.CommitAsync(context.RequestAborted);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting("authentication");
    }

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private static async Task<EmailSendResult> SendInvitationEmailAsync(
        AsistymDbContext db,
        IEmailSender emailSender,
        IConfiguration configuration,
        IHostEnvironment environment,
        User client,
        ClientInvitation invitation,
        string secret,
        CancellationToken cancellationToken)
    {
        var configuredBaseUrl = configuration["App:PublicBaseUrl"] ?? configuration["APP_PUBLIC_BASE_URL"];
        var baseUrl = string.IsNullOrWhiteSpace(configuredBaseUrl)
            ? environment.IsDevelopment() ? "http://localhost:3000" : "https://asistym.co.uk"
            : configuredBaseUrl.TrimEnd('/');
        var invitationUrl = $"{baseUrl}/onboarding#{secret}";
        invitation.EmailSendAttempts++;
        invitation.EmailLastAttemptAt = DateTime.UtcNow;

        var delivery = await emailSender.SendInvitationAsync(client.Email, client.FirstName, invitationUrl, invitation.ExpiresAt, cancellationToken);
        if (delivery.Accepted)
        {
            invitation.EmailStatus = InvitationEmailStatus.Sent;
            invitation.EmailSentAt = DateTime.UtcNow;
            invitation.EmailMessageId = delivery.MessageId;
            invitation.EmailLastError = null;
        }
        else
        {
            invitation.EmailStatus = InvitationEmailStatus.Failed;
            invitation.EmailLastError = delivery.Error;
        }

        await db.SaveChangesAsync(cancellationToken);
        return delivery;
    }

    private static bool IsSerializationFailure(Exception error)
    {
        for (Exception? current = error; current != null; current = current.InnerException)
        {
            if (current is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure }) return true;
        }

        return false;
    }

    private static async Task<bool> ValidCsrf(HttpContext context, IAntiforgery antiforgery)
    {
        try
        {
            await antiforgery.ValidateRequestAsync(context);
            return true;
        }
        catch (AntiforgeryValidationException)
        {
            return false;
        }
    }
}
