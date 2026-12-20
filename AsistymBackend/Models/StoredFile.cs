namespace AsistymBackend.Models;

public class StoredFile
{
    public int Id { get; set; }

    public string ObjectKey { get; set; } = "";

    public string DisplayName { get; set; } = "";

    public string? OriginalFileName { get; set; }

    public string? ContentSha256 { get; set; }

    public string ContentType { get; set; } = "";

    public long SizeBytes { get; set; }

    public DateTime CreatedAt { get; set; }

    public StoredFileStatus Status { get; set; } = StoredFileStatus.Pending;

    public Guid? UploadLeaseId { get; set; }

    public DateTime? UploadLeaseExpiresAt { get; set; }

    public bool UploadWriteConfirmed { get; set; }

    public ICollection<StoredFileAccess> Access { get; set; } = new List<StoredFileAccess>();

    public ICollection<StoredFileTask> TaskLinks { get; set; } = new List<StoredFileTask>();
}
