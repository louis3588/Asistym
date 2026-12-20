using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AsistymBackend.Migrations
{
    /// <inheritdoc />
    public partial class AddInvitationEmailDelivery : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "EmailLastAttemptAt",
                table: "ClientInvitations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EmailLastError",
                table: "ClientInvitations",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EmailMessageId",
                table: "ClientInvitations",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EmailSendAttempts",
                table: "ClientInvitations",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "EmailSentAt",
                table: "ClientInvitations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EmailStatus",
                table: "ClientInvitations",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Pending");

            // Existing activated accounts were already provisioned by an administrator.
            // Preserve their access when the new client verification gate is enabled.
            migrationBuilder.Sql("UPDATE \"Users\" SET \"IsEmailVerified\" = TRUE WHERE \"AccountState\" = 1 AND \"Role\" IN ('Admin', 'Client');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EmailLastAttemptAt",
                table: "ClientInvitations");

            migrationBuilder.DropColumn(
                name: "EmailLastError",
                table: "ClientInvitations");

            migrationBuilder.DropColumn(
                name: "EmailMessageId",
                table: "ClientInvitations");

            migrationBuilder.DropColumn(
                name: "EmailSendAttempts",
                table: "ClientInvitations");

            migrationBuilder.DropColumn(
                name: "EmailSentAt",
                table: "ClientInvitations");

            migrationBuilder.DropColumn(
                name: "EmailStatus",
                table: "ClientInvitations");
        }
    }
}
