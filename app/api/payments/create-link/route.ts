
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase-admin";

const registrationSchema = z.object({
    name: z.string().trim().min(3).max(100),
    email: z.string().trim().email().max(254),
    phone: z
        .string()
        .trim()
        .regex(/^\+?[0-9\s-]{10,16}$/)
        .refine((value) => {
            const digits = value.replace(/\D/g, "");
            return digits.length >= 10 && digits.length <= 15;
        }),
    eventType: z.enum(["offline", "online"]),
    whatsappOptIn: z.boolean().default(false),
});

type RazorpayPaymentLinkResponse = {
    id?: string;
    short_url?: string;
    status?: string;
    error?: {
        code?: string;
        description?: string;
    };
};

function jsonError(message: string, status: number) {
    return NextResponse.json(
        { success: false, message },
        { status }
    );
}

export async function POST(request: NextRequest) {
    let registrationId: string | null = null;

    try {
        // 1. Validate request body
        const body = await request.json();
        const validation = registrationSchema.safeParse(body);

        if (!validation.success) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Please provide valid registration details.",
                    errors: validation.error.flatten().fieldErrors,
                },
                { status: 400 }
            );
        }

        const {
            name,
            email,
            phone,
            eventType,
            whatsappOptIn,
        } = validation.data;

        // 2. Check Razorpay credentials
        const keyId = process.env.RAZORPAY_KEY_ID;
        const keySecret = process.env.RAZORPAY_KEY_SECRET;

        if (!keyId || !keySecret) {
            console.error("Razorpay credentials are missing.");
            return jsonError(
                "Payment service is not configured.",
                500
            );
        }

        // 3. Validate callback URL
        const callbackUrl =
            process.env.ESHWARIKRIYA_PAYMENT_CALLBACK_URL;

        if (!callbackUrl) {
            console.error("Eshwari payment callback URL is missing.");
            return jsonError(
                "Payment callback is not configured.",
                500
            );
        }

        let parsedCallbackUrl: URL;

        try {
            parsedCallbackUrl = new URL(callbackUrl);
        } catch {
            return jsonError(
                "Invalid payment callback URL configuration.",
                500
            );
        }

        if (parsedCallbackUrl.protocol !== "https:") {
            return jsonError(
                "Payment callback URL must use HTTPS.",
                500
            );
        }

        // 4. Get server-side event pricing
        const amountPaise = Number(
            eventType === "offline"
                ? process.env.OFFLINE_REGISTRATION_AMOUNT_PAISE
                : process.env.ONLINE_REGISTRATION_AMOUNT_PAISE
        );

        if (
            !Number.isSafeInteger(amountPaise) ||
            amountPaise <= 0
        ) {
            console.error("Invalid event amount configuration.");

            return jsonError(
                "Invalid event pricing configuration.",
                500
            );
        }

        // 5. Get dynamic event title
        const eventTitle =
            eventType === "offline"
                ? process.env.OFFLINE_EVENT_TITLE
                : process.env.ONLINE_EVENT_TITLE;

        if (!eventTitle?.trim()) {
            console.error("Event title configuration is missing.");

            return jsonError(
                "Event details are not configured.",
                500
            );
        }

        // 6. Create a separate registration for each participant
        const { data: registration, error: registrationError } =
            await supabaseAdmin
                .from("eshwarikriya_event_registrations")
                .insert({
                    name,
                    email: email.toLowerCase(),
                    phone,
                    event_type: eventType,
                    amount: amountPaise,
                    payment_status: "pending",
                    payment_link_status: "creating",
                    whatsapp_opt_in: whatsappOptIn,
                })
                .select("id")
                .single();

        if (registrationError || !registration) {
            console.error(
                "Registration creation failed:",
                registrationError
            );

            return jsonError(
                "Unable to create registration.",
                500
            );
        }

        registrationId = registration.id;

        // 7. Prepare Razorpay customer contact
        const phoneDigits = phone.replace(/\D/g, "");

        const customerContact =
            phoneDigits.length === 10
                ? `+91${phoneDigits}`
                : `+${phoneDigits}`;

        const authorization = Buffer.from(
            `${keyId}:${keySecret}`
        ).toString("base64");

        // 8. Create Razorpay Payment Link
        const razorpayResponse = await fetch(
            "https://api.razorpay.com/v1/payment_links",
            {
                method: "POST",
                headers: {
                    Authorization: `Basic ${authorization}`,
                    "Content-Type": "application/json",
                },
                cache: "no-store",
                body: JSON.stringify({
                    amount: amountPaise,
                    currency: "INR",
                    accept_partial: false,

                    // Unique reference for this registration
                    reference_id: `esh-${registration.id}`,

                    description: `${eventTitle} Registration`,

                    // Redirect customer after payment
                    callback_url: callbackUrl,
                    callback_method: "get",

                    customer: {
                        name,
                        email: email.toLowerCase(),
                        contact: customerContact,
                    },

                    notify: {
                        email: false,
                        sms: false,
                    },

                    reminder_enable: false,

                    notes: {
                        registration_id: registration.id,
                        event_type: eventType,
                        whatsapp_opt_in: String(whatsappOptIn),
                    },
                }),
            }
        );

        const razorpayResult =
            (await razorpayResponse.json()) as RazorpayPaymentLinkResponse;

        if (
            !razorpayResponse.ok ||
            !razorpayResult.id ||
            !razorpayResult.short_url
        ) {
            console.error(
                "Razorpay Payment Link creation failed:",
                {
                    status: razorpayResponse.status,
                    error: razorpayResult.error,
                }
            );

            await supabaseAdmin
                .from("eshwarikriya_event_registrations")
                .update({
                    payment_link_status: "failed",
                })
                .eq("id", registration.id);

            return jsonError(
                "Unable to generate payment link. Please try again.",
                502
            );
        }

        // 9. Save Razorpay Payment Link in Supabase
        const { error: updateError } = await supabaseAdmin
            .from("eshwarikriya_event_registrations")
            .update({
                razorpay_payment_link_id: razorpayResult.id,
                razorpay_payment_link_url: razorpayResult.short_url,
                payment_link_status: razorpayResult.status ?? "created",
                payment_link_created_at: new Date().toISOString(),
            })
            .eq("id", registration.id);

        if (updateError) {
            // Razorpay link already exists. Do not mark it failed
            // or create another link automatically.
            console.error(
                "CRITICAL: Payment Link created but Supabase update failed:",
                {
                    registrationId: registration.id,
                    paymentLinkId: razorpayResult.id,
                    error: updateError,
                }
            );

            return NextResponse.json(
                {
                    success: false,
                    message:
                        "Payment link was created, but registration could not be updated. Please contact support before retrying.",
                    registrationId: registration.id,
                },
                { status: 500 }
            );
        }

        // 10. Return payment URL to frontend
        return NextResponse.json({
            success: true,
            registrationId: registration.id,
            paymentUrl: razorpayResult.short_url,
        });

    } catch (error) {
        console.error("Eshwari Payment Link creation error:", error);

        return jsonError(
            "Something went wrong while creating the payment link.",
            500
        );
    }
}
