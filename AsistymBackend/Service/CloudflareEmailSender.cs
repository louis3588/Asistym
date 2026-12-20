using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Encodings.Web;
using System.Text.Json;
using AsistymBackend.Service.Interface;

namespace AsistymBackend.Service.Email;

public sealed class CloudflareEmailSender(HttpClient httpClient, IConfiguration configuration, ILogger<CloudflareEmailSender> logger) : IEmailSender
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const string InvitationTemplateResource = "AsistymBackend.EmailTemplates.Invitation.html";
    private const string ForgotPasswordTemplateResource = "AsistymBackend.EmailTemplates.ForgotPassword.html";
    private const string LetterLogoUrl = "https://res.cloudinary.com/dm7vciols/image/upload/v1797703462/asistym-letter-A-white_jdh9xb.svg";
    private const string HeaderLogoUrl = "https://res.cloudinary.com/dm7vciols/image/upload/v1797703462/asistym-header-white_od1ixl.svg";

    public async Task<EmailSendResult> SendInvitationAsync(
        string recipient,
        string firstName,
        string invitationUrl,
        DateTime expiresAt,
        CancellationToken cancellationToken)
    {
        var configurationError = GetDeliveryConfiguration(out var accountId, out var token, out var from);
        if (configurationError is not null) return configurationError;

        var safeName = HtmlEncoder.Default.Encode(firstName);
        var safeUrl = HtmlEncoder.Default.Encode(invitationUrl);
        var expiry = expiresAt.ToUniversalTime().ToString("dd MMMM yyyy 'at' HH:mm 'UTC'");
        var html = RenderInvitationTemplate(safeName, safeUrl, HtmlEncoder.Default.Encode(expiry));
        return await SendEmailAsync(accountId, token, recipient, from, "Your Asistym invitation",
            $"Hello {firstName},\n\nYou have been invited to set up your Asistym account. Open this link within 48 hours: {invitationUrl}\n\nThe link expires on {expiry}.", html, cancellationToken);
    }

    public async Task<EmailSendResult> SendPasswordResetAsync(
        string recipient,
        string firstName,
        string resetUrl,
        DateTime expiresAt,
        CancellationToken cancellationToken)
    {
        var configurationError = GetDeliveryConfiguration(out var accountId, out var token, out var from);
        if (configurationError is not null) return configurationError;

        var safeName = HtmlEncoder.Default.Encode(firstName);
        var safeUrl = HtmlEncoder.Default.Encode(resetUrl);
        var expiry = expiresAt.ToUniversalTime().ToString("dd MMMM yyyy 'at' HH:mm 'UTC'");
        var html = RenderTemplate(ForgotPasswordTemplateResource, new Dictionary<string, string>
        {
            ["{{FIRST_NAME}}"] = safeName,
            ["{{RESET_URL}}"] = safeUrl,
            ["{{EXPIRY}}"] = HtmlEncoder.Default.Encode(expiry),
            ["{{LOGO_A_URL}}"] = LetterLogoUrl,
            ["{{LOGO_HEADER_URL}}"] = HeaderLogoUrl,
        });

        return await SendEmailAsync(accountId, token, recipient, from, "Reset your Asistym password",
            $"Hello {firstName},\n\nWe received a request to reset your Asistym password. Open this link within 15 minutes: {resetUrl}\n\nThe link expires on {expiry}. If you did not request this, you can ignore this email.", html, cancellationToken);
    }

    private EmailSendResult? GetDeliveryConfiguration(out string accountId, out string token, out string from)
    {
        accountId = CleanConfigurationValue(configuration["Cloudflare:AccountId"] ?? configuration["CLOUDFLARE_ACCOUNTID"]);
        token = CleanConfigurationValue(configuration["Cloudflare:EmailSendingToken"] ?? configuration["ASISTYM_EMAIL_SENDER"]);
        from = CleanConfigurationValue(configuration["Email:FromAddress"] ?? configuration["ASISTYM_EMAIL_FROM"] ??
            configuration["Admin:Email"] ?? configuration["ADMIN_EMAIL"] ?? "daniel@asistym.co.uk");
        var deliveryEnabled = configuration["Email:Enabled"] ?? configuration["EMAIL_SEND_ENABLED"];

        if (string.Equals(deliveryEnabled, "false", StringComparison.OrdinalIgnoreCase))
            return EmailSendResult.Failure("Email delivery is disabled in this environment.");

        return string.IsNullOrWhiteSpace(accountId) || string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(from)
            ? EmailSendResult.Failure("Email delivery is not configured.")
            : null;
    }

    private async Task<EmailSendResult> SendEmailAsync(string accountId, string token, string recipient, string from,
        string subject, string text, string html, CancellationToken cancellationToken)
    {
        var request = new { to = recipient, from, subject, text, html };

        using var message = new HttpRequestMessage(HttpMethod.Post,
            $"https://api.cloudflare.com/client/v4/accounts/{Uri.EscapeDataString(accountId)}/email/sending/send")
        {
            Content = JsonContent.Create(request, options: JsonOptions)
        };
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        try
        {
            using var response = await httpClient.SendAsync(message, cancellationToken);
            var payload = await response.Content.ReadFromJsonAsync<CloudflareEmailResponse>(JsonOptions, cancellationToken);
            if (!response.IsSuccessStatusCode || payload?.Success != true)
            {
                var error = payload?.Errors?.FirstOrDefault()?.Message;
                logger.LogWarning("Cloudflare email delivery rejected the request with HTTP {StatusCode}: {Error}",
                    (int)response.StatusCode, error ?? "No provider error was returned.");
                return EmailSendResult.Failure(string.IsNullOrWhiteSpace(error)
                    ? $"Email delivery failed with status {(int)response.StatusCode}."
                    : $"Email delivery failed: {error}");
            }

            return EmailSendResult.Success(payload.Result?.MessageId);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return EmailSendResult.Failure("Email delivery timed out.");
        }
        catch (HttpRequestException exception)
        {
            logger.LogWarning(exception, "Cloudflare email delivery request failed.");
            return EmailSendResult.Failure("Email delivery could not reach the provider.");
        }
        catch (JsonException exception)
        {
            logger.LogWarning(exception, "Cloudflare email delivery returned an invalid response.");
            return EmailSendResult.Failure("Email delivery returned an invalid provider response.");
        }
    }

    private sealed record CloudflareEmailResponse(
        bool Success,
        CloudflareEmailError[]? Errors,
        CloudflareEmailResult? Result);

    private sealed record CloudflareEmailError(int Code, string Message);

    private sealed record CloudflareEmailResult(
        [property: System.Text.Json.Serialization.JsonPropertyName("message_id")] string? MessageId);

    private static string RenderInvitationTemplate(string firstName, string invitationUrl, string expiry)
    {
        return RenderTemplate(InvitationTemplateResource, new Dictionary<string, string>
        {
            ["{{FIRST_NAME}}"] = firstName,
            ["{{INVITATION_URL}}"] = invitationUrl,
            ["{{EXPIRY}}"] = expiry,
            ["{{LOGO_A_URL}}"] = LetterLogoUrl,
            ["{{LOGO_HEADER_URL}}"] = HeaderLogoUrl,
        });
    }

    private static string RenderTemplate(string resourceName, IReadOnlyDictionary<string, string> replacements)
    {
        using var stream = typeof(CloudflareEmailSender).Assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"The email template '{resourceName}' is missing.");
        using var reader = new StreamReader(stream);
        var template = reader.ReadToEnd();
        foreach (var replacement in replacements)
            template = template.Replace(replacement.Key, replacement.Value, StringComparison.Ordinal);
        return template;
    }

    private static string CleanConfigurationValue(string? value) =>
        (value ?? string.Empty).Trim().Trim('"', '\'');
}
