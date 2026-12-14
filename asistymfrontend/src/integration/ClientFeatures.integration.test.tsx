import { createIntegrationClient, integrationEmail, integrationPassword } from "./httpClient";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClientPortal from "../pages/client/ClientPortal";

// jest.setTimeout(60000);
//
// describe("Neon-backed client journeys", () => {
//   const client = createIntegrationClient();
//   let nextReviewDate: string;
//
//   test("rejects an unauthenticated work request and signs a client in", async () => {
//     expect((await client.fetch("/api/client/work/")).status).toBe(401);
//     await expect((await client.fetch("/api/auth/session")).json()).resolves.toEqual({ authenticated: false });
//
//     const invalidLogin = await client.send("/api/auth/login", { email: integrationEmail, password: "wrong password" });
//     expect(invalidLogin.status).toBe(401);
//
//     const login = await client.send("/api/auth/login", { email: integrationEmail, password: integrationPassword });
//     expect(login.status).toBe(200);
//     await expect(login.json()).resolves.toEqual({ passwordChangeRequired: false });
//     await expect((await client.fetch("/api/auth/session")).json()).resolves.toEqual({ authenticated: true });
//   });
//
//   test("loads only the client's shared work and assessment history", async () => {
//     const workResponse = await client.fetch("/api/client/work/");
//     expect(workResponse.status).toBe(200);
//     const workBody = await workResponse.text();
//     const work = JSON.parse(workBody) as { notes: { content: string }[]; tasks: { title: string }[]; nextReviewDate: string | null };
//     expect(work.notes.map(note => note.content)).toContain("Integration shared note");
//     expect(work.tasks.map(task => task.title)).toContain("Integration task");
//     expect(workBody.toLowerCase()).not.toContain("private");
//
//     const assessmentsResponse = await client.fetch("/api/client/assessments");
//     expect(assessmentsResponse.status).toBe(200);
//     const assessments = await assessmentsResponse.json() as { assessmentDate: string; score: number; preos?: number }[];
//     expect(assessments.some(assessment => assessment.assessmentDate === "2020-01-01")).toBe(true);
//     expect(assessments.every(assessment => !Object.hasOwn(assessment, "preos"))).toBe(true);
//
//     jest.spyOn(globalThis, "fetch").mockImplementation((input, init) => client.fetch(input, init));
//     const rendered = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ClientPortal /></MemoryRouter>);
//     expect(await screen.findByText("Integration shared note")).toBeInTheDocument();
//     expect(screen.getByText("Integration task")).toBeInTheDocument();
//     rendered.unmount();
//   });
//
//   test("validates and submits one weekly review, then rejects a duplicate", async () => {
//     const invalid = await client.send("/api/client/weekly-reviews/", {
//       nextReviewDate: "2099-01-01", physical: 10.01, dietary: 5, social: 5,
//       emotional: 5, intellectual: 5, habitual: 5, financial: 5,
//     });
//     expect(invalid.status).toBe(400);
//
//     const date = new Date();
//     date.setUTCDate(date.getUTCDate() + 2);
//     nextReviewDate = date.toISOString().slice(0, 10);
//     const payload = {
//       nextReviewDate, physical: 6, dietary: 5, social: 4, emotional: 7,
//       intellectual: 8, habitual: 3, financial: 5,
//     };
//     expect((await client.send("/api/client/weekly-reviews/", payload)).status).toBe(201);
//     expect((await client.send("/api/client/weekly-reviews/", payload)).status).toBe(409);
//
//     const work = await client.fetch("/api/client/work/");
//     expect((await work.json()).nextReviewDate).toBe(nextReviewDate);
//   });
//
//   test("lists calendar data and creates a call request with CSRF protection", async () => {
//     const calendar = await client.fetch("/api/client/calendar/");
//     expect(calendar.status).toBe(200);
//     expect(Array.isArray(await calendar.json())).toBe(true);
//
//     const requests = await client.fetch("/api/client/calendar/requests");
//     expect(requests.status).toBe(200);
//     expect(await requests.json()).toEqual([]);
//
//     expect((await client.send("/api/client/calendar/requests", { message: "   " })).status).toBe(400);
//     expect((await client.send("/api/client/calendar/requests", { message: "Please arrange a review call." })).status).toBe(201);
//
//     const updatedRequests = await client.fetch("/api/client/calendar/requests");
//     const saved = await updatedRequests.json() as { message: string; status: string }[];
//     expect(saved[0]).toMatchObject({ message: "Please arrange a review call.", status: "Pending" });
//   });
//
//   test("logs out and invalidates all client-only routes", async () => {
//     expect((await client.send("/api/auth/logout", {})).status).toBe(204);
//     await expect((await client.fetch("/api/auth/session")).json()).resolves.toEqual({ authenticated: false });
//     expect((await client.fetch("/api/client/work/")).status).toBe(401);
//     expect((await client.fetch("/api/client/assessments")).status).toBe(401);
//     expect((await client.fetch("/api/client/calendar/")).status).toBe(401);
//   });
// });
//
// test("accepts a valid public enquiry through the frontend proxy and Neon", async () => {
//   const client = createIntegrationClient();
//   expect((await client.send("/api/enquiries", {
//     name: "Integration visitor",
//     email: "integration-visitor@asistym.invalid",
//     contactPreference: "Email",
//     goals: "Build a sustainable routine",
//     message: "Please contact me about the programme.",
//     consent: true,
//     website: "",
//   })).status).toBe(201);
//
//   expect((await client.send("/api/enquiries", {
//     name: "Integration visitor",
//     email: "invalid",
//     contactPreference: "Email",
//     goals: "",
//     message: "Invalid enquiry",
//     consent: false,
//     website: "",
//   })).status).toBe(400);
// });
