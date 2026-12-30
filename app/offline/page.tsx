import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { CalendarDays, Clock, MapPin, MonitorPlay } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import React from 'react'
import type { Metadata } from "next";
import RegistrationDialog from '@/components/registration-dialog'

export const metadata: Metadata = {
  title: "Offline Eshwari Kriya Program | Bengaluru",
  description:
    "Join the Eshwari Kriya offline program from 4th–6th January 2027, 10 AM to 12:30 PM at I and You Being Together Foundation Administrative Office, Bengaluru. Register now.",

  openGraph: {
    title: "Eshwari Kriya – Offline Program | Bengaluru",
    description:
      "Join us in Bengaluru from 4th–6th January 2027. Experience Eshwari Kriya and transform your lifestyle.",
    url: "https://eshwarisadhana.org/offline",
    siteName: "Eshwari Kriya",
    images: [
      {
        url: "/offline.jpeg",
        width: 1200,
        height: 630,
        alt: "Eshwari Kriya Offline Event – Bengaluru",
      },
    ],
    type: "website",
  },
};
function HomePageOffline() {
  return (
    <section className='pt-10 pb-20'>
      <div className='container relative px-4 mx-auto'>
        <Image src="/logo.png" className='w-20 h-20 object-contain mx-auto mb-5' width={1000} height={1000} alt='Eshwari kriya' />

        <div className='flex justify-center items-center'>
          <div className='w-full lg:w-1/2'>
            <div className='border rounded-2xl'>
              <Image src="/offline.jpeg" className='w-full h-auto object-cover rounded-2xl' width={1000} height={1000} alt='Eshwari kriya' />
              <div className='p-4'>
                <h2 className='text-2xl lg:text-3xl font-semibold text-red-950'>Eshwari Kriya - Online</h2>
                <p className='text-sm py-2 text-slate-900'>Experience a unique yogic technique designed to enhance personal effectiveness, mental clarity, emotional balance and leadership qualities. A 3-day in-person program for corporate team leaders.</p>
                <Separator className='mt-2 mb-5' />
                <div className="flex flex-row gap-1 pb-2 text-red-700">
                  <span className="flex text-xs items-center gap-2">
                    <CalendarDays size={18} />
                    Date: 4th–6th January 2027
                  </span>
                  <span className="flex text-xs items-center gap-2">
                    <Clock size={18} />
                    Time: 10:00 AM – 12:30 PM
                  </span>
                </div>
                <div className="flex flex-col gap-3 text-red-700">
                  <span className="flex text-sm items-start gap-2">
                    <MapPin size={18} className="shrink-0 mt-0.5" />
                    <span>
                      Venue: </span><Link href="https://maps.app.goo.gl/99HBaWzGdqu9iC5g6" target='_blank'><span className='text-blue-500 underline'>I and You Being Together Foundation
                        Administrative Office, Bengaluru.
                      </span></Link>
                  </span>
                </div>
              </div>
              <RegistrationDialog eventType="offline">
                <Button className='lg:hidden w-full mt-5 font-semibold rounded-2xl text-lg py-6'>Register Now</Button>
              </RegistrationDialog>
            </div>
          </div>
          <div className='hidden lg:flex fixed  container bottom-0 w-full justify-center p-4'>
            <div className='w-1/2'>
              <RegistrationDialog eventType="offline">
                <Button className='w-full mt-5 font-semibold rounded-2xl text-lg py-6'>Register Now</Button>
              </RegistrationDialog>
            </div>
          </div>
        </div>
      </div>
    </section >
  )
}

export default HomePageOffline