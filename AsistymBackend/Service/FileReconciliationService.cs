using AsistymBackend.Data;
using AsistymBackend.Models;
using AsistymBackend.Service.Interface;
using Microsoft.EntityFrameworkCore;

namespace AsistymBackend.Service;

public sealed record FileReconciliationIssue(string ObjectKey, string Issue, long? DatabaseBytes, long? StorageBytes, StoredFileStatus? Status);

public class FileReconciliationService(AsistymDbContext db, IFileStore store)
{
    // This is an observation, not an atomic snapshot: uploads or deletions can
    // occur while pages are read. Never delete data based on this report alone.
    public async Task<IReadOnlyList<FileReconciliationIssue>> InspectAsync(CancellationToken cancellationToken)
    {
        var files = await db.StoredFiles.AsNoTracking()
            .Select(file => new { file.ObjectKey, file.SizeBytes, file.Status })
            .ToDictionaryAsync(file => file.ObjectKey, cancellationToken);

        var seen = new HashSet<string>(StringComparer.Ordinal);
        var continuationTokens = new HashSet<string>(StringComparer.Ordinal);
        var issues = new List<FileReconciliationIssue>();
        string? continuationToken = null;

        do
        {
            var page = await store.ListAsync(continuationToken, cancellationToken);

            foreach (var item in page.S3Objects)
            {
                seen.Add(item.Key);

                if (!files.TryGetValue(item.Key, out var file))
                {
                    issues.Add(new FileReconciliationIssue(item.Key, "Untracked", null, item.Size, null));
                }
                else if (item.Size != file.SizeBytes)
                {
                    issues.Add(new FileReconciliationIssue(item.Key, "Size mismatch", file.SizeBytes, item.Size, file.Status));
                }
            }

            continuationToken = page.IsTruncated ? page.NextContinuationToken : null;
            if (page.IsTruncated && (string.IsNullOrEmpty(continuationToken) || !continuationTokens.Add(continuationToken)))
                throw new InvalidOperationException("R2 returned an invalid continuation token for an incomplete listing.");
        } while (continuationToken is not null);

        foreach (var file in files.Values)
        {
            if (!seen.Contains(file.ObjectKey))
                issues.Add(new FileReconciliationIssue(file.ObjectKey, "Missing", file.SizeBytes, null, file.Status));
        }

        return issues;
    }
}
