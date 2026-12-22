import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret, x-pg-cron",
};

interface ActivityRow {
  id: number;
  title: string;
  description: string | null;
  activity_date: string;
  start_time: string;
  end_time: string | null;
  location_name: string | null;
  status: string;
  reminder_h1_sent_at: string | null;
}

interface MemberRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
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

function formatTimeRange(act: ActivityRow): string {
  const start = act.start_time.slice(0, 5);
  if (act.end_time && act.end_time > act.start_time) {
    return `${start} - ${act.end_time.slice(0, 5)} WIB`;
  }
  return `${start} WIB`;
}

function normalizePhoneWA(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9) return null;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("62")) return digits;
  return `62${digits}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const APP_URL =
  Deno.env.get("SILOKA_APP_URL") ?? "https://siloka.vercel.app";

function buildReminderHtml(act: ActivityRow, memberName: string): string {
  const formattedDate = formatDateIndonesian(act.activity_date);
  const timeLabel = formatTimeRange(act);
  const locationLabel = act.location_name || "Lokasi Dharma Wanita";

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background: #f8fafc; color: #0f172a;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px;">
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; color: #0891b2; text-transform: uppercase; letter-spacing: 0.05em;">
          Pengingat Agenda Dharma Wanita (H-1)
        </p>
        <h2 style="margin: 0 0 12px; font-size: 18px; color: #0f172a;">
          ${escapeHtml(act.title)}
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #334155;">
          Halo <strong>${escapeHtml(memberName)}</strong>,<br/>
          Admin Siloka mengingatkan bahwa besok terdapat agenda kegiatan yang perlu dihadiri:
        </p>
        <div style="background: #f1f5f9; border-radius: 12px; padding: 14px 16px; font-size: 13px; line-height: 1.7; color: #1e293b;">
          <div><strong>Tanggal:</strong> ${escapeHtml(formattedDate)}</div>
          <div><strong>Jam Presensi:</strong> ${escapeHtml(timeLabel)}</div>
          <div><strong>Lokasi:</strong> ${escapeHtml(locationLabel)}</div>
          ${
            act.description
              ? `<div><strong>Catatan:</strong> ${escapeHtml(act.description)}</div>`
              : ""
          }
        </div>
        <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">
          Jangan lupa melakukan presensi melalui aplikasi <strong>SILOKA</strong> sesuai jam yang ditentukan:
        </p>
        <p style="margin: 10px 0 0; font-size: 13px;">
          <a href="${APP_URL}" style="color: #0891b2; font-weight: 700; text-decoration: none;">${APP_URL}</a>
        </p>
      </div>
      <p style="margin: 12px 0 0; text-align: center; font-size: 11px; color: #94a3b8;">
        Pesan otomatis dari Admin Siloka · Dharma Wanita
      </p>
    </div>
  `;
}

