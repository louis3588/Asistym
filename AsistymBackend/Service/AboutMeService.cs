using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.DTOs;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public sealed class AboutMeService(AsistymDbContext db, TimeProvider clock)
{
    public const int MaximumRecords = 4;

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public async Task<List<AboutMeResponse>> ListAsync(CancellationToken cancellationToken)
    {
        return await db.AboutAdminRecords
            .AsNoTracking()
            .OrderByDescending(record => record.IsPinned)
            .ThenByDescending(record => record.Created)
            .ThenByDescending(record => record.Id)
            .Select(record => new AboutMeResponse(record.Id, record.Title, record.Description, record.ImageUrl, record.IsPinned, record.Created))
            .ToListAsync(cancellationToken);
    }

    public async Task<AboutMeResponse?> GetPinnedRecordAsync(CancellationToken cancellationToken)
    {
        return await db.AboutAdminRecords
            .AsNoTracking()
            .Where(record => record.IsPinned)
            .Select(record => new AboutMeResponse(record.Id, record.Title, record.Description, record.ImageUrl, record.IsPinned, record.Created))
            .SingleOrDefaultAsync(cancellationToken);
    }

    public async Task<AboutMeResponse?> GetPinnedRecord(string id, CancellationToken cancellationToken)
    {
        if (!int.TryParse(id, out var recordId) || recordId <= 0) return null;
        var record = await GetAsync(recordId, cancellationToken);
        return record?.IsPinned == true ? record : null;
    }

    public async Task<AboutMeResponse?> GetAsync(int id, CancellationToken cancellationToken)
    {
        return await db.AboutAdminRecords
            .AsNoTracking()
            .Where(record => record.Id == id)
            .Select(record => new AboutMeResponse(record.Id, record.Title, record.Description, record.ImageUrl, record.IsPinned, record.Created))
            .SingleOrDefaultAsync(cancellationToken);
    }

    public async Task<AboutMeResponse?> SaveRecord(string content, string? title, bool isPinned, string? imageUrl, CancellationToken cancellationToken)
    {
        return await CreateAsync(new AboutMeInput(title, content, imageUrl, isPinned), cancellationToken);
    }

    public async Task<AboutMeResponse> CreateAsync(AboutMeInput input, CancellationToken cancellationToken)
    {
        var values = Validate(input);
        var recordCount = await db.AboutAdminRecords.CountAsync(cancellationToken);
        if (recordCount >= MaximumRecords)
        {
            throw new InvalidOperationException("You can save up to four About page drafts. Delete a draft before adding another.");
        }

        if (values.IsPinned)
        {
            await UnpinAllAsync(cancellationToken);
        }

        var record = new AboutAdminRecord
        {
            Title = values.Title,
            Description = values.Description,
            ImageUrl = values.ImageUrl,
            IsPinned = values.IsPinned,
            Created = Now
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

        if (values.IsPinned)
        {
            await UnpinAllAsync(cancellationToken, id);
        }

        record.Title = values.Title;
        record.Description = values.Description;
        record.ImageUrl = values.ImageUrl;
        record.IsPinned = values.IsPinned;
        await db.SaveChangesAsync(cancellationToken);
        return ToResponse(record);
    }

    public async Task<bool> DeleteAsync(int id, CancellationToken cancellationToken)
    {
        var record = await db.AboutAdminRecords.FindAsync([id], cancellationToken);
        if (record is null) return false;

        db.AboutAdminRecords.Remove(record);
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

    private async Task UnpinAllAsync(CancellationToken cancellationToken, int? exceptId = null)
    {
        var pinnedRecords = await db.AboutAdminRecords
            .Where(record => record.IsPinned && (!exceptId.HasValue || record.Id != exceptId.Value))
            .ToListAsync(cancellationToken);
        foreach (var record in pinnedRecords) record.IsPinned = false;
    }

    private static (string? Title, string Description, string? ImageUrl, bool IsPinned) Validate(AboutMeInput input)
    {
        var title = input.Title?.Trim();
        var description = input.Description?.Trim();
        var imageUrl = input.ImageUrl?.Trim();

        if (title?.Length > 280)
            throw new ArgumentException("The About page title must be 280 characters or fewer.");
        if (string.IsNullOrWhiteSpace(description) || description.Length > 4000)
            throw new ArgumentException("The About page description must be between 1 and 4000 characters.");
        if (imageUrl?.Length > 254 || imageUrl?.Any(char.IsControl) == true)
            throw new ArgumentException("The About page image URL is invalid.");

        return (string.IsNullOrWhiteSpace(title) ? null : title, description, string.IsNullOrWhiteSpace(imageUrl) ? null : imageUrl, input.IsPinned);
    }

    private static AboutMeResponse ToResponse(AboutAdminRecord record) =>
        new(record.Id, record.Title, record.Description, record.ImageUrl, record.IsPinned, record.Created);
}
