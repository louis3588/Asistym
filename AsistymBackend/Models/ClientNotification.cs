namespace AsistymBackend.Models;

public enum ClientNotificationType
{
    TaskAssigned,
    AssessmentUpdated,
    CallRequestStatus,
    NoteShared
}

public class ClientNotification
{
    public int Id { get; set; }
    public int ClientId { get; set; }
    public User Client { get; set; } = null!;
    public ClientNotificationType Type { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Detail { get; set; } = string.Empty;
    public string Anchor { get; set; } = string.Empty;
    public string SourceKey { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? ClearedAt { get; set; }
}
