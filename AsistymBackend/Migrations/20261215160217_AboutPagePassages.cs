using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AsistymBackend.Migrations
{
    /// <inheritdoc />
    public partial class AboutPagePassages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AboutAdminRecords_IsPinned",
                table: "AboutAdminRecords");

            migrationBuilder.DropColumn(
                name: "ImageUrl",
                table: "AboutAdminRecords");

            migrationBuilder.RenameColumn(
                name: "IsPinned",
                table: "AboutAdminRecords",
                newName: "IsPublic");

            migrationBuilder.RenameColumn(
                name: "Created",
                table: "AboutAdminRecords",
                newName: "CreatedAt");

            migrationBuilder.RenameColumn(
                name: "Title",
                table: "AboutAdminRecords",
                newName: "Subheader");

            migrationBuilder.Sql("UPDATE \"AboutAdminRecords\" SET \"Subheader\" = COALESCE(NULLIF(TRIM(\"Subheader\"), ''), 'Legacy passage ' || \"Id\");");

            migrationBuilder.AlterColumn<string>(
                name: "Description",
                table: "AboutAdminRecords",
                type: "character varying(3500)",
                maxLength: 3500,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "character varying(4000)",
                oldMaxLength: 4000);

            migrationBuilder.AddColumn<DateTime>(
                name: "UpdatedAt",
                table: "AboutAdminRecords",
                type: "timestamp with time zone",
                nullable: false,
                defaultValueSql: "CURRENT_TIMESTAMP");

            migrationBuilder.AddColumn<int>(
                name: "Position",
                table: "AboutAdminRecords",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AlterColumn<string>(
                name: "Subheader",
                table: "AboutAdminRecords",
                type: "character varying(280)",
                maxLength: 280,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "character varying(280)",
                oldMaxLength: 280,
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AboutAdminRecords_Position_Id",
                table: "AboutAdminRecords",
                columns: new[] { "Position", "Id" });

            migrationBuilder.Sql("""
                UPDATE "AboutAdminRecords"
                SET "IsPublic" = FALSE,
                    "Position" = "Position" + 6,
                    "UpdatedAt" = CURRENT_TIMESTAMP;

                INSERT INTO "AboutAdminRecords" ("Subheader", "Description", "Position", "CreatedAt", "UpdatedAt", "IsPublic") VALUES
                ('Our Founder', $$Daniel Holden founded Asistym in 2026 after recognising some significant problems with how wellbeing is seen, approached and sold in the modern world, especially in the workplace. Read his official statement below, or click here to learn about what working with Asistym looks like.$$, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, TRUE),
                ('What We''ve Solved', $$Most services in the wellness space provided by life coaches generally provide only qualitative results that are a matter of personal opinion, because in committing to providing their clients quantitative data - they could actually expose that their service doesn’t work.

                We don’t do that. We’re not shy. We know our service works.

                We believe a wellness development service or product needs to produce qualitative and quantitative data to be reliably effective. The two forms of data lean on each other to provide a comprehensive understanding of what is working or needs improvement in a clients development journey.

                When people want to lose weight they exercise, eat healthily and monitor their progress by weighing themselves regularly. The numbers they see on the scale give their efforts to lose weight a tangible and quantitative result, acting as guidance and accountability in their pursuit of losing weight. Having a quantifiable result may also provide positive encouragement, but dealing in numbers alone gives no insight into how somebody might have felt through the process.

                Separately, regular talking therapies are a fantastic tool for those who feel the need to work through their wellbeing in a conversational manner with somebody. The results yielded through this are qualitative though, which makes it challenging to assess progress as subjective data is open to interpretation in a way that quantitative is not.

                We have applied this same idea to the development of our service and our client portal. In doing so we have effectively created a framework and system that, alongside 1:1 coaching through our client portal, reliably helps people improve their overall wellness week by week without us ever providing medical advice.

                The structure our services provide help prevent burn out, decision fatigue, and a lack of direction which are all common hurdles faced by people investing energy into their own betterment.$$ , 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, TRUE),
                ('Our Framework', NULL, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, FALSE),
                ('How Asistym Works', NULL, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, FALSE),
                ('Our Beliefs', $$Hustle culture is toxic and should be avoided.

                Employers should invest in their employee’s wellbeing.

                Small but consistent action compounds into big changes over time.

                Accountability doesn't need to feel like an attack.

                Burnout is avoidable.$$ , 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, TRUE),
                ('Making Wellness Accessible', $$We understand that not everyone can afford to pay for 1:1 wellness development coaching. With the quality of the service we provide, our time and effort deserves to be adequately compensated, but this business was born from a desire from our Founder to help people.

                Wellness is the supporting foundation for everything else in our lives, and this should be accessible to anyone. We believe that money should not be a barrier that prevents somebody from pursuing their own betterment. All people regardless of their race, ethnicity, background, sexuality or gender who want better for themselves, should be given the opportunity to pursue that.

                Our client portal feature is an integral part of our process in 1:1 coaching, and while this is not available outside of our coaching program as it allows us to track how our clients progress week by week and translate that data into visuals that allow our clients to actually SEE the impact of their efforts. With that being said, it is the framework we use that makes the work possible in the first place and it can absolutely be used on a self-led basis. We know this because our founder initially developed and used it for his own betterment, and he still uses it to this day.

                We don’t want to gatekeep that information when it could be of benefit to so many people, which is why we have made the exact same Framework we use with our clients, available for purchase at a heavily discounted rate. The price of this framework and our other infoproducts will never ever be increased. You can find them in our shop.

                We hope that this shows our commitment to making wellness development more accessible to those that need an extra leg-up in the world.$$ , 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, TRUE);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AboutAdminRecords_Position_Id",
                table: "AboutAdminRecords");

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "AboutAdminRecords");

            migrationBuilder.DropColumn(
                name: "Position",
                table: "AboutAdminRecords");

            migrationBuilder.DropColumn(
                name: "Subheader",
                table: "AboutAdminRecords");

            migrationBuilder.RenameColumn(
                name: "UpdatedAt",
                table: "AboutAdminRecords",
                newName: "Created");

            migrationBuilder.RenameColumn(
                name: "IsPublic",
                table: "AboutAdminRecords",
                newName: "IsPinned");

            migrationBuilder.AlterColumn<string>(
                name: "Description",
                table: "AboutAdminRecords",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: false,
                defaultValue: "",
                oldClrType: typeof(string),
                oldType: "character varying(3500)",
                oldMaxLength: 3500,
                oldNullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ImageUrl",
                table: "AboutAdminRecords",
                type: "character varying(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Title",
                table: "AboutAdminRecords",
                type: "character varying(280)",
                maxLength: 280,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_AboutAdminRecords_IsPinned",
                table: "AboutAdminRecords",
                column: "IsPinned",
                unique: true,
                filter: "\"IsPinned\" = true");
        }
    }
}
