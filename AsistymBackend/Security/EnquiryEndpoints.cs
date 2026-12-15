using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using AsistymBackend.Data;
using AsistymBackend.Models;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Security;

public static partial class EnquiryEndpoints
{

    private static readonly string[] Statuses =
        ["New", "Under review", "Consultation requested", "Accepted", "Declined", "Converted to client", "Closed"];

    public static void MapEnquiryEndpoints(this WebApplication app)
    {
        app.MapPost("/api/enquiries", async (Requests.EnquiryEndpoints.EnquiryEndpoints.SubmitRequest request, HttpContext context, IAntiforgery csrf, AsistymDbContext db) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();

            var name = request.Name?.Trim() ?? "";
            var email = request.Email?.Trim() ?? "";
            var phoneNumber = request.PhoneNumber?.Trim();
            var service = request.Service;
            var message = request.Message?.Trim() ?? "";
            var validPhoneNumber = string.IsNullOrWhiteSpace(phoneNumber) || Regex.IsMatch(phoneNumber, @"^[0-9+()\s-]{7,32}$");

            if (!Enum.IsDefined(service) || name.Length is < 1 or > 120 || email.Length is < 1 or > 254 ||
                !new EmailAddressAttribute().IsValid(email) || !validPhoneNumber || phoneNumber?.Length > 32 ||
                message.Length is < 1 or > 2000 || !request.Consent ||
                !string.IsNullOrEmpty(request.Website))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["form"] = ["Please check the form and try again."] });
            }

            db.Enquiries.Add(new Enquiry
            {
                Name = name,
                Email = email,
                PhoneNumber = string.IsNullOrWhiteSpace(phoneNumber) ? null : phoneNumber,
                Service = service,
                Message = message,
                CreatedAt = DateTime.UtcNow,
            });

            await db.SaveChangesAsync(context.RequestAborted);
            return Results.StatusCode(StatusCodes.Status201Created);
        }).AllowAnonymous().RequireRateLimiting("enquiries");

        var admin = app.MapGroup("/api/admin/enquiries").RequireAuthorization("Admin");

        admin.MapGet("/", async (HttpContext context, AsistymDbContext db) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var items = await db.Enquiries.AsNoTracking().OrderByDescending(e => e.CreatedAt)
                .Take(100).Select(e => new { e.Id, e.Name, e.Email, e.PhoneNumber, e.Service, e.Message, e.Status, e.CreatedAt })
                .ToListAsync(context.RequestAborted);
            return Results.Ok(items);
        });

        admin.MapPatch("/{id:long}", async (long id, Requests.EnquiryEndpoints.EnquiryEndpoints.StatusRequest request, HttpContext context, IAntiforgery csrf, AsistymDbContext db) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            if (request.Status == null || !Statuses.Contains(request.Status)) return Results.BadRequest();
            var enquiry = await db.Enquiries.FindAsync([id], context.RequestAborted);
            if (enquiry == null) return Results.NotFound();
            enquiry.Status = request.Status;
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.NoContent();
        });

        admin.MapGet("/{id:long}/messages", async (long id, HttpContext context, AsistymDbContext db) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var enquiry = await db.Enquiries.AsNoTracking()
                .Where(item => item.Id == id)
                .Select(item => new { item.Id, item.Name, item.Email, item.Message, item.CreatedAt })
                .SingleOrDefaultAsync(context.RequestAborted);
            if (enquiry is null) return Results.NotFound();

            var replies = await db.EnquiryReplies.AsNoTracking()
                .Where(reply => reply.EnquiryId == id)
                .OrderBy(reply => reply.CreatedAt)
                .Select(reply => new { reply.Id, reply.Content, reply.CreatedAt })
                .ToListAsync(context.RequestAborted);
            return Results.Ok(new { enquiry, replies });
        });

        admin.MapPost("/{id:long}/replies", async (long id, Requests.EnquiryEndpoints.EnquiryEndpoints.ReplyRequest request,
            HttpContext context, IAntiforgery csrf, AsistymDbContext db) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var content = request.Content?.Trim() ?? string.Empty;
            if (content.Length is < 1 or > 4000) return Results.BadRequest();
            if (!await db.Enquiries.AnyAsync(item => item.Id == id, context.RequestAborted)) return Results.NotFound();

            var reply = new EnquiryReply { EnquiryId = id, Content = content, CreatedAt = DateTime.UtcNow };
            db.EnquiryReplies.Add(reply);
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.Created($"/api/admin/enquiries/{id}/messages", new { reply.Id, reply.Content, reply.CreatedAt });
        });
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
