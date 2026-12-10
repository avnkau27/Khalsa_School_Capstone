Project Overview: SGSS Khalsa School Center for Religious Activity

1. Domain & Context

Project Name: Center for Religious Activity Website

Client & Stakeholders: Sri Guru Singh Sabha (SGSS) Khalsa School (Glen Rock, NJ), Gurdwara community members, and the broader New Jersey Sikh community.

Purpose: A centralized, mobile-first web platform to replace fragmented WhatsApp group chats and manual/word-of-mouth processes for a weekly Sunday religious education program (Sikh history, Punjabi language, Gurmat Sangeet music, and cultural holidays).

Core Pain Points Addressed:

Scattered/lost event photos across multiple WhatsApp groups.

Time-consuming manual creation of event flyers by volunteer administrators.

Accidental double-bookings and forgotten requests for weekly Sunday Langar Seva (community lunch sponsorship).

2. User Roles & Authentication

Authentication Method: Passport.js with Google OAuth 2.0 and express-session. Strict Rule: Do NOT build a custom username/password authentication or password-recovery system.

Role-Based Access Control (RBAC):

Guest (Unauthenticated Public): Parents, students, and community members do not need an account to use public features. They can view public flyers, About Us, approved event galleries, upload photos to an event (pending approval), report inappropriate/unconsented photos, and submit Langar Seva booking requests.

Unapproved Registered User: Any user who signs in via Google OAuth starts with Guest-level privileges until an existing Admin approves and assigns their role.

Administrator (Admin): Full access to private admin dashboards and management tabs:

Notifications Center: View and act on pending photo uploads, reported images, and Langar Seva booking requests.

Image Moderation: Approve/deny uploaded photos and review user-submitted image reports.

Flyer Manager: Generate AI-assisted flyers, edit/save drafts, publish to the public site, and archive/delete past flyers.

Langar Seva Management: Approve/reject booking requests and view/export booking history.

User Management: View registered users and promote/manage Admin/Teacher roles.

3. Core Features & Business Logic

A. Event Photo Galleries & Moderation Pipeline

Client-to-Cloud Pipeline:

Frontend compresses images before upload using browser-image-compression (e.g., downscaling ~12MB smartphone photos to ~1.5MB).

Backend accepts single or bulk multi-image uploads (multipart/form-data) via multer.

Server processes images using sharp to convert formats to .webp or .avif and generate lightweight thumbnails for fast public grid loading.

Files are stored permanently in Cloudflare R2 using @aws-sdk/client-s3 (never rely on Railway's ephemeral local disk for persistent media).

Approval & Reporting Workflow:

Guest uploads are saved in the database with a pending status and are hidden from public galleries until approved by an Admin.

Anyone can report a public photo (e.g., lack of consent), triggering an Admin notification for review.

Bulk Export & Backup:

Users can enter "Select Mode" on an event gallery or select entire event albums to download as a .zip file generated dynamically via archiver.

Support exporting image metadata as a .json backup file.

B. AI Flyer Generator & Archive

Generation Workflow:

Admins fill out a structured form (Event Name, Date, Time, Location, Additional Notes) and optionally select existing photos from the Event Images database.

Backend calls the Gemini API (@google/genai using gemini-2.5-flash) to populate structured HTML/CSS flyer templates (using Tailwind CSS and preset borders/designs rather than generating raw raster images from scratch).

Admins can iteratively refine prompts, edit the output, save drafts, or publish directly.

Display & Export:

Published flyers appear on the dedicated Flyers Page, with the 3 most recent flyers featured on the Home Page.

Client-side conversion via html-to-image allows admins and visitors to download flyers as PNG/JPEG/PDFs for easy sharing on WhatsApp.

C. Sunday Langar Seva Booking System

Calendar Constraints:

Use date-fns to calculate and display Sundays only.

Guests click an available Sunday to open a booking form (Name, Phone/Email; payment is handled offline with admins).

State & Conflict Resolution:

Available: Default selectable state.

Pending: Once a guest submits a request, the date visually updates on the calendar (using both color and text/icon badges for accessibility) to indicate a pending request.

Approved (Auto-Rejection Rule): When an Admin approves one request for a given Sunday, all other pending requests for that same Sunday must be automatically rejected, and that Sunday is removed/marked unavailable on the public booking page. If rejected without another approval, the date reverts to available.

Data Export: Admins can export the full Langar Seva booking history (submitter, target date, status, submission timestamp) as a .csv file.

4. Confirmed Technology Stack

Hosting & Infrastructure: Railway (railway.app) for Node.js server & MySQL DB; Cloudflare R2 (S3-compatible) for object storage. Budget cap: < $100/year.

Frontend: HTML5, CSS3 with Tailwind CSS, Vanilla JavaScript.

Backend: Node.js with Express.js (RESTful API).

Database & ORM: MySQL with Sequelize ORM and mysql2 driver. (Strict Rule: Use Sequelize models/methods for all queries to prevent SQL injection; avoid raw SQL strings).

Authentication & Security: passport, passport-google-oauth20, express-session, dotenv, cors, helmet.

Media, AI & Utilities:

Frontend: browser-image-compression, html-to-image

Backend: multer, sharp, @aws-sdk/client-s3, @google/genai (gemini-2.5-flash), date-fns, archiver

5. Accessibility & UX Standards (Mandatory)

Mobile-First & Simple: Design primarily for mobile viewports with large touch targets, clear instructions, and plain, jargon-free English (and consider layout flexibility for future English/Punjabi bilingual support).

Visual Accessibility:

Enforce high-contrast text/background pairings and scalable typography.

Never rely solely on color to convey state (e.g., on the Langar Seva calendar, pair status colors with clear text labels and icons).

6. Coding Standards & AI Agent Guidelines

Modularity & Separation of Concerns (SoC):

Organize the backend cleanly:

routes/ — Express route definitions only (no SQL or business logic).

controllers/ — Parse HTTP requests, call services, and return standardized JSON responses.

services/ — Encapsulate core business logic (e.g., langarService handling auto-rejection on approval, imageService handling sharp + R2 uploads, flyerService handling @google/genai calls).

middleware/ — Authentication guards (ensureAuth, ensureAdmin), multer upload configs, and error handlers.

models/ — Sequelize schema definitions and model associations.

Keep functions small, focused, and adhering to the Single Responsibility Principle.

Code Reuse & DRY (Don't Repeat Yourself):

Audit Before Creating: Before writing new helper functions, middleware, or frontend components, inspect existing directories (utils/, services/, middleware/, public/js/components/) to reuse or extend existing code.

Centralized Utilities: Extract shared logic—such as Cloudflare R2 upload/delete helpers, date-fns Sunday calculation helpers, CSV/JSON/ZIP export formatters, and API error formatters—into reusable utility modules.

Frontend Modularity: Break shared UI elements (navigation bar with dynamic Admin notification badges, flyer preview cards, photo lightbox/selection grids, confirmation modals) into reusable ES modules or HTML template partials so markup and event listeners are not duplicated across pages.

Security & Environment Hygiene:

Keep all API keys (Google OAuth, Gemini API, Cloudflare R2 credentials, session secrets) strictly in .env variables—never hardcode secrets.

Protect every admin API endpoint with server-side RBAC middleware (ensureAdmin), regardless of whether the UI hides admin links from guests.

Use helmet and strict cors policies in Express initialization.