using System.Security.Claims;
using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service;
using AsistymBackend.Service.Interface;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Security;

public static class FileEndpoints
{
    private const long MaximumFileBytes = 90_000_000;

    public static void MapFileEndpoints(this WebApplication app)
    {
        var admin = app.MapGroup("/api/admin/files").RequireAuthorization("Admin");

        admin.MapGet("/recovery-schedule", (IConfiguration configuration, HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(new { enabled = configuration.GetValue<bool>("R2:RecoveryScheduled") });
        });

        admin.MapGet("/", async (AsistymDbContext db, HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var files = await db.StoredFiles.AsNoTracking().OrderByDescending(file => file.CreatedAt)
                .Select(file => new { file.Id, file.DisplayName, file.SizeBytes, file.ContentType, file.CreatedAt, file.Status,
                    Access = file.Access.Select(access => new
                    {
                        access.ClientId,
                        ClientName = (access.Client.FirstName + " " + (access.Client.LastName ?? "")).Trim(),
                        access.CanDownload
                    }),
                    Tasks = file.TaskLinks.Where(link => link.ClientTask.ClientId != 0)
                        .Select(link => new { link.ClientTaskId, link.ClientTask.Title }) })
                .ToListAsync(context.RequestAborted);
            return Results.Ok(files);
        });

        admin.MapPost("/", async (FileTransferService transfers, HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();
            if (!context.Request.HasFormContentType) return Results.BadRequest();

            var form = await context.Request.ReadFormAsync(context.RequestAborted);
            if (form.Files.Count != 1) return Results.BadRequest();

            var upload = form.Files[0];
            var displayName = form["displayName"].ToString().Trim();

            if (displayName.Length is < 1 or > 255 || displayName.Any(char.IsControl) ||
                upload.Length <= 0 || upload.Length > MaximumFileBytes)
            {
                return Results.BadRequest();
            }

            await using var contents = upload.OpenReadStream();
            var file = await transfers.UploadAsync(displayName, "application/octet-stream", contents,
                upload.Length, context.RequestAborted, upload.FileName);

            return file is null
                ? Results.Conflict(new { error = "The file storage limit has been reached." })
                : Results.Created($"/api/admin/files/{file.Id}", new { file.Id, file.DisplayName, file.SizeBytes });
        }).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(MaximumFileBytes + 65_536));

        admin.MapDelete("/{fileId:int}", async (int fileId, FileTransferService transfers,
            HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();
            return await transfers.DeleteAsync(fileId, context.RequestAborted)
                ? Results.NoContent() : Results.NotFound();
        });

        admin.MapPatch("/{fileId:int}", async (int fileId, FileRenameRequest request,
            AsistymDbContext db, HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();

            var displayName = request.DisplayName?.Trim() ?? "";
            if (displayName.Length is < 1 or > 255 || displayName.Any(char.IsControl))
                return Results.BadRequest();

            var file = await db.StoredFiles.SingleOrDefaultAsync(entry => entry.Id == fileId, context.RequestAborted);
            if (file is null) return Results.NotFound();

            file.DisplayName = displayName;
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.NoContent();
        });

        admin.MapPost("/{fileId:int}/retry-deletion", async (int fileId, FileRecoveryService recovery,
            HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();
            return await recovery.RetryDeletionAsync(fileId, context.RequestAborted)
                ? Results.NoContent() : Results.NotFound();
        });

        admin.MapGet("/reconciliation", async (FileReconciliationService reconciliation, HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(await reconciliation.InspectAsync(context.RequestAborted));
        });

        admin.MapPut("/{fileId:int}/clients/{clientId:int}", async (int fileId, int clientId,
            FilePermissionRequest request, FileAccessService accessService, HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();
            return await accessService.SetClientAccessAsync(fileId, clientId, request.CanDownload, context.RequestAborted)
                ? Results.NoContent() : Results.NotFound();
        });

        admin.MapDelete("/{fileId:int}/clients/{clientId:int}", async (int fileId, int clientId,
            FileAccessService accessService, HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();
            await accessService.RevokeClientAccessAsync(fileId, clientId, context.RequestAborted);
            return Results.NoContent();
        });

