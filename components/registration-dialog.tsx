
"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { SubmitHandler } from "react-hook-form";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";

import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, MessageCircle } from "lucide-react";
import Image from "next/image";

// --------------------------------------
// Types
// --------------------------------------

type EventType = "offline" | "online";

interface RegistrationDialogProps {
    eventType: EventType;
    children?: React.ReactNode;
}

interface EventDetails {
    title: string;
    amount: number; // Amount in paise
}

interface PricingApiResponse {
    success: boolean;
    events: Record<EventType, EventDetails>;
    message?: string;
}

// --------------------------------------
// Zod validation schema
// --------------------------------------

const registrationSchema = z.object({
    name: z
        .string()
        .trim()
        .min(3, "Name must contain at least 3 characters.")
        .max(100, "Name cannot exceed 100 characters."),

    email: z
        .string()
        .trim()
        .email("Please enter a valid email address.")
        .max(254, "Email address is too long."),

    phone: z
        .string()
        .trim()
        .regex(
            /^\+?[0-9\s-]{10,16}$/,
            "Please enter a valid mobile number."
        )
        .refine(
            (value) => {
                const digits = value.replace(/\D/g, "");
                return digits.length >= 10 && digits.length <= 15;
            },
            "Mobile number must contain 10 to 15 digits."
        ),

    whatsappOptIn: z.boolean(),
});

type RegistrationFormValues = z.infer<typeof registrationSchema>;

// --------------------------------------
// Registration Dialog
// --------------------------------------

