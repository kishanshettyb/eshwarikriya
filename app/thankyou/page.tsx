
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { Separator } from '@/components/ui/separator'
import Image from "next/image";

type PageProps = {
	searchParams: Promise<
		Record<string, string | string[] | undefined>
	>;
};

interface PaymentStatus {
	verified: boolean;
	paymentId?: string | null;
	amount?: number;
}

async function getPaymentStatus(
	paymentLinkId?: string,
	referenceId?: string
): Promise<PaymentStatus> {
	if (!paymentLinkId || !referenceId) {
		return { verified: false };
	}

	// Expected format: esh-<registration UUID>
	const match = referenceId.match(
		/^esh-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
	);

	if (!match) {
		return { verified: false };
	}

	const registrationId = match[1];

	try {
		const { data, error } = await supabaseAdmin
			.from("eshwarikriya_event_registrations")
			.select(
				"id, payment_status, razorpay_payment_id, amount"
			)
			.eq("id", registrationId)
			.eq("razorpay_payment_link_id", paymentLinkId)
			.maybeSingle();

		if (error || !data) {
			console.error(
				"Eshwari payment verification lookup failed:",
				error
			);

			return { verified: false };
		}

		return {
			verified: data.payment_status === "paid",
			paymentId: data.razorpay_payment_id,
			amount: data.amount,
		};
	} catch (error) {
		console.error(
			"Unable to verify Eshwari payment:",
			error
		);

		return { verified: false };
	}
}

export default async function ThankYouPage({
	searchParams,
}: PageProps) {
	const params = await searchParams;

	const getParam = (key: string) => {
		const value = params[key];

		return typeof value === "string" ? value : undefined;
	};

	const paymentLinkId = getParam(
		"razorpay_payment_link_id"
	);

	const referenceId = getParam(
		"razorpay_payment_link_reference_id"
	);

	const reportedStatus = getParam(
		"razorpay_payment_link_status"
	);

	const hasPaymentCallback = Boolean(
		paymentLinkId && referenceId
	);

	const payment = hasPaymentCallback
		? await getPaymentStatus(paymentLinkId, referenceId)
		: { verified: false };

	const amountFormatted =
		payment.amount !== undefined
			? (payment.amount / 100).toLocaleString("en-IN")
			: null;

	return (
		<main className="flex min-h-screen w-full flex-col items-center justify-center px-4 py-12">
			<div className="w-full max-w-lg text-center">

				{/* Payment Successful */}

				{payment.verified ? (
					<>
						<div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-green-100 text-4xl font-bold text-green-700">
							✓
						</div>

						<h1 className="pb-3 text-3xl font-semibold lg:text-4xl font-special">
							Payment Successful!
						</h1>

						<p className="mb-6 text-muted-foreground">
							Thank you for registering for Eshwari Kriya.
							Your payment has been confirmed and your
							registration is complete.
						</p>

						<div className="mb-8 space-y-3 rounded-lg border p-5 text-left text-sm">
							{amountFormatted && (
								<div className="flex justify-between gap-4">
									<span className="text-muted-foreground">
										Amount Paid
									</span>

									<span className="font-semibold">
										₹{amountFormatted}
									</span>
								</div>
							)}

							{payment.paymentId && (
								<div>
									<p className="text-muted-foreground">
										Payment ID
									</p>

									<p className="mt-1 break-all font-medium">
										{payment.paymentId}
									</p>
								</div>
							)}

							<p className="border-t pt-3 text-xs text-muted-foreground">
								Your payment receipt will be sent to your
								registered email address.
							</p>
						</div>

						<p className="mb-6 text-sm text-muted-foreground">
							We look forward to welcoming you to Eshwari Kriya.
						</p>
					</>
				) : hasPaymentCallback &&
					reportedStatus === "paid" ? (
					<>
						<div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-yellow-100 text-3xl text-yellow-700">
							<span>⏳</span>
						</div>

						<h1 className="mb-3 text-3xl font-semibold lg:text-4xl font-special">
							Payment Verification in Progress
						</h1>

						<p className="mb-6 text-muted-foreground">
							Thank you for registering for Eshwari Kriya.
							We have received the payment redirect and are
							waiting for the payment confirmation from our
							payment system.
						</p>

						<p className="mb-8 text-sm text-muted-foreground">
							Please allow a short time for confirmation.
							You do not need to make another payment.
						</p>
					</>
				) : (
					<>
						<div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-muted text-3xl">
							!
						</div>

						<h1 className="mb-3 text-3xl font-semibold lg:text-4xl font-special">
							Thank You for Visiting Eshwari Kriya
						</h1>

						<p className="mb-6 text-muted-foreground">
							Your payment has not yet been confirmed.
							If you have completed your payment, please
							allow some time for verification.
						</p>

						<p className="mb-8 text-sm text-muted-foreground">
							If you need assistance, please contact the
							event organizers.
						</p>
					</>
				)}

				<Button asChild size="lg" className="w-full">
					<Link href="/">
						Back to Home
					</Link>
				</Button>

				<Separator />

				{payment.verified &&
					<>
						<h2 className="text-center text-lg mt-5 font-special  font-semibold mb-10 opacity-100">
							Your registration is {reportedStatus === "paid" ? "Confirmed" : "Processing"}. <br />Welcome to Eshawari Kriya! Join our WhatsApp group for updates, event access, and community support.
						</h2>

						<Button asChild className="w-full bg-green-600 py-6 text-lg font-semibold hover:bg-green-700">
							<Link
								href="https://chat.whatsapp.com/JX2T4dp9B7SESnWiiswJ4t?mode=wwt"
								target="_blank"
								rel="noopener noreferrer"
							>
								<Image
									width={100}
									height={100}
									alt="WhatsApp"
									src="/whatsapp.png"
									className="h-[30px] w-[30px]"
								/>
								Join WhatsApp Group
							</Link>
						</Button>
					</>
				}
			</div>
		</main>
	);
}
