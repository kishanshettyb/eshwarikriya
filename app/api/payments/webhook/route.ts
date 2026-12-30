
import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument, StandardFonts } from "pdf-lib";

type RazorpayEntity = {
    id?: string;
    amount?: number;
    amount_paid?: number;
    created_at?: number;
    status?: string;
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

// Convert an Indian 10-digit phone number to WhatsApp international format.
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

// Send the approved WhatsApp template using Meta Cloud API.
async function sendWhatsAppNotification(details: {
    phone: string;
    customerName: string;
}): Promise<WhatsAppResult> {
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
    const language =
        process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en";
    const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION;

    if (
        !phoneNumberId ||
        !accessToken ||
        !templateName ||
        !apiVersion
    ) {
        throw new Error(
            "Missing WhatsApp environment variables."
        );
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
                    language: {
                        code: language,
                    },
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
            result.error?.message ||
            "WhatsApp notification failed."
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
}) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);

    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    const left = 55;
    let y = 770;

    page.drawText("SRIKARI", {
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
        ["Payment status", "PAID"],
    ];

    for (const [label, value] of rows) {
        page.drawText(pdfText(label), {
            x: left,
            y,
            size: 10,
            font: bold,
        });

        page.drawText(pdfText(value).slice(0, 90), {
            x: 190,
            y,
            size: 10,
            font: regular,
        });

        y -= 30;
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
        "Srikari registration. Please keep it for your records.",
        {
            x: left,
            y,
            size: 10,
            font: regular,
        }
    );

    y -= 45;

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
    source: string;
    amount: string;
    paymentId: string;
    paymentDate: string;
}) {
    const {
        customerName,
        email,
        phone,
        source,
        amount,
        paymentId,
        paymentDate,
    } = details;

    return `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:22px;background:#faf6ef;color:#222;border-radius:10px;line-height:1.6;">

  <h2 style="color:#b45309;margin-bottom:10px;">
    Jai Gurudev, ${escapeHtml(customerName)}!
  </h2>

  <p>
    Thank you for registering for the <strong>SRIKARI</strong> event.
    We're happy to have you with us for this joyful and divine gathering.
  </p>

  <div style="padding:16px;background:#fff;border:1px solid #e5e0d9;border-radius:8px;margin:20px 0;">
    <h2 style="color:#15803d;margin:0 0 10px;">Payment Confirmed!</h2>

    <p>Your registration payment has been successfully received.</p>

    <hr style="border:none;border-top:1px solid #e5e0d9;margin:14px 0;">

    <p><strong>Amount Paid:</strong> ${escapeHtml(amount)}</p>
    <p style="word-break:break-word;"><strong>Payment ID:</strong> ${escapeHtml(paymentId)}</p>
    <p><strong>Payment Date:</strong> ${escapeHtml(paymentDate)}</p>
    <p><strong>Status:</strong> <span style="color:#15803d;font-weight:bold;">PAID</span></p>

    <p style="font-size:13px;color:#555;">
      Your payment receipt is attached to this email as a PDF.
      Please keep it for your records.
    </p>
  </div>

  <h3 style="color:#b45309;margin:18px 0 8px;">Event Details</h3>

  <p style="margin:5px 0;"><strong>Date:</strong> 20th December 2026</p>
  <p style="margin:5px 0;"><strong>Time:</strong> 9:00 AM – 1:00 PM <em>(followed by lunch)</em></p>

  <p style="margin:12px 0 4px;"><strong>Venue:</strong></p>

  <p style="margin:0;">
    Telugu Vignana Samithi<br>
    <em>(also known as Sri Krishnadevaraya Kalamandira)</em><br>
    136, Sankey Road, Gayathri Devi Park Extension,<br>
    Kodandarampura, Malleshwaram, Bengaluru – 560003
  </p>

  <p style="margin:12px 0;">
    <strong>Location:</strong>
    <a style="color:#b45309;" href="https://share.google/dsBLnUo9ZmbWlgFRo">
      View on Google Maps
    </a>
  </p>

  <p style="margin:14px 0;">
    Please arrive and be seated by <strong>8:45 AM</strong>
    so that we may begin the program promptly.
  </p>

  <hr style="border:none;border-top:1px solid #e5e0d9;margin:18px 0;">

  <h3 style="color:#b45309;margin-bottom:10px;">Registration Details</h3>

  <p style="font-size:14px;line-height:1.8;">
    <strong>Full Name:</strong> ${escapeHtml(customerName)}<br>
    <strong>Email:</strong> ${escapeHtml(email)}<br>
    <strong>Phone:</strong> ${escapeHtml(phone)}<br>
    <strong>Source:</strong> ${escapeHtml(source)}
  </p>

  <hr style="border:none;border-top:1px solid #e5e0d9;margin:18px 0;">

  <p>
    We look forward to being together in the divine vibrations of
    <strong>SRIKARI</strong>.
  </p>

  <p style="margin-top:12px;">
    <strong>Website:</strong>
    <a style="color:#b45309;" href="https://srikari.org/">www.srikari.org</a>
  </p>

  <p style="margin-top:16px;color:#444;">
    With warm regards,<br>
    <strong>Team I &amp; You Being Together Foundation</strong><br>
    9900022506
  </p>

  <p style="margin-top:16px;color:#444;font-weight:bold;">
    Jai Gurudev
  </p>

</div>
`;
}

