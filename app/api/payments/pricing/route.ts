
import { NextResponse } from "next/server";

export async function GET() {
    const offlineAmount = Number(
        process.env.OFFLINE_REGISTRATION_AMOUNT_PAISE
    );

    const onlineAmount = Number(
        process.env.ONLINE_REGISTRATION_AMOUNT_PAISE
    );

    const offlineTitle = process.env.OFFLINE_EVENT_TITLE;
    const onlineTitle = process.env.ONLINE_EVENT_TITLE;

    if (
        !offlineTitle ||
        !onlineTitle ||
        !Number.isSafeInteger(offlineAmount) ||
        offlineAmount <= 0 ||
        !Number.isSafeInteger(onlineAmount) ||
        onlineAmount <= 0
    ) {
        return NextResponse.json(
            { success: false, message: "Event configuration is incomplete." },
            { status: 500 }
        );
    }

    return NextResponse.json({
        success: true,
        events: {
            offline: {
                title: offlineTitle,
                amount: offlineAmount,
            },
            online: {
                title: onlineTitle,
                amount: onlineAmount,
            },
        },
    });
}