export default function RegistrationDialog({
    eventType,
    children,
}: RegistrationDialogProps) {
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(false);
    const [paymentError, setPaymentError] = useState("");

    const [eventDetails, setEventDetails] = useState<
        Record<EventType, EventDetails> | null
    >(null);

    const [pricingLoading, setPricingLoading] = useState(false);
    const [pricingError, setPricingError] = useState("");

    const event = eventDetails?.[eventType];

    const eventAmount = event
        ? (event.amount / 100).toLocaleString("en-IN")
        : "";

    const form = useForm<RegistrationFormValues>({
        resolver: zodResolver(registrationSchema),
        mode: "onTouched",
        defaultValues: {
            name: "",
            email: "",
            phone: "",
            whatsappOptIn: false,
        },
    });

    // --------------------------------------
    // Fetch Dynamic Event Pricing
    // --------------------------------------

    useEffect(() => {
        if (!open) return;

        const controller = new AbortController();

        const fetchPricing = async () => {
            setPricingLoading(true);
            setPricingError("");
            setEventDetails(null);

            try {
                const response = await fetch("/api/payments/pricing", {
                    method: "GET",
                    signal: controller.signal,
                    cache: "no-store",
                });

                const data =
                    (await response.json()) as PricingApiResponse;

                if (
                    !response.ok ||
                    !data.success ||
                    !data.events?.offline?.title ||
                    !data.events?.online?.title ||
                    !Number.isSafeInteger(data.events?.offline?.amount) ||
                    !Number.isSafeInteger(data.events?.online?.amount) ||
                    data.events.offline.amount <= 0 ||
                    data.events.online.amount <= 0
                ) {
                    throw new Error(
                        data.message || "Unable to load event details."
                    );
                }

                setEventDetails(data.events);
            } catch (error) {
                if (
                    error instanceof Error &&
                    error.name === "AbortError"
                ) {
                    return;
                }

                console.error("Pricing fetch error:", error);

                setPricingError(
                    error instanceof Error
                        ? error.message
                        : "Unable to load event pricing."
                );
            } finally {
                if (!controller.signal.aborted) {
                    setPricingLoading(false);
                }
            }
        };

        fetchPricing();

        return () => controller.abort();
    }, [open]);

    // --------------------------------------
    // Payment Link Handler
    // --------------------------------------

    const handlePayment: SubmitHandler<RegistrationFormValues> = async (
        values
    ) => {
        if (loading) return;

        if (!event) {
            setPaymentError(
                "Event pricing is unavailable. Please try again."
            );
            return;
        }

        setLoading(true);
        setPaymentError("");

        try {
            const response = await fetch("/api/payments/create-link", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    name: values.name,
                    email: values.email,
                    phone: values.phone,
                    eventType,
                    whatsappOptIn: values.whatsappOptIn,
                }),
            });

            const data = await response.json();

            if (
                !response.ok ||
                !data.success ||
                typeof data.paymentUrl !== "string" ||
                !data.paymentUrl
            ) {
                throw new Error(
                    data.message || "Unable to generate payment link."
                );
            }

            // Only allow trusted Razorpay payment URLs.
            const paymentUrl = new URL(data.paymentUrl);

            if (
                paymentUrl.protocol !== "https:" ||
                !(
                    paymentUrl.hostname === "rzp.io" ||
                    paymentUrl.hostname.endsWith(".razorpay.com")
                )
            ) {
                throw new Error("Invalid payment URL received.");
            }

            // Redirect customer to Razorpay Payment Link.
            window.location.assign(paymentUrl.toString());
        } catch (error) {
            console.error("Payment Link error:", error);

            setPaymentError(
                error instanceof Error
                    ? error.message
                    : "Something went wrong. Please try again."
            );

            setLoading(false);
        }
    };

    // --------------------------------------
    // UI
    // --------------------------------------

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (!loading) {
                    setOpen(nextOpen);
                    setPaymentError("");

                    if (!nextOpen) {
                        setPricingError("");
                    }
                }
            }}
        >
            <DialogTrigger asChild>
                {children || (
                    <Button size="lg">
                        Register Now
                    </Button>
                )}
            </DialogTrigger>

            <DialogContent className="sm:max-w-[440px]">
                <DialogHeader>
                    <DialogTitle className="text-xl">
                        {pricingLoading
                            ? "Loading event details..."
                            : event
                                ? `Register for ${event.title}`
                                : "Event Registration"}
                    </DialogTitle>

                    <DialogDescription>
                        Enter your details to complete your registration.
                    </DialogDescription>
                </DialogHeader>

                <Form {...form}>
                    <form
                        onSubmit={form.handleSubmit(handlePayment)}
                        className="space-y-5"
                    >
                        {/* Full Name */}

                        <FormField
                            control={form.control}
                            name="name"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Full Name</FormLabel>

                                    <FormControl>
                                        <Input
                                            placeholder="Enter your full name"
                                            autoComplete="name"
                                            maxLength={100}
                                            disabled={loading}
                                            {...field}
                                        />
                                    </FormControl>

                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        {/* Email */}

                        <FormField
                            control={form.control}
                            name="email"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Email Address</FormLabel>

                                    <FormControl>
                                        <Input
                                            type="email"
                                            placeholder="Enter your email address"
                                            autoComplete="email"
                                            maxLength={254}
                                            disabled={loading}
                                            {...field}
                                        />
                                    </FormControl>

                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        {/* Phone */}

                        <FormField
                            control={form.control}
                            name="phone"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel>Mobile Number</FormLabel>

                                    <FormControl>
                                        <Input
                                            type="tel"
                                            placeholder="Enter your mobile number"
                                            autoComplete="tel"
                                            maxLength={16}
                                            disabled={loading}
                                            {...field}
                                        />
                                    </FormControl>

                                    <FormMessage />
                                </FormItem>
                            )}
                        />

                        {/* WhatsApp Consent */}

                        <FormField
                            control={form.control}
                            name="whatsappOptIn"
                            render={({ field }) => (
                                <FormItem>
                                    <div className="flex items-start gap-3 rounded-lg border p-3">
                                        <FormControl>
                                            <input
                                                type="checkbox"
                                                checked={field.value}
                                                onChange={(e) =>
                                                    field.onChange(e.target.checked)
                                                }
                                                onBlur={field.onBlur}
                                                disabled={loading}
                                                className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                                                aria-label="Opt in to WhatsApp notifications"
                                            />
                                        </FormControl>

                                        <div className="space-y-1">
                                            <FormLabel className="flex items-center gap-2 cursor-pointer">
                                                <Image src="/whatsapp.png" alt="" className="w-4 h-4" width={150} height={150} />
                                                Receive WhatsApp notifications
                                            </FormLabel>

                                            <p className="text-xs text-muted-foreground">
                                                I agree to receive registration
                                                confirmations and important event
                                                updates on WhatsApp. This is optional.
                                                I can opt out at any time.
                                            </p>
                                        </div>
                                    </div>
                                </FormItem>
                            )}
                        />

                        {/* Registration Fee */}

                        <div className="rounded-lg bg-muted p-4">
                            <div className="flex items-center justify-between">
                                <span className="text-sm text-muted-foreground">
                                    Registration Fee
                                </span>

                                <span className="text-xl font-semibold">
                                    {event ? `₹${eventAmount}` : "--"}
                                </span>
                            </div>
                        </div>

                        {/* Pricing Loading */}

                        {pricingLoading && (
                            <p className="text-sm text-muted-foreground text-center">
                                Loading event pricing...
                            </p>
                        )}

                        {/* Pricing Error */}

                        {pricingError && (
                            <p
                                role="alert"
                                className="text-sm text-destructive"
                            >
                                {pricingError}
                            </p>
                        )}

                        {/* Payment Error */}

                        {paymentError && (
                            <p
                                role="alert"
                                className="text-sm text-destructive"
                            >
                                {paymentError}
                            </p>
                        )}

                        {/* Submit */}

                        <Button
                            type="submit"
                            className="w-full"
                            size="lg"
                            disabled={
                                loading ||
                                pricingLoading ||
                                !event
                            }
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Redirecting to payment...
                                </>
                            ) : (
                                `Proceed to Pay ₹${eventAmount || "..."}`
                            )}
                        </Button>

                        <p className="text-center text-xs text-muted-foreground">
                            Secure payment powered by Razorpay.
                        </p>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