export async function POST(request: Request) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL;
    const adminEmail =
        process.env.SRIKARI_ADMIN_EMAIL || "kishanqr@gmail.com";

    if (!webhookSecret || !supabaseUrl || !serviceKey) {
        console.error(
            "Missing webhook/Supabase environment variables."
        );

        return NextResponse.json(
            { error: "Server configuration error" },
            { status: 500 }
        );
    }

    // 1. Verify Razorpay signature using the exact raw request body.updated
    const rawBody = await request.text();
    const signature = request.headers.get(
        "x-razorpay-signature"
    );

    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) {
        return NextResponse.json(
            { error: "Missing or invalid signature" },
            { status: 400 }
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
        return NextResponse.json(
            { error: "Invalid signature" },
            { status: 400 }
        );
    }

    // 2. Parse the Razorpay event.
    let event: any;

    try {
        event = JSON.parse(rawBody);
    } catch {
        return NextResponse.json(
            { error: "Invalid JSON" },
            { status: 400 }
        );
    }

    // Ignore events other than payment_link.paid.
    if (event.event !== "payment_link.paid") {
        return NextResponse.json({ received: true });
    }

    const paymentLink = event.payload?.payment_link?.entity as
        | RazorpayEntity
        | undefined;

    const payment = event.payload?.payment?.entity as
        | RazorpayEntity
        | undefined;

    if (!paymentLink?.id) {
        return NextResponse.json(
            { error: "Missing payment link ID" },
            { status: 400 }
        );
    }

    // 3. Validate payment amount.
    const amountPaise = Number(
        paymentLink.amount_paid ??
        payment?.amount ??
        paymentLink.amount
    );

    if (
        !Number.isSafeInteger(amountPaise) ||
        amountPaise <= 0
    ) {
        console.error(
            "Missing or invalid Razorpay payment amount.",
            {
                paymentLinkId: paymentLink.id,
            }
        );

        return NextResponse.json(
            { error: "Invalid payment amount" },
            { status: 500 }
        );
    }

    const paymentId = payment?.id ?? null;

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
        // 4. Find the registration using the Razorpay payment link ID.
        const { data: lead, error: findError } = await supabase
            .from("leads_srikari")
            .select(`
                id,
                name,
                email,
                phone,
                website_type,
                payment_link_id,
                payment_id,
                payment_status,
                is_paid,
                receipt_email_status
            `)
            .eq("payment_link_id", paymentLink.id)
            .maybeSingle();

        if (findError) {
            console.error(
                "Srikari lead lookup failed:",
                findError
            );

            return NextResponse.json(
                { error: "Database lookup failed" },
                { status: 500 }
            );
        }

        if (!lead) {
            console.error(
                "No registration matches payment link:",
                paymentLink.id
            );

            return NextResponse.json(
                { error: "Registration not found" },
                { status: 500 }
            );
        }

        // 5. Save the confirmed payment BEFORE sending notifications.
        const paymentUpdate: Record<string, unknown> = {
            is_paid: true,
            payment_status: "paid",
            amount: amountPaise,
        };

        if (paymentId) {
            paymentUpdate.payment_id = paymentId;
        }

        const { error: paymentUpdateError } = await supabase
            .from("leads_srikari")
            .update(paymentUpdate)
            .eq("id", lead.id);

        if (paymentUpdateError) {
            console.error(
                "Payment status update failed:",
                paymentUpdateError
            );

            return NextResponse.json(
                { error: "Payment status update failed" },
                { status: 500 }
            );
        }

        // 6. WhatsApp notification.
        // This is independent of the receipt email.
        // A WhatsApp failure will not stop the email process.
        const staleWhatsAppBefore = new Date(
            Date.now() - 10 * 60 * 1000
        ).toISOString();

        const { data: whatsappClaim, error: whatsappClaimError } =
            await supabase
                .from("leads_srikari")
                .update({
                    whatsapp_status: "sending",
                    whatsapp_claimed_at: new Date().toISOString(),
                })
                .eq("id", lead.id)
                .or(
                    [
                        "whatsapp_status.is.null",
                        "whatsapp_status.eq.pending",
                        "whatsapp_status.eq.failed",
                        `and(whatsapp_status.eq.sending,whatsapp_claimed_at.lt.${staleWhatsAppBefore})`,
                    ].join(",")
                )
                .select("id")
                .maybeSingle();

        if (whatsappClaimError) {
            console.error(
                "WhatsApp claim failed:",
                whatsappClaimError
            );
        } else if (whatsappClaim) {
            try {
                if (!lead.phone) {
                    throw new Error(
                        "Customer phone number is missing."
                    );
                }

                const whatsappResult =
                    await sendWhatsAppNotification({
                        phone: lead.phone,
                        customerName: lead.name || "Customer",
                    });

                // Meta accepted the message request.
                // This does not confirm actual delivery to the recipient.
                const { error: whatsappUpdateError } =
                    await supabase
                        .from("leads_srikari")
                        .update({
                            whatsapp_status: "accepted",
                            whatsapp_sent_at: new Date().toISOString(),
                            whatsapp_claimed_at: null,
                            whatsapp_message_id:
                                whatsappResult.messageId,
                        })
                        .eq("id", lead.id)
                        .eq("whatsapp_status", "sending");

                if (whatsappUpdateError) {
                    console.error(
                        "WhatsApp accepted but status update failed:",
                        whatsappUpdateError
                    );
                }
            } catch (whatsappError) {
                console.error(
                    "WhatsApp notification failed:",
                    whatsappError
                );

                const { error: failedWhatsAppUpdateError } =
                    await supabase
                        .from("leads_srikari")
                        .update({
                            whatsapp_status: "failed",
                            whatsapp_claimed_at: null,
                        })
                        .eq("id", lead.id)
                        .eq("whatsapp_status", "sending");

                if (failedWhatsAppUpdateError) {
                    console.error(
                        "Failed to update WhatsApp status:",
                        failedWhatsAppUpdateError
                    );
                }
            }
        }

        // 7. Atomically claim receipt email delivery.
        // Reclaim a stale sending claim after 10 minutes.
        const staleBefore = new Date(
            Date.now() - 10 * 60 * 1000
        ).toISOString();

        const { data: claim, error: claimError } = await supabase
            .from("leads_srikari")
            .update({
                receipt_email_status: "sending",
                receipt_email_claimed_at: new Date().toISOString(),
            })
            .eq("id", lead.id)
            .or(
                [
                    "receipt_email_status.is.null",
                    "receipt_email_status.eq.pending",
                    "receipt_email_status.eq.failed",
                    `and(receipt_email_status.eq.sending,receipt_email_claimed_at.lt.${staleBefore})`,
                ].join(",")
            )
            .select("id")
            .maybeSingle();

        if (claimError) {
            console.error(
                "Receipt email claim failed:",
                claimError
            );

            return NextResponse.json(
                { error: "Receipt email claim failed" },
                { status: 500 }
            );
        }

        if (!claim) {
            // Email was already claimed or sent.
            // Payment and WhatsApp processing have already happened.
            return NextResponse.json({
                received: true,
                paymentStatus: "paid",
                whatsappStatus: "processed",
                receiptSkipped: true,
            });
        }

        // 8. Generate and send receipt email.
        try {
            if (!resendApiKey || !fromEmail) {
                throw new Error(
                    "Resend environment variables are missing."
                );
            }

            if (!lead.email) {
                throw new Error(
                    "Customer email is missing from the registration."
                );
            }

            if (!paymentId) {
                throw new Error(
                    "Payment ID is missing from the Razorpay event."
                );
            }

            const amount = formatINR(amountPaise);

            const timestamp =
                payment?.created_at ??
                event.created_at ??
                Math.floor(Date.now() / 1000);

            const paymentDate = formatPaymentDate(timestamp);
            const customerName = lead.name || "Customer";
            const phone = lead.phone || "Not specified";
            const source = lead.website_type || "Not specified";

            // Generate PDF receipt.
            const pdfBytes = await createReceiptPdf({
                name: customerName,
                email: lead.email,
                phone,
                amount,
                paymentId,
                paymentLinkId: paymentLink.id,
                paymentDate,
            });

            const html = createConfirmationEmail({
                customerName,
                email: lead.email,
                phone,
                source,
                amount,
                paymentId,
                paymentDate,
            });

            // Send confirmation email through Resend.
            const emailResponse = await fetch(
                "https://api.resend.com/emails",
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${resendApiKey}`,
                        "Content-Type": "application/json",
                        "Idempotency-Key": `srikari-receipt-${paymentLink.id}`,
                    },
                    body: JSON.stringify({
                        from: fromEmail,
                        to: [lead.email],
                        bcc: [adminEmail],
                        subject:
                            "SRIKARI Payment Confirmed | Jai Gurudev",
                        html,
                        attachments: [
                            {
                                filename: `Srikari-Payment-Receipt-${paymentId}.pdf`,
                                content: pdfBytes.toString("base64"),
                            },
                        ],
                    }),
                    cache: "no-store",
                }
            );

            const emailResult = await emailResponse.json();

            if (!emailResponse.ok) {
                console.error(
                    "Resend receipt email failed:",
                    emailResult
                );

                throw new Error(
                    "Resend failed to send the receipt."
                );
            }

            // 9. Save email status.
            const { error: sentUpdateError } = await supabase
                .from("leads_srikari")
                .update({
                    receipt_email_status: "sent",
                    receipt_email_sent_at: new Date().toISOString(),
                    receipt_email_claimed_at: null,
                })
                .eq("id", lead.id)
                .eq("receipt_email_status", "sending");

            if (sentUpdateError) {
                console.error(
                    "Email accepted but receipt status update failed:",
                    sentUpdateError
                );

                return NextResponse.json({
                    received: true,
                    paymentStatus: "paid",
                    whatsappStatus: "processed",
                    receiptEmail: "accepted",
                    statusUpdateWarning: true,
                });
            }

            return NextResponse.json({
                received: true,
                paymentStatus: "paid",
                whatsappStatus: "processed",
                receiptEmail: "sent",
                emailId: emailResult.id,
            });
        } catch (emailError) {
            console.error(
                "Srikari receipt processing failed:",
                emailError
            );

            const { error: failedUpdateError } = await supabase
                .from("leads_srikari")
                .update({
                    receipt_email_status: "failed",
                    receipt_email_claimed_at: null,
                })
                .eq("id", lead.id)
                .eq("receipt_email_status", "sending");

            if (failedUpdateError) {
                console.error(
                    "Failed to update receipt email status:",
                    failedUpdateError
                );
            }

            return NextResponse.json(
                {
                    error: "Receipt email failed; webhook retry may be attempted",
                },
                { status: 500 }
            );
        }
    } catch (error) {
        console.error(
            "Srikari webhook processing error:",
            error
        );

        return NextResponse.json(
            { error: "Webhook processing failed" },
            { status: 500 }
        );
    }
}
