
import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import Razorpay from "razorpay";
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase-admin";


const verifySchema = z.object({
    registrationId: z.string().uuid(),
    razorpay_order_id: z.string().min(1),
    razorpay_payment_id: z.string().min(1),
    razorpay_signature: z.string().min(1),
});

const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;

if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials are missing.");
}

const razorpay = new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
});

export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const parsed = verifySchema.safeParse(body);

        if (!parsed.success) {
            return NextResponse.json(
                { error: "Invalid payment verification details." },
                { status: 400 }
            );
        }

        const {
            registrationId,
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
        } = parsed.data;

        // 1. Verify that this registration belongs to this order.
        const { data: registration, error: registrationError } =
            await supabaseAdmin
                .from("eshwarikriya_event_registrations")
                .select("id, amount, payment_status, razorpay_order_id")
                .eq("id", registrationId)
                .eq("razorpay_order_id", razorpay_order_id)
                .single();

        if (registrationError || !registration) {
            return NextResponse.json(
                { error: "Registration or payment order not found." },
                { status: 404 }
            );
        }

        // 2. Verify Razorpay Checkout signature.
        const expectedSignature = createHmac("sha256", keySecret)
            .update(`${razorpay_order_id}|${razorpay_payment_id}`)
            .digest("hex");

        const expectedBuffer = Buffer.from(expectedSignature, "hex");
        const receivedBuffer = Buffer.from(razorpay_signature, "hex");

        if (
            expectedBuffer.length !== receivedBuffer.length ||
            !timingSafeEqual(expectedBuffer, receivedBuffer)
        ) {
            return NextResponse.json(
                { error: "Invalid payment signature." },
                { status: 400 }
            );
        }

        // 3. Fetch payment directly from Razorpay.
        const payment = await razorpay.payments.fetch(
            razorpay_payment_id
        );

        // 4. Confirm order, amount, currency and captured status.
        if (
            payment.order_id !== razorpay_order_id ||
            payment.amount !== registration.amount ||
            payment.currency !== "INR"
        ) {
            return NextResponse.json(
                { error: "Payment details do not match the registration." },
                { status: 400 }
            );
        }

        if (payment.status !== "captured") {
            return NextResponse.json(
                {
                    success: false,
                    pending: true,
                    error: "Payment has not yet been captured.",
                },
                { status: 409 }
            );
        }

        // 5. Avoid overwriting an existing paid registration.
        if (registration.payment_status === "paid") {
            return NextResponse.json({
                success: true,
                message: "Registration is already paid.",
            });
        }

        // 6. Update registration.
        const { data: updatedRegistration, error: updateError } =
            await supabaseAdmin
                .from("eshwarikriya_event_registrations")
                .update({
                    payment_status: "paid",
                    razorpay_payment_id,
                    paid_at: new Date().toISOString(),
                })
                .eq("id", registrationId)
                .eq("razorpay_order_id", razorpay_order_id)
                .eq("payment_status", "pending")
                .select("id")
                .maybeSingle();

        if (updateError) {
            console.error("Payment database update failed:", updateError);

            return NextResponse.json(
                { error: "Payment received, but registration update is pending." },
                { status: 500 }
            );
        }

        // A webhook may have updated the row at the same time.
        if (!updatedRegistration) {
            const { data: latest } = await supabaseAdmin
                .from("eshwarikriya_event_registrations")
                .select("payment_status")
                .eq("id", registrationId)
                .single();

            if (latest?.payment_status !== "paid") {
                return NextResponse.json(
                    { error: "Registration payment update is pending." },
                    { status: 500 }
                );
            }
        }

        return NextResponse.json({
            success: true,
            message: "Payment verified successfully.",
        });
    } catch (error) {
        console.error("Payment verification error:", error);

        return NextResponse.json(
            { error: "Unable to verify payment. Please try again." },
            { status: 500 }
        );
    }
}
