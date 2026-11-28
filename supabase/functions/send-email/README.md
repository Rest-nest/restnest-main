# Email Notification Setup Guide

This guide explains how to set up email notifications for RestNest inquiries using Mailgun SMTP and Supabase Edge Functions.

## Architecture

The email system works as follows:
1. User submits an inquiry (Property booking, Contact form, etc.)
2. Frontend calls `sendInquiryEmail()` in `emailService.ts`
3. `emailService.ts` calls the Supabase Edge Function at `/functions/v1/send-email`
4. Edge Function validates the origin and sends the email via Mailgun SMTP
5. Uses `denomailer` library for proper SMTP connection with TLS/STARTTLS support

## Why This Approach?

- **Security**: SMTP credentials are stored server-side in Supabase secrets
- **CORS Protection**: Origin allowlist prevents unauthorized access
- **No Wildcard CORS**: Origin is explicitly validated
- **Server-Side Credentials**: SMTP credentials never exposed to client
- **HTML Minification**: Prevents encoding issues (=20 bug)

## Setup Instructions

### 1. Configure Supabase Environment Variables

Set these environment variables in your Supabase project:

```bash
# Via Supabase CLI
supabase secrets set SMTP_HOST=smtp.mailgun.org
supabase secrets set SMTP_PORT=465
supabase secrets set SMTP_USER=restnest@mg.hostylus.com
supabase secrets set SMTP_PASS=your-smtp-password
supabase secrets set ALLOWED_ORIGINS=https://restnest.ca,https://admin.restnest.ca,http://localhost:5173,http://localhost:5174
```

Or via Supabase Dashboard:
1. Go to your project in [supabase.com](https://supabase.com)
2. Navigate to Edge Functions
3. Click on "send-email" function
4. Go to Settings → Environment Variables
5. Add the variables listed above

### 2. Deploy the Edge Function

```bash
# From the project root
supabase functions deploy send-email
```

### 3. Configure Frontend Environment Variables

Add these to your `.env` file (`.env.example` shows the structure):

```env
VITE_SUPABASE_URL=your-supabase-url
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_FROM_EMAIL=restnest@mg.hostylus.com
VITE_TO_EMAIL=info@restnest.ca
```

### 4. Test the Setup

You can test the email function with curl:

```bash
curl -X POST https://your-project.supabase.co/functions/v1/send-email \
  -H "Authorization: Bearer your-anon-key" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "your-email@example.com",
    "from": "restnest@mg.hostylus.com",
    "subject": "Test Email",
    "html": "<h1>Test</h1><p>This is a test email from RestNest.</p>"
  }'
```

## Mailgun SMTP Configuration

For reference, the current Mailgun configuration:
- **Host**: smtp.mailgun.org
- **Port**: 465 (TLS) or 587 (STARTTLS)
- **Username**: restnest@mg.hostylus.com
- **Password**: (configured in Supabase secrets)

## CORS Origin Allowlist

The `ALLOWED_ORIGINS` environment variable controls which domains can send emails:

```
https://restnest.ca,https://admin.restnest.ca,http://localhost:5173,http://localhost:5174
```

Separate multiple origins with commas. Include both production URLs and local development URLs.

## Troubleshooting

### Emails not sending
1. Check Edge Function logs in Supabase Dashboard
2. Verify SMTP credentials are set correctly
3. Ensure your origin is in `ALLOWED_ORIGINS`
4. Check Mailgun account is active and has credits

### CORS errors
1. Verify your origin is in `ALLOWED_ORIGINS`
2. Check that the Edge Function is deployed
3. Ensure the `VITE_SUPABASE_URL` is correct

### Authentication errors
1. Verify `VITE_SUPABASE_ANON_KEY` is correct
2. Check that the Edge Function is accessible

### Origin not allowed errors
Add your origin to `ALLOWED_ORIGINS` in Supabase secrets, then redeploy:
```bash
supabase functions deploy send-email
```

## Email Sources

Emails are sent from these locations:
1. **Property Page**: When user submits booking inquiry
2. **Hostaway Booking Form**: When user proceeds to payment
3. **Contact Page**: When user submits general inquiry

Each email includes:
- Guest information (name, email, phone)
- Property details (if applicable)
- Booking dates (if applicable)
- Guest message
- Link to admin panel

## Security Features

1. **Origin Validation**: Only allowed domains can send emails
2. **No Wildcard CORS**: Origin is explicitly validated
3. **Server-Side Credentials**: SMTP credentials never exposed to client
4. **HTML Minification**: Prevents encoding issues (=20 bug)
5. **Proper TLS**: Uses TLS (port 465) or STARTTLS (port 587)
