import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

interface ActivityRow {
  id: number;
  title: string;
  description: string | null;
  activity_date: string;
  start_time: string;
  location_name: string | null;
  status: string;
  reminder_h1_sent_at: string | null;
}

interface MemberRow {
  email: string;
  full_name: string;
}

function getJakartaTomorrowDateString(): string {
  const now = new Date();
  const jakartaNow = new Date(
    now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })
  );
  jakartaNow.setDate(jakartaNow.getDate() + 1);
  const year = jakartaNow.getFullYear();
  const month = String(jakartaNow.getMonth() + 1).padStart(2, "0");
  const day = String(jakartaNow.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDateIndonesian(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const cronSecret = Deno.env.get("REMINDER_CRON_SECRET") ?? "";
    const resendApiKey = Deno.env.get("RESEND_API_KEY") ?? "";
    const fromEmail =
      Deno.env.get("RESEND_FROM_EMAIL") ??
      "Admin Siloka Dharma Wanita <onboarding@resend.dev>";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ ok: false, error: "Supabase env belum lengkap." }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Authorize either via x-cron-secret (for pg_cron) or Admin JWT (for manual trigger)
    const reqCronSecret = req.headers.get("x-cron-secret") ?? "";
    const reqPgCron = req.headers.get("x-pg-cron") ?? "";
    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    let authorized = false;
    if (cronSecret && reqCronSecret === cronSecret) {
      authorized = true;
    } else if (!cronSecret && reqPgCron === "siloka-daily-h1") {
      authorized = true;
    } else if (token) {
      const { data: userData, error: userErr } =
        await supabaseAdmin.auth.getUser(token);
      if (!userErr && userData.user) {
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("role, is_active")
          .eq("id", userData.user.id)
          .maybeSingle();
        if (profile?.role === "admin" && profile?.is_active) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: "Akses ditolak. Hanya Admin atau jadwal sistem yang diizinkan.",
        }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!resendApiKey) {
      return new Response(
        JSON.stringify({
          ok: false,
          error:
            "RESEND_API_KEY belum diatur di Supabase Edge Function Secrets.",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    let requestedActivityId: number | null = null;
    try {
      const body = await req.json();
      if (body && typeof body.activityId === "number") {
        requestedActivityId = body.activityId;
      }
    } catch {
      // Empty body is fine (scheduled daily run)
    }

    const tomorrowDate = getJakartaTomorrowDateString();

    let actQuery = supabaseAdmin
      .from("activities")
      .select(
        "id, title, description, activity_date, start_time, location_name, status, reminder_h1_sent_at"
      )
      .neq("status", "cancelled");

    if (requestedActivityId !== null) {
      actQuery = actQuery.eq("id", requestedActivityId);
    } else {
      actQuery = actQuery
        .eq("activity_date", tomorrowDate)
        .is("reminder_h1_sent_at", null);
    }

    const { data: activities, error: actErr } = await actQuery;
    if (actErr) throw actErr;

    const targetActivities = (activities as ActivityRow[] | null) ?? [];
    if (targetActivities.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          sentEvents: 0,
          sentEmails: 0,
          message: `Tidak ada agenda untuk besok (${tomorrowDate}) yang perlu dikirim pengingat.`,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const { data: members, error: memErr } = await supabaseAdmin
      .from("profiles")
      .select("email, full_name")
      .eq("role", "anggota")
      .eq("is_active", true);

    if (memErr) throw memErr;

    const validMembers = ((members as MemberRow[] | null) ?? []).filter(
      (m) => m.email && m.email.includes("@")
    );

    if (validMembers.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          sentEvents: 0,
          sentEmails: 0,
          message: "Tidak ada anggota aktif dengan alamat email.",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    let totalEmailsSent = 0;
    const processedActivityIds: number[] = [];

    for (const act of targetActivities) {
      const formattedDate = formatDateIndonesian(act.activity_date);
      const timeLabel = `${act.start_time.slice(0, 5)} WIB`;
      const locationLabel = act.location_name || "Lokasi Dharma Wanita";
      const subject = `Pengingat Acara Besok: ${act.title} (${formattedDate})`;

      // Send via Resend batch API (max 100 emails per request)
      const emailPayloads = validMembers.map((member) => ({
        from: fromEmail,
        to: [member.email],
        subject,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background: #f8fafc; color: #0f172a;">
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px;">
              <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; color: #0891b2; text-transform: uppercase; letter-spacing: 0.05em;">
                Pengingat Agenda Dharma Wanita (H-1)
              </p>
              <h2 style="margin: 0 0 12px; font-size: 18px; color: #0f172a;">
                ${escapeHtml(act.title)}
              </h2>
              <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #334155;">
                Halo <strong>${escapeHtml(member.full_name)}</strong>,<br/>
                Admin Siloka mengingatkan bahwa besok terdapat agenda kegiatan yang perlu dihadiri:
              </p>
              <div style="background: #f1f5f9; border-radius: 12px; padding: 14px 16px; font-size: 13px; line-height: 1.7; color: #1e293b;">
                <div><strong>Tanggal:</strong> ${escapeHtml(formattedDate)}</div>
                <div><strong>Jam Mulai:</strong> ${escapeHtml(timeLabel)}</div>
                <div><strong>Lokasi:</strong> ${escapeHtml(locationLabel)}</div>
                ${
                  act.description
                    ? `<div><strong>Catatan:</strong> ${escapeHtml(act.description)}</div>`
                    : ""
                }
              </div>
              <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">
                Jangan lupa melakukan presensi melalui aplikasi <strong>SILOKA</strong> saat tiba di lokasi acara.
              </p>
            </div>
            <p style="margin: 12px 0 0; text-align: center; font-size: 11px; color: #94a3b8;">
              Pesan otomatis dari Admin Siloka · Dharma Wanita
            </p>
          </div>
        `,
      }));

      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(emailPayloads),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Resend API error (${res.status}): ${errText}`);
      }

      totalEmailsSent += emailPayloads.length;
      processedActivityIds.push(act.id);
    }

    if (processedActivityIds.length > 0) {
      await supabaseAdmin
        .from("activities")
        .update({ reminder_h1_sent_at: new Date().toISOString() })
        .in("id", processedActivityIds);
    }

    return new Response(
      JSON.stringify({
        ok: true,
        sentEvents: processedActivityIds.length,
        sentEmails: totalEmailsSent,
        message: `Berhasil mengirim ${totalEmailsSent} email pengingat untuk ${processedActivityIds.length} acara.`,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengirim pengingat email.";
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
