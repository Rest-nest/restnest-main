// supabase/functions/send-email/index.ts
// Edge Function (TS) — Mailgun SMTP + CORS Origin allowlist (domain validation)
//
// IMPORTANT:
// - CORS/Origin checks block browsers, but are NOT strong security alone.
// - Pair this with real auth (JWT / x-api-key) if this is public.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

// @ts-ignore - Deno global is available in Edge Functions
declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
};

// Comma-separated allowlist, e.g.
// ALLOWED_ORIGINS=https://restnest.ca,https://admin.restnest.ca,http://localhost:5173,http://localhost:5174
const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") || "")
  .split(",")
  .map((s: string) => s.trim())
  .filter(Boolean);

// For development: always allow localhost origins
const isLocalhost = (origin: string | null) => {
  if (!origin) return false;
  const localRegex = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
  return localRegex.test(origin);
};

function makeCorsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-api-key",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  // Only echo the origin if allowed (never '*')
  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }

  return headers;
}

interface OriginCheckResult {
  ok: boolean;
  origin: string;
  status: number;
  error?: string;
}

function validateOrigin(req: Request): OriginCheckResult {
  const origin = req.headers.get("origin") || "";

  // If you ONLY want browser calls, require Origin.
  // If you also call from server-to-server, you may want to allow missing Origin.
  const REQUIRE_ORIGIN = true;

  if (REQUIRE_ORIGIN && !origin) {
    return { ok: false, origin, status: 403, error: "Missing Origin header" };
  }

  // Allow localhost origins for development
  if (origin && isLocalhost(origin)) {
    return { ok: true, origin, status: 200 };
  }

  if (origin && !allowedOrigins.includes(origin)) {
    return { ok: false, origin, status: 403, error: `Origin not allowed: ${origin}` };
  }

  return { ok: true, origin, status: 200 };
}

serve(async (req) => {
  // Validate Origin first (so even preflight is restricted)
  const originCheck = validateOrigin(req);
  const corsHeaders = makeCorsHeaders(originCheck.origin);

  // Handle preflight
  if (req.method === "OPTIONS") {
    // If origin is not allowed, reject preflight
    if (!originCheck.ok) {
      return new Response(JSON.stringify({ error: originCheck.error }), {
        status: originCheck.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    return new Response("ok", { headers: corsHeaders });
  }

  // Only allow POST
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  // If origin not allowed, reject request
  if (!originCheck.ok) {
    return new Response(JSON.stringify({ error: originCheck.error }), {
      status: originCheck.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const payload = await req.json().catch(() => ({}));
    const { to, from, subject, html } = payload;

    if (!to || !from || !subject || !html) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: to, from, subject, html" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Minify HTML to prevent encoding issues
    const minifiedHtml = html
      .replace(/\s+/g, ' ')   // Replace multiple whitespace with single space
      .replace(/>\s+</g, '><') // Remove whitespace between tags
      .trim();

    // Mailgun SMTP env vars:
    // SMTP_HOST=smtp.mailgun.org
    // SMTP_PORT=587 (STARTTLS) or 465 (TLS)
    // SMTP_USER=postmaster@mg.yourdomain.com
    // SMTP_PASS=mailgun-smtp-password
    const SMTP_HOST = Deno.env.get("SMTP_HOST") || "smtp.mailgun.org";
    const SMTP_PORT = Deno.env.get("SMTP_PORT") || "465";
    const SMTP_USER = Deno.env.get("SMTP_USER") || "";
    const SMTP_PASS = Deno.env.get("SMTP_PASS") || "";

    if (!SMTP_USER || !SMTP_PASS) {
      return new Response(
        JSON.stringify({ error: "SMTP credentials not configured (SMTP_USER/SMTP_PASS)" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Correct TLS behavior:
    // - 587 => STARTTLS
    // - 465 => TLS (implicit)
    const port = parseInt(SMTP_PORT, 10);
    const is465 = port === 465;
    const is587 = port === 587;

    const client = new SMTPClient({
      connection: {
        hostname: SMTP_HOST,
        port: port,
        tls: is465,           // Use TLS for port 465
        startTLS: is587,       // Use STARTTLS for port 587
        auth: { username: SMTP_USER, password: SMTP_PASS },
      },
    });

    await client.send({
      from,                  // e.g. "RestNest <restnest@mg.hostylus.com>"
      to,                    // "user@example.com" or ["a@x.com","b@y.com"]
      subject,
      html: minifiedHtml,    // HTML body
      content: minifiedHtml,
    });

    await client.close();

    return new Response(
      JSON.stringify({ success: true, message: "Email sent via Mailgun SMTP" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error: any) {
    console.error("Error sending email:", error);
    return new Response(
      JSON.stringify({ error: error?.message || String(error) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
