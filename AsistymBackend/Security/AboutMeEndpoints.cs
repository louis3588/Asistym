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
            context.Response.Headers.CacheControl = "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
            return Results.Ok(await service.ListPublicAsync(cancellationToken));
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

        admin.MapPost("/", async (AboutMeInput input, AboutMeService service, HttpContext context, IAntiforgery csrf, ILogger<AboutMeService> logger, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf) || !AboutMeService.IsValid(input)) return Results.BadRequest();
            try
            {
                var record = await service.CreateAsync(input, cancellationToken);
                return Results.Created($"/api/admin/about/{record.Id}", record);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogWarning(exception, "The About page passage could not be saved.");
                return Results.Json(new { error = "busy" }, statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        });

        admin.MapPut("/{id:int}", async (int id, AboutMeInput input, AboutMeService service, HttpContext context, IAntiforgery csrf, ILogger<AboutMeService> logger, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf) || !AboutMeService.IsValid(input)) return Results.BadRequest();
            try
            {
                var record = await service.UpdateAsync(id, input, cancellationToken);
                return record is null ? Results.NotFound() : Results.Ok(record);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogWarning(exception, "The About page passage could not be updated.");
                return Results.Json(new { error = "busy" }, statusCode: StatusCodes.Status503ServiceUnavailable);
            }
        });

        admin.MapPut("/reorder", async (AboutMeReorderInput input, AboutMeService service, HttpContext context, IAntiforgery csrf, CancellationToken cancellationToken) =>
        {
            if (!await ValidCsrf(context, csrf)) return Results.BadRequest();
            var records = await service.ReorderAsync(input, cancellationToken);
            return records is null ? Results.BadRequest(new { error = "The passage order did not include every saved passage." }) : Results.Ok(records);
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
