using System.Security.Claims;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Security;

public static partial class ClientWorkEndpoints
{

    private static readonly string[] Pillars =
        ["Physical", "Dietary", "Social", "Emotional", "Intellectual", "Habitual", "Financial"];

    public static void MapClientWorkEndpoints(this WebApplication app)
    {
        var admin = app.MapGroup("/api/admin/clients").RequireAuthorization("Admin");

        admin.MapGet("/", async (AsistymDbContext db, HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var clients = await db.Users.AsNoTracking().Where(user => user.Role == "Client")
                .OrderBy(user => user.FirstName).ThenBy(user => user.Id).Take(100)
                .Select(user => new { user.Id, user.FirstName, user.LastName, user.Email, user.PhoneNumber, user.City, user.DateOfBirth, user.ProfileImageUrl, IsActive = user.AccountState == AccountState.Activated, user.AccountState, PendingReviews = db.WeeklyReviews.Count(review => review.ClientData.UserId == user.Id && review.Status != "Completed"), PendingCalls = db.CallRequests.Count(request => request.ClientId == user.Id && request.Status == "Pending") })
                .ToListAsync(context.RequestAborted);
            return Results.Ok(clients.Select(client => new
            {
                client.Id,
                client.FirstName,
                client.LastName,
                client.Email,
                client.PhoneNumber,
                client.City,
                client.ProfileImageUrl,
                client.IsActive,
                client.AccountState,
                client.PendingReviews,
                client.PendingCalls,
                NotificationCount = client.PendingReviews + client.PendingCalls,
                Age = CalculateAge(client.DateOfBirth, DateTime.UtcNow)
            }));
        });

        admin.MapGet("/{id:int}", async (int id, AsistymDbContext db, HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var client = await db.Users.AsNoTracking().Where(user => user.Id == id && user.Role == "Client")
                .Select(user => new { user.Id, user.FirstName, user.LastName, user.Email, user.PhoneNumber, user.City, user.DateOfBirth, user.ProfileImageUrl, IsActive = user.AccountState == AccountState.Activated, user.AccountState })
                .SingleOrDefaultAsync(context.RequestAborted);
            if (client is null) return Results.NotFound();

            var privateNotes = await db.PractitionerNotes.AsNoTracking().Where(note => note.ClientId == id)
                .OrderByDescending(note => note.CreatedAt).Take(100)
                .Select(note => new { note.Id, note.Content, note.CreatedAt }).ToListAsync(context.RequestAborted);
            var sharedNotes = await db.SharedClientNotes.AsNoTracking().Where(note => note.ClientId == id)
                .OrderByDescending(note => note.SharedAt).Take(100)
                .Select(note => new { note.Id, note.Content, note.SharedAt }).ToListAsync(context.RequestAborted);
            var tasks = await db.ClientTasks.AsNoTracking().Where(task => task.ClientId == id)
                .OrderByDescending(task => task.CreatedAt).Take(100)
                .Select(task => new { task.Id, task.Title, task.Description, task.Pillar, task.DueAt, task.CompletedAt, task.CreatedAt,
                    HasAttachedFile = db.StoredFileTasks.Any(link => link.ClientTaskId == task.Id && link.StoredFile.Status == StoredFileStatus.Ready) })
                .ToListAsync(context.RequestAborted);
            var latestReview = await db.WeeklyReviews.AsNoTracking().Where(review => review.ClientData.UserId == id)
                .OrderByDescending(review => review.SubmittedAt).Select(review => new { review.ReviewDate, review.Status }).FirstOrDefaultAsync(context.RequestAborted);
            var latestAssessment = await db.WellnessAssessments.AsNoTracking().Where(assessment => assessment.ClientData.UserId == id)
                .OrderByDescending(assessment => assessment.AssessmentDate).Select(assessment => new { assessment.AssessmentDate, assessment.PREOS }).FirstOrDefaultAsync(context.RequestAborted);
            var latestFile = await db.StoredFiles.AsNoTracking().Where(file => file.Status == StoredFileStatus.Ready && file.Access.Any(access => access.ClientId == id))
                .OrderByDescending(file => file.CreatedAt).Select(file => new { file.DisplayName, file.CreatedAt }).FirstOrDefaultAsync(context.RequestAborted);
            var latestCallRequest = await db.CallRequests.AsNoTracking().Where(request => request.ClientId == id)
                .OrderByDescending(request => request.CreatedAt).Select(request => new { request.Message, request.Status, request.CreatedAt }).FirstOrDefaultAsync(context.RequestAborted);
            var latestAppointment = await db.Set<TimedEvent>().AsNoTracking().Where(item => item.ClientId == id)
                .OrderByDescending(item => item.StartsAt).Select(item => new { item.Title, item.StartsAt }).FirstOrDefaultAsync(context.RequestAborted);
            return Results.Ok(new
            {
                client = new
                {
                    client.Id,
                    client.FirstName,
                    client.LastName,
                    client.Email,
                    client.PhoneNumber,
                    client.City,
                    client.ProfileImageUrl,
                    client.IsActive,
                    client.AccountState,
                    Age = CalculateAge(client.DateOfBirth, DateTime.UtcNow)
                },
                privateNotes,
                sharedNotes,
                tasks,
                latestReview,
                latestAssessment,
                latestFile,
                latestCallRequest,
                latestAppointment
            });
        });

        admin.MapPatch("/{id:int}/access", async (int id, Requests.ClientWorkEndpoints.ClientWorkEndpoints.AccessRequest request, HttpContext context, IAntiforgery csrf, AsistymDbContext db) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();

            var client = await db.Users.SingleOrDefaultAsync(user => user.Id == id && user.Role == "Client", context.RequestAborted);
            if (client is null) return Results.NotFound();
            if (request.Active)
            {
                var hasAcceptedInvitation = await db.ClientInvitations.AnyAsync(
                    invitation => invitation.ClientId == id && invitation.AcceptedAt != null,
                    context.RequestAborted);

                if ((!client.IsEmailVerified && !hasAcceptedInvitation) || string.IsNullOrWhiteSpace(client.PasswordHash) || client.MustChangePassword)
                    return Results.BadRequest(new { error = "This account has not completed provisioning." });
            }

            client.AccountState = request.Active ? AccountState.Activated : AccountState.Dormant;
            client.SessionVersion = Guid.NewGuid();
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.NoContent();
        });

