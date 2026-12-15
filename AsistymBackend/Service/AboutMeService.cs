using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.DTOs;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public sealed class AboutMeService(AsistymDbContext db, TimeProvider clock)
{
    public const int MaximumSubheaderLength = 280;
    public const int MaximumDescriptionLength = 3500;

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public async Task<List<AboutMeResponse>> ListAsync(CancellationToken cancellationToken)
    {
        return await db.AboutAdminRecords
            .AsNoTracking()
            .OrderBy(record => record.Position)
            .ThenBy(record => record.Id)
            .Select(ToResponseExpression())
            .ToListAsync(cancellationToken);
    }

    public async Task<List<AboutMeResponse>> ListPublicAsync(CancellationToken cancellationToken)
    {
        return await db.AboutAdminRecords
            .AsNoTracking()
            .Where(record => record.IsPublic)
            .OrderBy(record => record.Position)
            .ThenBy(record => record.Id)
            .Select(ToResponseExpression())
            .ToListAsync(cancellationToken);
    }

    public async Task<AboutMeResponse?> GetAsync(int id, CancellationToken cancellationToken)
    {
        return await db.AboutAdminRecords
            .AsNoTracking()
            .Where(record => record.Id == id)
            .Select(ToResponseExpression())
            .SingleOrDefaultAsync(cancellationToken);
    }

    public async Task<AboutMeResponse> CreateAsync(AboutMeInput input, CancellationToken cancellationToken)
    {
        var values = Validate(input);
        var lastPosition = await db.AboutAdminRecords
            .Select(record => (int?)record.Position)
            .MaxAsync(cancellationToken) ?? -1;
        var position = Math.Clamp(values.Position, 0, lastPosition + 1);
        if (values.Position <= 0 && lastPosition >= 0) position = lastPosition + 1;

        var now = Now;
        var record = new AboutAdminRecord
        {
            Subheader = values.Subheader,
            Description = values.Description,
            Position = position,
            CreatedAt = now,
            UpdatedAt = now,
            IsPublic = values.IsPublic
        };

        db.AboutAdminRecords.Add(record);
        await db.SaveChangesAsync(cancellationToken);
        return ToResponse(record);
    }

    public async Task<AboutMeResponse?> UpdateAsync(int id, AboutMeInput input, CancellationToken cancellationToken)
    {
        var values = Validate(input);
        var record = await db.AboutAdminRecords.SingleOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (record is null) return null;

        record.Subheader = values.Subheader;
        record.Description = values.Description;
        record.Position = Math.Max(0, values.Position);
        record.IsPublic = values.IsPublic;
        record.UpdatedAt = Now;
        await db.SaveChangesAsync(cancellationToken);
        return ToResponse(record);
    }

    public async Task<List<AboutMeResponse>?> ReorderAsync(AboutMeReorderInput input, CancellationToken cancellationToken)
    {
        var ids = input.Ids?.Distinct().ToList() ?? [];
        var records = await db.AboutAdminRecords.ToListAsync(cancellationToken);
        if (ids.Count != records.Count || ids.Any(id => records.All(record => record.Id != id))) return null;

        var byId = records.ToDictionary(record => record.Id);
        var now = Now;
        for (var index = 0; index < ids.Count; index++)
        {
            byId[ids[index]].Position = index;
            byId[ids[index]].UpdatedAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
        return await ListAsync(cancellationToken);
    }

    public async Task<bool> DeleteAsync(int id, CancellationToken cancellationToken)
    {
        var record = await db.AboutAdminRecords.FindAsync([id], cancellationToken);
        if (record is null) return false;

        db.AboutAdminRecords.Remove(record);
        var remaining = await db.AboutAdminRecords
            .Where(item => item.Id != id)
            .OrderBy(item => item.Position)
            .ThenBy(item => item.Id)
            .ToListAsync(cancellationToken);
        for (var index = 0; index < remaining.Count; index++)
        {
            remaining[index].Position = index;
            remaining[index].UpdatedAt = Now;
        }

        await db.SaveChangesAsync(cancellationToken);
        return true;
    }

    public static bool IsValid(AboutMeInput input)
    {
        try
        {
            Validate(input);
            return true;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    private static (string Subheader, string? Description, int Position, bool IsPublic) Validate(AboutMeInput input)
    {
        var subheader = input.Subheader?.Trim();
        var description = string.IsNullOrWhiteSpace(input.Description) ? null : input.Description.Trim();

        if (string.IsNullOrWhiteSpace(subheader) || subheader.Length > MaximumSubheaderLength)
            throw new ArgumentException($"The About page subheading must be between 1 and {MaximumSubheaderLength} characters.");
        if (description?.Length > MaximumDescriptionLength)
            throw new ArgumentException($"The About page description must be {MaximumDescriptionLength} characters or fewer.");
        if (input.Position < 0)
            throw new ArgumentException("The About page position cannot be negative.");

        return (subheader, description, input.Position, input.IsPublic);
    }

    private static AboutMeResponse ToResponse(AboutAdminRecord record) =>
        new(record.Id, record.Subheader, record.Description, record.Position, record.CreatedAt, record.UpdatedAt, record.IsPublic);

    private static System.Linq.Expressions.Expression<Func<AboutAdminRecord, AboutMeResponse>> ToResponseExpression() =>
        record => new AboutMeResponse(record.Id, record.Subheader, record.Description, record.Position, record.CreatedAt, record.UpdatedAt, record.IsPublic);
}
