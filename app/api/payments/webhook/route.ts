
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument, StandardFonts } from "pdf-lib";

type RazorpayEntity = {
    id?: string;
    amount?: number;
    amount_paid?: number;
    currency?: string;
    created_at?: number;
    status?: string;
};

type Registration = {
    id: string;
    name: string;
    email: string;
    phone: string;
    event_type: "offline" | "online";
    amount: number;
    razorpay_payment_link_id: string;
    razorpay_payment_id: string | null;
    payment_status: string;
    paid_at: string | null;
    whatsapp_opt_in: boolean;
    whatsapp_status: string;
    receipt_email_status: string;
};

type WhatsAppResult = {
    messageId: string | null;
};

function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (char) => {
        const entities: Record<string, string> = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        };

        return entities[char];
    });
}

function pdfText(value: string): string {
    return value.normalize("NFKD").replace(/[^\x20-\x7E]/g, "");
}

function formatINR(amountPaise: number): string {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amountPaise / 100);
}

function formatPaymentDate(timestamp: number): string {
    return new Date(timestamp * 1000).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function formatWhatsAppPhone(phoneNumber: string): string {
    let phone = phoneNumber.replace(/\D/g, "");

    if (phone.startsWith("0")) {
        phone = phone.slice(1);
    }

    if (phone.length === 10) {
        phone = `91${phone}`;
    }

    if (!/^\d{10,15}$/.test(phone)) {
        throw new Error("Invalid WhatsApp recipient phone number.");
    }

    return phone;
}

function getEventDetails(eventType: "offline" | "online") {
    if (eventType === "offline") {
        return {
            title: process.env.OFFLINE_EVENT_TITLE || "Offline Eshwari Kriya",
            date: "4–6 January 2027",
            time: "10:00 AM – 12:30 PM",
            venue: "I and You Being Together Foundation Administrative Office, Bengaluru",
            mode: "Offline",
            mapLink: "https://maps.app.goo.gl/99HBaWzGdqu9iC5g6",
        };
    }

    return {
        title: process.env.ONLINE_EVENT_TITLE || "Online Eshwari Kriya",
        date: "8–10 January 2027",
        time: "Online sessions",
        venue: "Online",
        mode: "Online",
        mapLink: null,
    };
}


async function sendWhatsAppNotification(details: {
    phone: string;
    customerName: string;
    eventType: "offline" | "online";
}): Promise<WhatsAppResult> {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION;

    const templateName =
        details.eventType === "offline"
            ? process.env.WHATSAPP_OFFLINE_SUCCESS_TEMPLATE
            : process.env.WHATSAPP_ONLINE_SUCCESS_TEMPLATE;

    const language =
        process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en";

    if (!phoneNumberId || !accessToken || !apiVersion || !templateName) {
        throw new Error("Missing WhatsApp environment variables.");
    }

    const phone = formatWhatsAppPhone(details.phone);

    const response = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: phone,
                type: "template",
                template: {
                    name: templateName,
                    language: { code: language },
                    components: [
                        {
                            type: "body",
                            parameters: [
                                {
                                    type: "text",
                                    text: details.customerName,
                                },
                            ],
                        },
                    ],
                },
            }),
            cache: "no-store",
        }
    );

    const result = await response.json();

    if (!response.ok) {
        console.error("Meta WhatsApp API error:", result);
        throw new Error(
            result.error?.message || "WhatsApp notification failed."
        );
    }

    return {
        messageId: result.messages?.[0]?.id ?? null,
    };
}