        admin.MapPost("/{id:int}/private-notes", async (int id, Requests.ClientWorkEndpoints.ClientWorkEndpoints.NoteRequest request, HttpContext context, IAntiforgery csrf, AsistymDbContext db) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var content = request.Content?.Trim() ?? "";
            if (content.Length is < 1 or > 4000) return Results.BadRequest();
            if (!await IsClient(db, id, context.RequestAborted)) return Results.NotFound();
            db.PractitionerNotes.Add(new PractitionerNote { ClientId = id, Content = content, CreatedAt = DateTime.UtcNow });
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.StatusCode(StatusCodes.Status201Created);
        });

        admin.MapPost("/{id:int}/shared-notes", async (int id, Requests.ClientWorkEndpoints.ClientWorkEndpoints.NoteRequest request, HttpContext context, IAntiforgery csrf, AsistymDbContext db, ClientNotificationService notifications) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var content = request.Content?.Trim() ?? "";
            if (content.Length is < 1 or > 4000) return Results.BadRequest();
            if (!await IsClient(db, id, context.RequestAborted)) return Results.NotFound();
            var note = new SharedClientNote { ClientId = id, Content = content, SharedAt = DateTime.UtcNow };
            db.SharedClientNotes.Add(note);
            await db.SaveChangesAsync(context.RequestAborted);
            await notifications.QueueAsync(id, ClientNotificationType.NoteShared, "A new note is waiting for you", "Review the latest note shared by your practitioner.", "#client-notes-heading", $"note:{note.Id}", context.RequestAborted);
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.StatusCode(StatusCodes.Status201Created);
        });

        admin.MapPost("/{id:int}/tasks", async (int id, Requests.ClientWorkEndpoints.ClientWorkEndpoints.TaskRequest request, HttpContext context, IAntiforgery csrf, AsistymDbContext db, ClientNotificationService notifications) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var title = request.Title?.Trim() ?? "";
            var description = request.Description?.Trim() ?? "";
            if (title.Length is < 1 or > 160 || description.Length > 4000 ||
                request.Pillar is null || !Pillars.Contains(request.Pillar) ||
                (request.DueAt.HasValue && request.DueAt.Value.Kind != DateTimeKind.Utc)) return Results.BadRequest();
            if (!await IsClient(db, id, context.RequestAborted)) return Results.NotFound();

            StoredFile? attachedFile = null;
            if (request.FileId.HasValue)
            {
                attachedFile = await db.StoredFiles.Include(file => file.Access)
                    .SingleOrDefaultAsync(file => file.Id == request.FileId.Value && file.Status == StoredFileStatus.Ready, context.RequestAborted);
                if (attachedFile is null) return Results.BadRequest(new { error = "The selected file is not ready." });
            }

            var task = new ClientTask { ClientId = id, Title = title, Description = description,
                Pillar = request.Pillar, DueAt = request.DueAt, CreatedAt = DateTime.UtcNow };
            db.ClientTasks.Add(task);
            if (attachedFile is not null)
            {
                if (attachedFile.Access.All(access => access.ClientId != id))
                    attachedFile.Access.Add(new StoredFileAccess { ClientId = id, CanDownload = false });
                task.FileLinks.Add(new StoredFileTask { StoredFile = attachedFile });
            }
            await db.SaveChangesAsync(context.RequestAborted);
            await notifications.QueueAsync(id, ClientNotificationType.TaskAssigned, "A new task has been assigned", task.Title, "#client-tasks-heading", $"task:{task.Id}", context.RequestAborted);
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.StatusCode(StatusCodes.Status201Created);
        });

        var clientArea = app.MapGroup("/api/client/work").RequireAuthorization("Client");
        clientArea.MapGet("/", async (HttpContext context, AsistymDbContext db, ProfileService profileService, AssessmentService assessmentService, ClientNotificationService notifications) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) || id <= 0)
                return Results.Unauthorized();

            await profileService.EnsureProfileSetupTaskAsync(id, context.RequestAborted);

            var client = await db.Users.AsNoTracking().Where(user => user.Id == id)
                .Select(user => new { user.FirstName, user.ProfileImageUrl })
                .SingleOrDefaultAsync(context.RequestAborted);
            var nextReviewDate = await db.WeeklyReviews.AsNoTracking().Where(review => review.ClientData.UserId == id)
                .OrderByDescending(review => review.SubmittedAt).Select(review => (DateOnly?)review.NextReviewDate).FirstOrDefaultAsync(context.RequestAborted);
            var notes = await db.SharedClientNotes.AsNoTracking().Where(note => note.ClientId == id)
                .OrderByDescending(note => note.SharedAt).Take(100)
                .Select(note => new { note.Id, note.Content, note.SharedAt }).ToListAsync(context.RequestAborted);
            var tasks = await db.ClientTasks.AsNoTracking().Where(task => task.ClientId == id)
                .OrderByDescending(task => task.CreatedAt).Take(100)
                .Select(task => new { task.Id, task.Title, task.Description, task.Pillar, task.DueAt, task.CompletedAt, task.CreatedAt,
                    HasAttachedFile = db.StoredFileTasks.Any(link => link.ClientTaskId == task.Id && link.StoredFile.Status == StoredFileStatus.Ready),
                    IsProfileSetupTask = task.Title == ProfileService.ProfileSetupTaskTitle })
                .ToListAsync(context.RequestAborted);
            var assessments = await assessmentService.ListClientAsync(id, context.RequestAborted);
            var clientNotifications = await notifications.ListAsync(id, context.RequestAborted);
            return Results.Ok(new { firstName = client?.FirstName, profileImageUrl = client?.ProfileImageUrl, nextReviewDate, notes, tasks, assessments, notifications = clientNotifications });
        });
    }

    private static Task<bool> IsClient(AsistymDbContext db, int id, CancellationToken cancellationToken) =>
        db.Users.AnyAsync(user => user.Id == id && user.Role == "Client", cancellationToken);

    private static int? CalculateAge(DateTime? dateOfBirth, DateTime utcNow)
    {
        if (dateOfBirth is null) return null;
        var birthDate = dateOfBirth.Value.Date;
        var age = utcNow.Year - birthDate.Year;
        if (birthDate > utcNow.Date.AddYears(-age)) age--;
        return age >= 0 ? age : null;
    }

    private static async Task<bool> ValidCsrf(HttpContext context, IAntiforgery csrf)
    {
        try
        {
            await csrf.ValidateRequestAsync(context);
            return true;
        }
        catch (AntiforgeryValidationException)
        {
            return false;
        }
    }
}
