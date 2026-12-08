using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AsistymBackend.Migrations
{
    /// <inheritdoc />
    public partial class AddUploadLease : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_StoredFile_Status",
                table: "StoredFiles");

            migrationBuilder.AddColumn<DateTime>(
                name: "UploadLeaseExpiresAt",
                table: "StoredFiles",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "UploadLeaseId",
                table: "StoredFiles",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_StoredFile_Status",
                table: "StoredFiles",
                sql: "\"Status\" IN ('Pending', 'Ready', 'Deleting', 'Recovering')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_StoredFile_Status",
                table: "StoredFiles");

            migrationBuilder.DropColumn(
                name: "UploadLeaseExpiresAt",
                table: "StoredFiles");

            migrationBuilder.DropColumn(
                name: "UploadLeaseId",
                table: "StoredFiles");

            migrationBuilder.AddCheckConstraint(
                name: "CK_StoredFile_Status",
                table: "StoredFiles",
                sql: "\"Status\" IN ('Pending', 'Ready', 'Deleting')");
        }
    }
}