async function createReceiptPdf(details: {
    name: string;
    email: string;
    phone: string;
    amount: string;
    paymentId: string;
    paymentLinkId: string;
    paymentDate: string;
    eventTitle: string;
    eventDate: string;
    eventTime: string;
    eventVenue: string;
}) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);

    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    const left = 55;
    let y = 770;

    page.drawText("ESH WARI KRIYA".replace(" ", ""), {
        x: left,
        y,
        size: 24,
        font: bold,
    });

    y -= 32;

    page.drawText("PAYMENT RECEIPT", {
        x: left,
        y,
        size: 17,
        font: bold,
    });

    y -= 35;

    page.drawText("Thank you for your payment.", {
        x: left,
        y,
        size: 12,
        font: regular,
    });

    y -= 45;

    const rows: [string, string][] = [
        ["Customer name", details.name],
        ["Email", details.email],
        ["Phone", details.phone],
        ["Amount paid", details.amount],
        ["Payment ID", details.paymentId],
        ["Payment Link ID", details.paymentLinkId],
        ["Payment date", details.paymentDate],
        ["Event", details.eventTitle],
        ["Event date", details.eventDate],
        ["Event time", details.eventTime],
        ["Mode", details.eventVenue],
        ["Payment status", "PAID"],
    ];

    for (const [label, value] of rows) {
        page.drawText(pdfText(label), {
            x: left,
            y,
            size: 9,
            font: bold,
        });

        page.drawText(pdfText(value).slice(0, 90), {
            x: 190,
            y,
            size: 9,
            font: regular,
        });

        y -= 25;
    }

    y -= 20;

    page.drawText(
        "This receipt confirms the payment recorded for your",
        {
            x: left,
            y,
            size: 10,
            font: regular,
        }
    );

    y -= 16;

    page.drawText(
        "Eshwari Kriya registration. Please keep it for your records.",
        {
            x: left,
            y,
            size: 10,
            font: regular,
        }
    );

    y -= 40;

    page.drawText(
        "This is a payment receipt, not a GST tax invoice.",
        {
            x: left,
            y,
            size: 9,
            font: regular,
        }
    );

    return Buffer.from(await pdf.save());
}

function createConfirmationEmail(details: {
    customerName: string;
    email: string;
    phone: string;
    eventTitle: string;
    eventDate: string;
    eventTime: string;
    eventVenue: string;
    amount: string;
    paymentId: string;
    paymentDate: string;
    eventType: "offline" | "online";
    mapLink: string | null;
}) {
    const {
        customerName,
        email,
        phone,
        eventTitle,
        eventDate,
        eventTime,
        eventVenue,
        amount,
        paymentId,
        paymentDate,
        eventType,
        mapLink,
    } = details;

    return `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:22px;background:#faf6ef;color:#222;border-radius:10px;line-height:1.6;">

  <h2 style="color:#b45309;margin-bottom:10px;">
    Jai Gurudev 
  </h2>
  <p>Dear ${escapeHtml(customerName)},</p>

  <p>
    Thank you for registering for
    <strong>${escapeHtml(eventTitle)}</strong>.
  </p>

  <div style="padding:16px;background:#fff;border:1px solid #e5e0d9;border-radius:8px;margin:20px 0;">
    <h2 style="color:#15803d;margin:0 0 10px;">
      Payment Confirmed!
    </h2>

    <p>Your registration payment has been successfully received.</p>

    <hr style="border:none;border-top:1px solid #e5e0d9;margin:14px 0;">

    <p><strong>Amount Paid:</strong> ${escapeHtml(amount)}</p>
    <p style="word-break:break-word;"><strong>Payment ID:</strong> ${escapeHtml(paymentId)}</p>
    <p><strong>Payment Date:</strong> ${escapeHtml(paymentDate)}</p>
    <p><strong>Status:</strong> <span style="color:#15803d;font-weight:bold;">PAID</span></p>

    <p style="font-size:13px;color:#555;">
      Your payment receipt is attached to this email as a PDF.
    </p>
  </div>

  <h3 style="color:#b45309;margin:18px 0 8px;">Event Details</h3>

  <p><strong>Event:</strong> ${escapeHtml(eventTitle)}</p>
  <p><strong>Date:</strong> ${escapeHtml(eventDate)}</p>
  <p><strong>Time:</strong> ${escapeHtml(eventTime)}</p>
  <p><strong>Mode / Venue:</strong> ${escapeHtml(eventVenue)}</p>
  ${eventType === "offline" && mapLink
            ? `
        <p>
            <strong>Venue Map:</strong>
            <a href="${escapeHtml(mapLink)}" target="_blank" rel="noopener noreferrer">
                View Google Maps Location
            </a>
        </p>
        `
            : `
        <p>
            The Zoom link and further instructions will be shared shortly.
        </p>
        `
        }

  <hr style="border:none;border-top:1px solid #e5e0d9;margin:18px 0;">

  <h3 style="color:#b45309;margin-bottom:10px;">Registration Details</h3>

  <p style="font-size:14px;line-height:1.8;">
    <strong>Full Name:</strong> ${escapeHtml(customerName)}<br>
    <strong>Email:</strong> ${escapeHtml(email)}<br>
    <strong>Phone:</strong> ${escapeHtml(phone)}
  </p>

  <p>
    We look forward to welcoming you to Eshwari Kriya.
  </p>

  <p style="margin-top:16px;color:#444;">
    With warm regards,<br>
    <strong>Team I &amp; You Being Together Foundation</strong>
  </p>

  <p style="margin-top:16px;color:#444;font-weight:bold;">
    Jai Gurudev
  </p>

</div>
`;
}

