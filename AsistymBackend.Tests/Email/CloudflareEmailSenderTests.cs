using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AsistymBackend.Service.Email;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace AsistymBackend.Tests.Email;

public class CloudflareEmailSenderTests
{
    [Fact]
    public async Task Sends_an_invitation_with_plain_text_and_html_content()
    {
        HttpRequestMessage? captured = null;
        string? capturedBody = null;
        var handler = new StubHandler(async request =>
        {
            captured = request;
            capturedBody = await request.Content!.ReadAsStringAsync();
            return await Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new
                {
                    success = true,
                    errors = Array.Empty<object>(),
                    result = new { message_id = "<message@example.com>" }
                })
            });
        });
        using var client = new HttpClient(handler);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Cloudflare:AccountId"] = "account-123",
            ["Cloudflare:EmailSendingToken"] = "'secret-token'",
            ["Email:FromAddress"] = "daniel@asistym.co.uk"
        }).Build();
        var sender = new CloudflareEmailSender(client, configuration, NullLogger<CloudflareEmailSender>.Instance);

        var result = await sender.SendInvitationAsync("client@example.com", "Alex & Sam", "https://asistym.co.uk/onboarding#token", DateTime.UtcNow.AddHours(48), default);

        Assert.True(result.Accepted);
        Assert.Equal("<message@example.com>", result.MessageId);
        Assert.Equal("Bearer", captured!.Headers.Authorization?.Scheme);
        Assert.Equal("secret-token", captured.Headers.Authorization?.Parameter);
        Assert.EndsWith("/accounts/account-123/email/sending/send", captured.RequestUri!.AbsolutePath);
        using var body = JsonDocument.Parse(capturedBody!);
        Assert.Equal("client@example.com", body.RootElement.GetProperty("to").GetString());
        Assert.Contains("Alex &amp; Sam", body.RootElement.GetProperty("html").GetString());
        Assert.Contains("https://asistym.co.uk/onboarding#token", body.RootElement.GetProperty("text").GetString());
        var html = body.RootElement.GetProperty("html").GetString();
        Assert.Contains("asistym-letter-A-white_jdh9xb.svg", html);
        Assert.Contains("asistym-header-white_od1ixl.svg", html);
        Assert.Contains("Set up your account", html);
        Assert.Contains("This link expires", html);
        Assert.DoesNotContain("{{", html);
    }

    [Fact]
    public async Task Sends_a_branded_password_reset_email_with_the_short_expiry()
    {
        string? capturedBody = null;
        var handler = new StubHandler(async request =>
        {
            capturedBody = await request.Content!.ReadAsStringAsync();
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new
                {
                    success = true,
                    errors = Array.Empty<object>(),
                    result = new { message_id = "<reset@example.com>" }
                })
            };
        });
        using var client = new HttpClient(handler);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Cloudflare:AccountId"] = "account-123",
            ["Cloudflare:EmailSendingToken"] = "secret-token",
            ["Email:FromAddress"] = "daniel@asistym.co.uk"
        }).Build();
        var sender = new CloudflareEmailSender(client, configuration, NullLogger<CloudflareEmailSender>.Instance);

        var result = await sender.SendPasswordResetAsync("client@example.com", "Alex", "https://asistym.co.uk/forgot-password#token", DateTime.UtcNow.AddMinutes(15), default);

        Assert.True(result.Accepted);
        using var body = JsonDocument.Parse(capturedBody!);
        Assert.Equal("Reset your Asistym password", body.RootElement.GetProperty("subject").GetString());
        Assert.Contains("reset your Asistym password", body.RootElement.GetProperty("text").GetString(), StringComparison.OrdinalIgnoreCase);
        var html = body.RootElement.GetProperty("html").GetString();
        Assert.Contains("asistym-letter-A-white_jdh9xb.svg", html);
        Assert.Contains("asistym-header-white_od1ixl.svg", html);
        Assert.Contains("Reset my password", html);
        Assert.Contains("https://asistym.co.uk/forgot-password#token", html);
        Assert.DoesNotContain("{{", html);
    }

    [Fact]
    public async Task Returns_a_safe_failure_when_cloudflare_rejects_the_request()
    {
        var handler = new StubHandler(_ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.Forbidden)
        {
            Content = JsonContent.Create(new { success = false, errors = new[] { new { code = 10102, message = "forbidden" } } })
        }));
        using var client = new HttpClient(handler);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Cloudflare:AccountId"] = "account-123",
            ["Cloudflare:EmailSendingToken"] = "secret-token"
        }).Build();
        var sender = new CloudflareEmailSender(client, configuration, NullLogger<CloudflareEmailSender>.Instance);

        var result = await sender.SendInvitationAsync("client@example.com", "Alex", "https://asistym.co.uk/onboarding#token", DateTime.UtcNow.AddHours(48), default);

        Assert.False(result.Accepted);
        Assert.Contains("forbidden", result.Error, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("secret-token", result.Error);
    }

    [Fact]
    public async Task Does_not_call_cloudflare_when_sender_configuration_is_missing()
    {
        var called = false;
        using var client = new HttpClient(new StubHandler(_ =>
        {
            called = true;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
        }));
        var configuration = new ConfigurationBuilder().AddInMemoryCollection().Build();
        var sender = new CloudflareEmailSender(client, configuration, NullLogger<CloudflareEmailSender>.Instance);

        var result = await sender.SendInvitationAsync("client@example.com", "Alex", "https://asistym.co.uk/onboarding#token", DateTime.UtcNow.AddHours(48), default);

        Assert.False(result.Accepted);
        Assert.False(called);
        Assert.Contains("not configured", result.Error, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Does_not_call_cloudflare_when_delivery_is_disabled()
    {
        var called = false;
        using var client = new HttpClient(new StubHandler(_ =>
        {
            called = true;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK));
        }));
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Cloudflare:AccountId"] = "account-123",
            ["Cloudflare:EmailSendingToken"] = "secret-token",
            ["Email:Enabled"] = "false"
        }).Build();
        var sender = new CloudflareEmailSender(client, configuration, NullLogger<CloudflareEmailSender>.Instance);

        var result = await sender.SendInvitationAsync("client@example.com", "Alex", "https://asistym.co.uk/onboarding#token", DateTime.UtcNow.AddHours(48), default);

        Assert.False(result.Accepted);
        Assert.False(called);
        Assert.Contains("disabled", result.Error, StringComparison.OrdinalIgnoreCase);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, Task<HttpResponseMessage>> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) => handler(request);
    }
}
