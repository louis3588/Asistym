namespace AsistymBackend.Models;

public class AboutAdminRecord
{
    public int Id { get; set; }
    public string Subheader { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Position { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public bool IsPublic { get; set; }
}