function jsonResponse(
    body: Record<string, unknown>,
    status = 200
) {
    return NextResponse.json(body, { status });
}

export async function POST(request: Request) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL;
    const adminEmail =
        process.env.ESHWARIKRIYA_ADMIN_EMAIL;

    if (!webhookSecret || !supabaseUrl || !serviceKey) {
        console.error("Missing webhook/Supabase environment variables.");

        return jsonResponse(
            { error: "Server configuration error" },
            500
        );
    }

    // 1. Verify Razorpay signature using the exact raw body.
    const rawBody = await request.text();

    const signature = request.headers.get(
        "x-razorpay-signature"
    );

    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
        return jsonResponse(
            { error: "Missing or invalid signature" },
            400
        );
    }

    const expectedSignature = createHmac(
        "sha256",
        webhookSecret
    )
        .update(rawBody)
        .digest("hex");

    const received = Buffer.from(signature, "hex");
    const expected = Buffer.from(expectedSignature, "hex");

    if (
        received.length !== expected.length ||
        !timingSafeEqual(received, expected)
    ) {
        return jsonResponse(
            { error: "Invalid signature" },
            400
        );
    }

    // 2. Parse the Razorpay event.
    let event: any;

    try {
        event = JSON.parse(rawBody);
    } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
    }

    // Ignore other events.
    if (event.event !== "payment_link.paid") {
        return jsonResponse({
            received: true,
            ignored: true,
            event: event.event,
        });
    }

    const paymentLink = event.payload?.payment_link?.entity as
        | RazorpayEntity
        | undefined;

    const payment = event.payload?.payment?.entity as
        | RazorpayEntity
        | undefined;

    if (!paymentLink?.id) {
        return jsonResponse(
            { error: "Missing payment link ID" },
            400
        );
    }

    if (!payment?.id) {
        console.error(
            "Payment ID missing from payment_link.paid event.",
            paymentLink.id
        );

        return jsonResponse(
            { error: "Missing payment ID" },
            500
        );
    }

    // 3. Validate the payment amount and currency.
    const amountPaise = Number(
        paymentLink.amount_paid ?? payment.amount
    );

    if (
        !Number.isSafeInteger(amountPaise) ||
        amountPaise <= 0
    ) {
        console.error("Invalid payment amount.", {
            paymentLinkId: paymentLink.id,
            amountPaise,
        });

        return jsonResponse(
            { error: "Invalid payment amount" },
            500
        );
    }

    const currency =
        payment.currency || paymentLink.currency;

    if (currency !== "INR") {
        console.error("Unexpected payment currency:", currency);

        return jsonResponse(
            { error: "Unexpected payment currency" },
            400
        );
    }

    const supabase = createClient(
        supabaseUrl,
        serviceKey,
        {
            auth: {
                autoRefreshToken: false,
                persistSession: false,
            },
        }
    );

    try {
        // 4. Find the Eshwari registration.
        const { data: registration, error: findError } =
            await supabase
                .from("eshwarikriya_event_registrations")
                .select(`
          id,
          name,
          email,
          phone,
          event_type,
          amount,
          razorpay_payment_link_id,
          razorpay_payment_id,
          payment_status,
          paid_at,
          whatsapp_opt_in,
          whatsapp_status,
          receipt_email_status
        `)
                .eq("razorpay_payment_link_id", paymentLink.id)
                .maybeSingle<Registration>();

        if (findError) {
            console.error("Eshwari registration lookup failed:", findError);

            return jsonResponse(
                { error: "Database lookup failed" },
                500
            );
        }

        if (!registration) {
            console.error(
                "No Eshwari registration matches payment link:",
                paymentLink.id
            );

            return jsonResponse(
                { error: "Registration not found" },
                500
            );
        }

        // 5. Never accept a payment for a different stored amount.
        if (registration.amount !== amountPaise) {
            console.error("Payment amount mismatch.", {
                registrationId: registration.id,
                expectedAmount: registration.amount,
                receivedAmount: amountPaise,
                paymentLinkId: paymentLink.id,
            });

            return jsonResponse(
                { error: "Payment amount does not match registration" },
                400
            );
        }

        if (registration.event_type !== "offline" &&
            registration.event_type !== "online") {
            return jsonResponse(
                { error: "Invalid registration event type" },
                500
            );
        }

        // 6. Save payment BEFORE attempting any notifications.
        // This is safe to run again for duplicate webhook deliveries.
        const paidAt =
            registration.paid_at ||
            new Date().toISOString();

        const { error: paymentUpdateError } = await supabase
            .from("eshwarikriya_event_registrations")
            .update({
                payment_status: "paid",
                razorpay_payment_id: payment.id,
                paid_at: paidAt,
            })
            .eq("id", registration.id)
            .eq("razorpay_payment_link_id", paymentLink.id);

        if (paymentUpdateError) {
            console.error(
                "Eshwari payment status update failed:",
                paymentUpdateError
            );

            return jsonResponse(
                { error: "Payment status update failed" },
                500
            );
        }

        console.log(
            "Eshwari payment confirmed:",
            registration.id,
            payment.id
        );

        // From this point onwards, notification errors must not
        // reverse or change the paid status.

        const now = new Date();
        const staleBefore = new Date(
            now.getTime() - 10 * 60 * 1000
        ).toISOString();

        let whatsappResult:
            | "not_requested"
            | "accepted"
            | "failed"
            | "already_processed"
            | "claim_error" = "not_requested";

        // 7. WhatsApp: send only when explicit opt-in is true.
        if (registration.whatsapp_opt_in === true) {
            try {
                const { data: whatsappClaim, error: claimError } =
                    await supabase
                        .from("eshwarikriya_event_registrations")
                        .update({
                            whatsapp_status: "sending",
                            whatsapp_claimed_at: now.toISOString(),
                        })
                        .eq("id", registration.id)
                        .or(
                            [
                                "whatsapp_status.eq.pending",
                                "whatsapp_status.eq.failed",
                                `and(whatsapp_status.eq.sending,whatsapp_claimed_at.lt.${staleBefore})`,
                            ].join(",")
                        )
                        .select("id")
                        .maybeSingle();

                if (claimError) {
                    console.error("WhatsApp claim failed:", claimError);
                    whatsappResult = "claim_error";
                } else if (!whatsappClaim) {
                    whatsappResult = "already_processed";
                } else {
                    try {
                        const result = await sendWhatsAppNotification({
                            phone: registration.phone,
                            customerName: registration.name || "Customer",
                            eventType: registration.event_type,
                        });

                        const { error: whatsappUpdateError } =
                            await supabase
                                .from("eshwarikriya_event_registrations")
                                .update({
                                    whatsapp_status: "accepted",
                                    whatsapp_sent_at: new Date().toISOString(),
                                    whatsapp_claimed_at: null,
                                    whatsapp_message_id: result.messageId,
                                })
                                .eq("id", registration.id)
                                .eq("whatsapp_status", "sending");

                        if (whatsappUpdateError) {
                            console.error(
                                "WhatsApp accepted but DB update failed:",
                                whatsappUpdateError
                            );
                        }

                        whatsappResult = "accepted";
                    } catch (error) {
                        console.error("WhatsApp notification failed:", error);

                        const { error: failedUpdateError } =
                            await supabase
                                .from("eshwarikriya_event_registrations")
                                .update({
                                    whatsapp_status: "failed",
                                    whatsapp_claimed_at: null,
                                })
                                .eq("id", registration.id)
                                .eq("whatsapp_status", "sending");

                        if (failedUpdateError) {
                            console.error(
                                "WhatsApp failure status update failed:",
                                failedUpdateError
                            );
                        }

                        whatsappResult = "failed";
                    }
                }
            } catch (error) {
                console.error("WhatsApp processing error:", error);
                whatsappResult = "claim_error";
            }
        }

        // 8. Claim receipt email independently.
        let receiptEmailResult:
            | "sent"
            | "failed"
            | "already_processed"
            | "claim_error" = "already_processed";

        try {
            const { data: emailClaim, error: emailClaimError } =
                await supabase
                    .from("eshwarikriya_event_registrations")
                    .update({
                        receipt_email_status: "sending",
                        receipt_email_claimed_at: new Date().toISOString(),
                    })
                    .eq("id", registration.id)
                    .or(
                        [
                            "receipt_email_status.eq.pending",
                            "receipt_email_status.eq.failed",
                            `and(receipt_email_status.eq.sending,receipt_email_claimed_at.lt.${staleBefore})`,
                        ].join(",")
                    )
                    .select("id")
                    .maybeSingle();

            if (emailClaimError) {
                console.error(
                    "Receipt email claim failed:",
                    emailClaimError
                );

                receiptEmailResult = "claim_error";
            } else if (emailClaim) {
                try {
                    if (!resendApiKey || !fromEmail) {
                        throw new Error(
                            "Resend environment variables are missing."
                        );
                    }

                    if (!registration.email) {
                        throw new Error(
                            "Customer email is missing."
                        );
                    }

                    const amount = formatINR(amountPaise);

                    const timestamp =
                        payment.created_at ??
                        event.created_at ??
                        Math.floor(Date.now() / 1000);

                    const paymentDate = formatPaymentDate(timestamp);
                    const eventDetails = getEventDetails(
                        registration.event_type
                    );

                    const customerName = registration.name || "Customer";
                    const phone = registration.phone || "Not specified";

                    const pdfBytes = await createReceiptPdf({
                        name: customerName,
                        email: registration.email,
                        phone,
                        amount,
                        paymentId: payment.id,
                        paymentLinkId: paymentLink.id,
                        paymentDate,
                        eventTitle: eventDetails.title,
                        eventDate: eventDetails.date,
                        eventTime: eventDetails.time,
                        eventVenue: eventDetails.venue,
                    });

                    const html = createConfirmationEmail({
                        customerName,
                        email: registration.email,
                        phone,
                        eventTitle: eventDetails.title,
                        eventDate: eventDetails.date,
                        eventTime: eventDetails.time,
                        eventVenue: eventDetails.venue,
                        amount,
                        paymentId: payment.id,
                        paymentDate,
                        eventType: registration.event_type,
                        mapLink: eventDetails.mapLink,
                    });

                    const emailPayload: Record<string, unknown> = {
                        from: fromEmail,
                        to: [registration.email],
                        subject: `${eventDetails.title} | Payment Confirmed`,
                        html,
                        attachments: [
                            {
                                filename: `Eshwari-Kriya-Receipt-${payment.id}.pdf`,
                                content: pdfBytes.toString("base64"),
                            },
                        ],
                    };

                    if (adminEmail) {
                        emailPayload.bcc = [adminEmail];
                    }

                    const emailResponse = await fetch(
                        "https://api.resend.com/emails",
                        {
                            method: "POST",
                            headers: {
                                Authorization: `Bearer ${resendApiKey}`,
                                "Content-Type": "application/json",
                                "Idempotency-Key": `eshwari-receipt-${paymentLink.id}`,
                            },
                            body: JSON.stringify(emailPayload),
                            cache: "no-store",
                        }
                    );

                    const emailResult = await emailResponse.json();

                    if (!emailResponse.ok) {
                        console.error("Resend API error:", emailResult);

                        throw new Error(
                            emailResult.message ||
                            "Resend failed to send the receipt."
                        );
                    }

                    const { error: sentUpdateError } = await supabase
                        .from("eshwarikriya_event_registrations")
                        .update({
                            receipt_email_status: "sent",
                            receipt_email_sent_at: new Date().toISOString(),
                            receipt_email_claimed_at: null,
                        })
                        .eq("id", registration.id)
                        .eq("receipt_email_status", "sending");

                    if (sentUpdateError) {
                        console.error(
                            "Receipt accepted but status update failed:",
                            sentUpdateError
                        );
                    }

                    receiptEmailResult = "sent";
                } catch (emailError) {
                    console.error(
                        "Eshwari receipt email failed:",
                        emailError
                    );

                    const { error: failedUpdateError } = await supabase
                        .from("eshwarikriya_event_registrations")
                        .update({
                            receipt_email_status: "failed",
                            receipt_email_claimed_at: null,
                        })
                        .eq("id", registration.id)
                        .eq("receipt_email_status", "sending");

                    if (failedUpdateError) {
                        console.error(
                            "Receipt email failure status update failed:",
                            failedUpdateError
                        );
                    }

                    receiptEmailResult = "failed";
                }
            } else {
                receiptEmailResult = "already_processed";
            }
        } catch (error) {
            console.error("Receipt email processing error:", error);
            receiptEmailResult = "claim_error";
        }

        // Payment is already saved as PAID.
        // Return success even if notifications fail.
        return jsonResponse({
            received: true,
            paymentStatus: "paid",
            registrationId: registration.id,
            paymentId: payment.id,
            whatsapp: whatsappResult,
            receiptEmail: receiptEmailResult,
        });
    } catch (error) {
        console.error("Eshwari webhook processing error:", error);

        return jsonResponse(
            { error: "Webhook processing failed" },
            500
        );
    }
}