function buildWhatsAppMessage(act: ActivityRow, memberName: string): string {
  const formattedDate = formatDateIndonesian(act.activity_date);
  const timeLabel = formatTimeRange(act);
  const locationLabel = act.location_name || "Lokasi Dharma Wanita";
  const noteLine = act.description ? `\nCatatan: ${act.description}` : "";

  return `*PENGINGAT AGENDA DHARMA WANITA (H-1)*\n\nHalo *${memberName}*,\nBesok terdapat agenda kegiatan:\n\n*${act.title}*\nTanggal: ${formattedDate}\nJam Presensi: ${timeLabel}\nLokasi: ${locationLabel}${noteLine}\n\nJangan lupa melakukan presensi melalui aplikasi *SILOKA*:\n${APP_URL}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const cronSecret = Deno.env.get("REMINDER_CRON_SECRET") ?? "";

    // Gmail SMTP secrets
    const smtpHost = Deno.env.get("SMTP_HOST") ?? "smtp.gmail.com";
    const smtpPort = Number(Deno.env.get("SMTP_PORT") ?? "465");
    const smtpUser = Deno.env.get("SMTP_USER") ?? "";
    const smtpPass = Deno.env.get("SMTP_PASS") ?? "";
    const smtpFromName =
      Deno.env.get("SMTP_FROM_NAME") ?? "Admin Siloka Dharma Wanita";

    // Optional WhatsApp Gateway (Fonnte) secret
    const fonnteToken = Deno.env.get("FONNTE_TOKEN") ?? "";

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

    let requestedActivityId: number | null = null;
    let targetUserId: string | null = null;
    try {
      const body = await req.json();
      if (body && typeof body.activityId === "number") {
        requestedActivityId = body.activityId;
      }
      if (body && typeof body.targetUserId === "string" && body.targetUserId.trim()) {
        targetUserId = body.targetUserId.trim();
      }
    } catch {
      // Empty body is fine (scheduled daily run)
    }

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
        } else if (
          targetUserId &&
          targetUserId === userData.user.id &&
          profile?.is_active
        ) {
          // Newly registered member or member who just added WA number can trigger H-1 catch-up for themselves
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

    const hasEmail = Boolean(smtpUser && smtpPass);
    const hasWhatsApp = Boolean(fonnteToken);

    if (!hasEmail && !hasWhatsApp) {
      return new Response(
        JSON.stringify({
          ok: false,
          error:
            "SMTP_USER / SMTP_PASS (Gmail) atau FONNTE_TOKEN (WhatsApp) belum diatur di Supabase Edge Function Secrets.",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const tomorrowDate = getJakartaTomorrowDateString();

    let actQuery = supabaseAdmin
      .from("activities")
      .select(
        "id, title, description, activity_date, start_time, end_time, location_name, status, reminder_h1_sent_at"
      )
      .neq("status", "cancelled");

    if (targetUserId !== null) {
      actQuery = actQuery.eq("activity_date", tomorrowDate);
    } else if (requestedActivityId !== null) {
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
          sentWhatsApp: 0,
          message: `Tidak ada agenda untuk besok (${tomorrowDate}) yang perlu dikirim pengingat.`,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    let memQuery = supabaseAdmin
      .from("profiles")
      .select("id, email, full_name, phone")
      .eq("role", "anggota")
      .eq("is_active", true);

    if (targetUserId !== null) {
      memQuery = memQuery.eq("id", targetUserId);
    }

    const { data: members, error: memErr } = await memQuery;
    if (memErr) throw memErr;

    const activeMembers = (members as MemberRow[] | null) ?? [];
    if (activeMembers.length === 0) {
      return new Response(
        JSON.stringify({
          ok: true,
          sentEvents: 0,
          sentEmails: 0,
          sentWhatsApp: 0,
          message: "Tidak ada anggota aktif untuk dikirimi pengingat.",
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Load existing delivery logs to avoid sending duplicates to the same member
    const activityIds = targetActivities.map((a) => a.id);
    const { data: existingLogs } = await supabaseAdmin
      .from("activity_reminder_logs")
      .select("activity_id, user_id")
      .in("activity_id", activityIds);

    const sentPairSet = new Set(
      ((existingLogs as { activity_id: number; user_id: string }[] | null) ??
        []).map((l) => `${l.activity_id}:${l.user_id}`)
    );

    const transporter = hasEmail
      ? nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        })
      : null;

    let totalEmailsSent = 0;
    let totalWaSent = 0;
    let failedCount = 0;
    const processedActivityIds: number[] = [];
    const newLogRows: { activity_id: number; user_id: string }[] = [];

    for (const act of targetActivities) {
      const formattedDate = formatDateIndonesian(act.activity_date);
      const subject = `Pengingat Acara Besok: ${act.title} (${formattedDate})`;
      let actHadFailure = false;

      for (const member of activeMembers) {
        if (sentPairSet.has(`${act.id}:${member.id}`)) {
          continue;
        }

        let deliveredToMember = false;

        if (transporter && member.email && member.email.includes("@")) {
          try {
            await transporter.sendMail({
              from: `"${smtpFromName}" <${smtpUser}>`,
              to: member.email,
              subject,
              html: buildReminderHtml(act, member.full_name),
            });
            totalEmailsSent += 1;
            deliveredToMember = true;
          } catch (mailErr) {
            actHadFailure = true;
            failedCount += 1;
            console.error(`Email gagal ke ${member.email}:`, mailErr);
          }
        }

        if (hasWhatsApp) {
          const targetWa = normalizePhoneWA(member.phone);
          if (targetWa) {
            try {
              const waRes = await fetch("https://api.fonnte.com/send", {
                method: "POST",
                headers: {
                  Authorization: fonnteToken,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  target: targetWa,
                  message: buildWhatsAppMessage(act, member.full_name),
                }),
              });
              if (waRes.ok) {
                totalWaSent += 1;
                deliveredToMember = true;
              } else {
                actHadFailure = true;
                failedCount += 1;
              }
            } catch (waErr) {
              actHadFailure = true;
              failedCount += 1;
              console.error(`WA gagal ke ${targetWa}:`, waErr);
            }
          }
        }

        if (deliveredToMember) {
          newLogRows.push({ activity_id: act.id, user_id: member.id });
        }
      }

      if (!actHadFailure) {
        processedActivityIds.push(act.id);
      }
    }

    if (newLogRows.length > 0) {
      await supabaseAdmin
        .from("activity_reminder_logs")
        .upsert(newLogRows, { onConflict: "activity_id,user_id" });
    }

    if (targetUserId === null && processedActivityIds.length > 0) {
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
        sentWhatsApp: totalWaSent,
        failedCount,
        message: `Berhasil mengirim pengingat (${totalEmailsSent} Email, ${totalWaSent} WhatsApp) untuk ${processedActivityIds.length} acara.`,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mengirim pengingat.";
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