        admin.MapPut("/{fileId:int}/tasks/{taskId:long}", async (int fileId, long taskId,
            AsistymDbContext db, HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();

            var file = await db.StoredFiles.Include(entry => entry.Access)
                .SingleOrDefaultAsync(entry => entry.Id == fileId && entry.Status == StoredFileStatus.Ready, context.RequestAborted);
            var task = await db.ClientTasks.AsNoTracking().SingleOrDefaultAsync(entry => entry.Id == taskId, context.RequestAborted);
            if (file is null || task is null) return Results.NotFound();

            var linkExists = await db.StoredFileTasks.AnyAsync(link => link.StoredFileId == fileId && link.ClientTaskId == taskId, context.RequestAborted);
            if (!linkExists)
            {
                db.StoredFileTasks.Add(new StoredFileTask { StoredFileId = fileId, ClientTaskId = taskId });
                if (file.Access.All(access => access.ClientId != task.ClientId))
                    file.Access.Add(new StoredFileAccess { ClientId = task.ClientId, CanDownload = false });
                await db.SaveChangesAsync(context.RequestAborted);
            }

            return Results.NoContent();
        });

        admin.MapDelete("/{fileId:int}/tasks/{taskId:long}", async (int fileId, long taskId,
            AsistymDbContext db, HttpContext context, IAntiforgery antiforgery) =>
        {
            if (!await ValidCsrfAsync(context, antiforgery)) return Results.BadRequest();

            var link = await db.StoredFileTasks.SingleOrDefaultAsync(item => item.StoredFileId == fileId && item.ClientTaskId == taskId, context.RequestAborted);
            if (link is null) return Results.NotFound();

            db.StoredFileTasks.Remove(link);
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.NoContent();
        });

        var client = app.MapGroup("/api/client/files").RequireAuthorization("Client");

        client.MapGet("/", async (FileAccessService accessService, HttpContext context) =>
        {
            if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var clientId) || clientId <= 0)
                return Results.Unauthorized();

