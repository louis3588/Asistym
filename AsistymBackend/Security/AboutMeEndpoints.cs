using AsistymBackend.Service;
using AsistymBackend.Service.DTOs;
using Microsoft.AspNetCore.Antiforgery;

namespace AsistymBackend.Security;

public static class AboutMeEndpoints
{
    public static void MapAboutMeEndpoints(this WebApplication app)
    {
        app.MapGet("/api/about", async (AboutMeService service, HttpContext context, CancellationToken cancellationToken) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            var record = await service.GetPinnedRecordAsync(cancellationToken);
            return record is null ? Results.NotFound() : Results.Ok(record);
        }).AllowAnonymous();

        var admin = app.MapGroup("/api/admin/about").RequireAuthorization("Admin");

        admin.MapGet("/", async (AboutMeService service, HttpContext context, CancellationToken cancellationToken) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Ok(await service.ListAsync(cancellationToken));
        });

        admin.MapGet("/{id:int}", async (int id, AboutMeService service, CancellationToken cancellationToken) =>
        {
            var record = await service.GetAsync(id, cancellationToken);
            return record is null ? Results.NotFound() : Results.Ok(record);
        });

        admin.MapPost("/", async (AboutMeInput input, AboutMeService service, HttpContext context, IAntiforgery csrf, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf) || !AboutMeService.IsValid(input)) return Results.BadRequest();
            try
            {
                var record = await service.CreateAsync(input, cancellationToken);
                return Results.Created($"/api/admin/about/{record.Id}", record);
            }
            catch (InvalidOperationException exception)
            {
                return Results.Conflict(new { error = exception.Message });
            }
        });

        admin.MapPut("/{id:int}", async (int id, AboutMeInput input, AboutMeService service, HttpContext context, IAntiforgery csrf, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf) || !AboutMeService.IsValid(input)) return Results.BadRequest();
            var record = await service.UpdateAsync(id, input, cancellationToken);
            return record is null ? Results.NotFound() : Results.Ok(record);
        });

        admin.MapDelete("/{id:int}", async (int id, AboutMeService service, HttpContext context, IAntiforgery csrf, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            return await service.DeleteAsync(id, cancellationToken) ? Results.NoContent() : Results.NotFound();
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
