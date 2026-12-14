using AsistymBackend.Models;

namespace AsistymBackend.Security.Requests.EnquiryEndpoints;

public static partial class EnquiryEndpoints
{
    public record SubmitRequest(string? Name, string? Email, string? ContactPreference, ServiceProduct? Service, string? Message, bool Consent, string? Website);
}