            context.Response.Headers.CacheControl = "no-store";
            var files = await accessService.ListForClientAsync(clientId, context.RequestAborted);
            return Results.Ok(files.Select(access => new
            {
                access.StoredFile.Id, access.StoredFile.DisplayName, access.StoredFile.OriginalFileName, access.StoredFile.SizeBytes,
                access.StoredFile.ContentType, access.StoredFile.CreatedAt, access.CanDownload,
                TaskTitles = access.StoredFile.TaskLinks.Select(link => link.ClientTask.Title)
            }));
        });

        client.MapGet("/{fileId:int}/download", (int fileId, FileAccessService accessService,
            IFileReader store, ILegacyWordPreview converter, HttpContext context) =>
            StreamClientFileAsync(fileId, true, accessService, store, converter, context));

        client.MapGet("/{fileId:int}/preview", (int fileId, FileAccessService accessService,
            IFileReader store, ILegacyWordPreview converter, HttpContext context) =>
            StreamClientFileAsync(fileId, false, accessService, store, converter, context));
    }

    private static async Task StreamClientFileAsync(int fileId, bool download, FileAccessService accessService,
        IFileReader store, ILegacyWordPreview converter, HttpContext context)
    {
        if (!int.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var clientId) || clientId <= 0)
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        var file = await accessService.FindForClientAsync(fileId, clientId, download, context.RequestAborted);

        if (file is null)
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }

        using var remote = await store.OpenAsync(file.ObjectKey, context.RequestAborted);

        if (remote.ContentLength != file.SizeBytes)
        {
            context.Response.StatusCode = StatusCodes.Status502BadGateway;
            return;
        }

        // Keep enough of the header to identify container formats such as WebP
        // and AVIF before streaming the remainder to the client.
        var prefix = new byte[16];
        var bytesRead = 0;

        while (bytesRead < prefix.Length)
        {
            var count = await remote.ResponseStream.ReadAsync(prefix.AsMemory(bytesRead), context.RequestAborted);
            if (count == 0) break;
            bytesRead += count;
        }

        var previewType = FilePreviewPolicy.GetContentType(prefix.AsSpan(0, bytesRead));

        var extension = Path.GetExtension(file.OriginalFileName);
        var legacyWord = string.Equals(extension, ".doc", StringComparison.OrdinalIgnoreCase);
        if (!download && previewType is null &&
            (legacyWord || string.Equals(extension, ".docx", StringComparison.OrdinalIgnoreCase)))
        {
            // Keep the conversion bounded: the container also needs memory for
            // the application and database connections.
            if (file.SizeBytes > 10_000_000)
            {
                context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
                return;
            }

            await using var document = new MemoryStream();
            await document.WriteAsync(prefix.AsMemory(0, bytesRead), context.RequestAborted);
            var buffer = new byte[8192];
            int count;
            while ((count = await remote.ResponseStream.ReadAsync(buffer, context.RequestAborted)) > 0)
            {
                if (document.Length + count > file.SizeBytes)
                {
                    context.Response.StatusCode = StatusCodes.Status502BadGateway;
                    return;
                }
                await document.WriteAsync(buffer.AsMemory(0, count), context.RequestAborted);
            }
            if (document.Length != file.SizeBytes)
            {
                context.Response.StatusCode = StatusCodes.Status502BadGateway;
                return;
            }
            document.Position = 0;

            try
            {
                var html = legacyWord
                    ? BuildLegacyWordHtml(await converter.ExtractAsync(document, context.RequestAborted), file.DisplayName)
                    : DocxPreviewExtractor.ExtractHtml(document);
                var bytes = System.Text.Encoding.UTF8.GetBytes(html);
                context.Response.Headers.CacheControl = "no-store";
                context.Response.Headers.XContentTypeOptions = "nosniff";
                context.Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'";
                context.Response.Headers.ContentDisposition = "inline";
                context.Response.ContentType = "text/html; charset=utf-8";
                context.Response.ContentLength = bytes.Length;
                await context.Response.Body.WriteAsync(bytes, context.RequestAborted);
            }
            catch (Exception exception) when (exception is InvalidDataException or System.Xml.XmlException)
            {
                context.Response.StatusCode = StatusCodes.Status415UnsupportedMediaType;
            }
            catch (HttpRequestException)
            {
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            }
            catch (OperationCanceledException) when (!context.RequestAborted.IsCancellationRequested)
            {
                context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            }

            return;
        }

        if (!download && previewType is null)
        {
            context.Response.StatusCode = StatusCodes.Status415UnsupportedMediaType;
            return;
        }

        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        context.Response.Headers.ContentSecurityPolicy = previewType == "text/html"
            ? "sandbox; default-src 'none'; style-src 'unsafe-inline'"
            : "frame-ancestors 'self'";
        context.Response.Headers["X-Frame-Options"] = "SAMEORIGIN";
        context.Response.ContentType = download ? "application/octet-stream" : previewType;
        context.Response.ContentLength = file.SizeBytes;

        if (download)
        {
            var disposition = new Microsoft.Net.Http.Headers.ContentDispositionHeaderValue("attachment")
            {
                FileNameStar = file.OriginalFileName ?? file.DisplayName
            };
            context.Response.Headers.ContentDisposition = disposition.ToString();
        }
        else
        {
            context.Response.Headers.ContentDisposition = "inline";
        }

        await context.Response.Body.WriteAsync(prefix.AsMemory(0, bytesRead), context.RequestAborted);
        await remote.ResponseStream.CopyToAsync(context.Response.Body, context.RequestAborted);
    }

    private static string BuildLegacyWordHtml(string text, string title)
    {
        var encodedTitle = System.Net.WebUtility.HtmlEncode(title);
        var paragraphs = string.Join("", text.Split('\n').Select(line =>
            $"<p>{System.Net.WebUtility.HtmlEncode(line.TrimEnd('\r'))}</p>"));
        return $"<!doctype html><html><head><meta charset=\"utf-8\"><style>body{{margin:0;background:#dfeade;color:#24382a;font:16px/1.65 Georgia,serif}}.page{{box-sizing:border-box;width:min(100%,780px);min-height:100vh;margin:0 auto;padding:clamp(2rem,7vw,5rem);background:#fff;box-shadow:0 8px 28px rgba(28,65,34,.16)}}h1{{margin:0 0 2rem;font-size:1.7rem}}p{{margin:0 0 1rem;white-space:pre-wrap}}</style></head><body><main class=\"page\"><h1>{encodedTitle}</h1>{paragraphs}</main></body></html>";
    }

    private static async Task<bool> ValidCsrfAsync(HttpContext context, IAntiforgery antiforgery)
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

    public sealed record FilePermissionRequest(bool CanDownload);

    public sealed record FileRenameRequest(string? DisplayName);
}
